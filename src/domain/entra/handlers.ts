import type { ActivationRequest, Assignment, CaPolicy, LabState, PimMembership } from "../contracts";
import { DomainError } from "../errors";
import { getAccount, getGroup, nextId, patch, type HandlerMap } from "../handler";
import { actorAccount, isLive, requirePermission } from "../permissions";
import { addMinutes, minInstant, ms } from "../time";
import { evaluateConditionalAccess, parseCidr, parseIp } from "./conditionalAccess";

export const APPS = ["Microsoft 365 portal", "Payroll Portal", "Student Records", "Library Catalogue"];

type Eligible = { id: string; accountId: string; targetId: string; label: string; startsAt: string; endsAt?: string; status: string };

export function eligibleRecord(state: LabState, type: "role" | "group", id: string): Eligible | undefined {
  if (type === "role") {
    const a = state.assignments.find((x) => x.id === id && x.kind === "eligible" && x.principalType === "account");
    return a && { id: a.id, accountId: a.principalId, targetId: a.roleId, label: state.roles.find((r) => r.id === a.roleId)?.name ?? a.roleId, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status };
  }
  const m = state.pimMemberships.find((x) => x.id === id && x.kind === "eligible");
  return m && { id: m.id, accountId: m.accountId, targetId: m.groupId, label: state.groups.find((g) => g.id === m.groupId)?.name ?? m.groupId, startsAt: m.startsAt, endsAt: m.endsAt, status: m.status };
}

const activationOf = (state: LabState, eligibleId: string) =>
  [...state.assignments, ...state.pimMemberships].find((x) => x.activationOf === eligibleId && isLive(x, state.now));

function activate(state: LabState, e: Eligible, type: "role" | "group", minutes: number): [LabState, string, string] {
  let endsAt = addMinutes(state.now, minutes);
  if (e.endsAt) endsAt = minInstant(endsAt, e.endsAt);
  const [s, id] = nextId(state, "act");
  const common = { id, kind: "active" as const, startsAt: state.now, endsAt, activationOf: e.id, status: "enabled" as const };
  if (type === "role") {
    const a: Assignment = { ...common, provider: "entra", principalType: "account", principalId: e.accountId, roleId: e.targetId };
    return [{ ...s, assignments: [...s.assignments, a] }, id, endsAt];
  }
  const m: PimMembership = { ...common, accountId: e.accountId, groupId: e.targetId };
  return [{ ...s, pimMemberships: [...s.pimMemberships, m] }, id, endsAt];
}

export const entraHandlers: Pick<HandlerMap,
  "account.revokeSessions" | "pim.assign" | "pim.revokeAssignment" | "pim.request" | "pim.decide" | "pim.cancel" | "pim.deactivate" |
  "ca.savePolicy" | "ca.setState" | "ca.saveLocation" | "ca.whatIf"
> = {
  "account.revokeSessions": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId, "entra");
    requirePermission(state, actorId, "entra", "users:revokeSessions", acct);
    let count = 0;
    const sessions = state.sessions.map((s) => {
      if (s.accountId !== acct.id || s.kind !== "entraRefresh" || s.revokedAt || ms(s.expiresAt) <= ms(state.now)) return s;
      count += 1;
      return { ...s, revokedAt: state.now };
    });
    return {
      state: { ...state, sessions, accounts: patch(state.accounts, acct.id, { sessionRevocationAt: state.now }) }, changed: ["sessionRevocationAt", `refreshSessions: ${count} revoked`],
      message: `${count} refresh session${count === 1 ? "" : "s"} revoked. Access tokens already issued work until they expire.`,
    };
  },

  "pim.assign": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "pim:assign");
    const acct = getAccount(state, a.accountId, "entra");
    if (acct.personId === actorId) throw new DomainError("SELF_TARGET", "Administrators cannot assign privilege to themselves in this lab.", "Ask a second administrator.");
    const [s, id] = nextId(state, "asg");
    const base = { id, kind: a.kind, startsAt: state.now, endsAt: a.durationDays ? addMinutes(state.now, a.durationDays * 1440) : undefined, status: "enabled" as const };
    if (a.targetType === "role") {
      const role = state.roles.find((r) => r.id === a.targetId && r.provider === "entra");
      if (!role) throw new DomainError("NOT_FOUND", "That Entra role does not exist.");
      if (state.assignments.some((x) => x.principalId === acct.id && x.roleId === role.id && x.kind === a.kind && !x.activationOf && isLive(x, state.now))) {
        throw new DomainError("ALREADY_ACTIVE", "That assignment already exists.");
      }
      return {
        state: { ...s, assignments: [...s.assignments, { ...base, provider: "entra", principalType: "account", principalId: acct.id, roleId: role.id }] },
        message: `${acct.displayName} is now ${a.kind === "eligible" ? "eligible for" : "permanently or directly active in"} ${role.name}.`, changed: [`${a.kind}: ${role.name}`], targetIds: [acct.id, role.id, id],
      };
    }
    const group = getGroup(state, a.targetId);
    if (group.provider !== "entra" || group.membershipType !== "assigned") throw new DomainError("DYNAMIC_GROUP", "PIM for Groups needs an Entra group with assigned membership.");
    if (state.pimMemberships.some((x) => x.accountId === acct.id && x.groupId === group.id && x.kind === a.kind && !x.activationOf && isLive(x, state.now))) {
      throw new DomainError("ALREADY_ACTIVE", "That assignment already exists.");
    }
    return {
      state: { ...s, pimMemberships: [...s.pimMemberships, { ...base, accountId: acct.id, groupId: group.id }] },
      message: `${acct.displayName} is now ${a.kind === "eligible" ? "eligible for membership in" : "an active member of"} ${group.name}.`, changed: [`${a.kind}: ${group.name}`], targetIds: [acct.id, group.id, id],
    };
  },

  "pim.revokeAssignment": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "pim:assign");
    const list: { id: string; status: string; kind: string }[] = a.targetType === "role" ? state.assignments.filter((x) => x.provider === "entra") : state.pimMemberships;
    const rec = list.find((x) => x.id === a.assignmentId);
    if (!rec) throw new DomainError("NOT_FOUND", "That assignment does not exist.");
    if (rec.status !== "enabled") throw new DomainError("NO_CHANGE", "That assignment has already ended.");
    const end = <T extends { id: string; status: string; activationOf?: string }>(xs: T[]): T[] =>
      xs.map((x) => ((x.id === rec.id || x.activationOf === rec.id) && x.status === "enabled" ? { ...x, status: "revoked" as const } : x));
    return {
      state: { ...state, assignments: end(state.assignments), pimMemberships: end(state.pimMemberships) },
      message: "The assignment was removed, along with any activation that depended on it.", changed: ["status: enabled → revoked"],
    };
  },

  "pim.request": (state, a, { actorId }) => {
    const e = eligibleRecord(state, a.targetType, a.eligibleId);
    const me = actorAccount(state, actorId, "entra");
    if (!e || !me?.enabled || e.accountId !== me.id || !isLive(e, state.now)) {
      throw new DomainError("NOT_ELIGIBLE", "This persona has no current eligibility for that assignment.", "Check the eligibility end date, or ask a Privileged Role Administrator.");
    }
    if (activationOf(state, e.id)) throw new DomainError("ALREADY_ACTIVE", `${e.label} is already active.`);
    if (state.requests.some((r) => r.eligibleAssignmentId === e.id && r.state === "pending")) throw new DomainError("ALREADY_ACTIVE", "A request for this assignment is already waiting for approval.");
    const policy = state.pimPolicies.find((p) => p.targetId === e.targetId) ?? { targetId: e.targetId, maxMinutes: 480, requireJustification: true, requireMfa: true, requireApproval: false };
    if (policy.requireMfa && !a.mfaAcknowledged) throw new DomainError("MFA_REQUIRED", "This role requires MFA at activation.", "Click the Additional verification required banner first. It never asks for a code.");
    if (policy.requireJustification && a.justification.length < 10) throw new DomainError("JUSTIFICATION_REQUIRED", "Write a justification of at least 10 characters.", "Name the ticket and the task.");
    if (a.minutes > policy.maxMinutes) throw new DomainError("DURATION_EXCEEDED", `The policy allows at most ${policy.maxMinutes} minutes.`, "Request only the time the task needs.");
    const [s, id] = nextId(state, "req");
    const req: ActivationRequest = {
      id, targetType: a.targetType, eligibleAssignmentId: e.id, requesterId: actorId, justification: a.justification,
      requestedMinutes: a.minutes, mfaSatisfied: a.mfaAcknowledged, state: "pending", requestedAt: state.now,
    };
    const targetIds = [id, e.targetId, e.accountId];
    if (policy.requireApproval) {
      return { state: { ...s, requests: [...s.requests, req] }, message: `Request sent. ${e.label} stays inactive until another person approves it.`, targetIds, changed: ["request: pending"], data: id };
    }
    const [activated, activationId, endsAt] = activate(s, e, a.targetType, a.minutes);
    return { state: { ...activated, requests: [...activated.requests, { ...req, state: "activated", decidedAt: state.now, activationId }] }, message: `${e.label} is active until ${endsAt.slice(11, 16)} UTC.`, targetIds, changed: [`active until ${endsAt}`], data: id };
  },

  "pim.decide": (state, a, { actorId }) => {
    const r = state.requests.find((x) => x.id === a.requestId);
    if (!r) throw new DomainError("NOT_FOUND", "That request does not exist.");
    if (r.requesterId === actorId) throw new DomainError("SELF_APPROVAL", "You cannot decide your own activation request.", "A different approver must review it.");
    requirePermission(state, actorId, "entra", "pim:approve");
    if (r.state !== "pending") throw new DomainError("NOT_PENDING", `This request is already ${r.state}.`);
    const decided = { approverId: actorId, decidedAt: state.now };
    if (!a.approve) return { state: { ...state, requests: patch(state.requests, r.id, { ...decided, state: "denied" }) }, message: "Request denied. Nothing was activated.", changed: ["request: denied"] };
    const e = eligibleRecord(state, r.targetType, r.eligibleAssignmentId);
    if (!e || !isLive(e, state.now)) throw new DomainError("NOT_ELIGIBLE", "The eligibility behind this request has ended.");
    const [s, activationId, endsAt] = activate(state, e, r.targetType, r.requestedMinutes);
    return {
      state: { ...s, requests: patch(s.requests, r.id, { ...decided, state: "activated", activationId }) },
      message: `Approved. ${e.label} is active until ${endsAt.slice(11, 16)} UTC.`, changed: [`active until ${endsAt}`], targetIds: [r.id, e.targetId, e.accountId],
    };
  },

  "pim.cancel": (state, a, { actorId }) => {
    const r = state.requests.find((x) => x.id === a.requestId);
    if (!r) throw new DomainError("NOT_FOUND", "That request does not exist.");
    if (r.requesterId !== actorId) throw new DomainError("FORBIDDEN", "Only the requester can cancel this request.");
    if (r.state !== "pending") throw new DomainError("NOT_PENDING", `This request is already ${r.state}.`);
    return { state: { ...state, requests: patch(state.requests, r.id, { state: "cancelled", decidedAt: state.now }) }, message: "Request cancelled.", changed: ["request: cancelled"] };
  },

  "pim.deactivate": (state, a, { actorId }) => {
    const me = actorAccount(state, actorId, "entra");
    const rec = a.targetType === "role"
      ? state.assignments.find((x) => x.id === a.activationId && x.principalId === me?.id)
      : state.pimMemberships.find((x) => x.id === a.activationId && x.accountId === me?.id);
    if (!rec?.activationOf) throw new DomainError("NOT_FOUND", "This persona has no such activation.");
    if (!isLive(rec, state.now)) throw new DomainError("NO_CHANGE", "This activation has already ended.");
    if (ms(state.now) < ms(addMinutes(rec.startsAt, 5))) {
      throw new DomainError("TOO_SOON", "An activation cannot be ended in its first five minutes.", "Advance the simulated clock by five minutes, then try again.");
    }
    const change = { status: "revoked" as const, endsAt: state.now };
    return {
      state: a.targetType === "role"
        ? { ...state, assignments: patch(state.assignments, rec.id, change) }
        : { ...state, pimMemberships: patch(state.pimMemberships, rec.id, change) },
      message: "Deactivated. The privilege ended now.", changed: ["status: enabled → revoked"],
      targetIds: [rec.id, "roleId" in rec ? rec.roleId : rec.groupId, me!.id],
    };
  },

  "ca.savePolicy": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "ca:write");
    validatePolicy(state, a.policy);
    if (state.caPolicies.some((p) => p.id !== a.policyId && p.name.toLowerCase() === a.policy.name.toLowerCase())) throw new DomainError("DUPLICATE_NAME", "Another policy already uses that name.");
    if (a.policyId) {
      const old = state.caPolicies.find((p) => p.id === a.policyId);
      if (!old) throw new DomainError("NOT_FOUND", "That policy does not exist.");
      const changed = (Object.keys(a.policy) as (keyof typeof a.policy)[]).filter((k) => JSON.stringify(a.policy[k]) !== JSON.stringify(old[k]));
      if (!changed.length) throw new DomainError("NO_CHANGE", "Nothing was changed.");
      return { state: { ...state, caPolicies: patch(state.caPolicies, old.id, a.policy) }, message: "Policy saved.", changed: [...changed, `state: ${a.policy.state}`], data: old.id };
    }
    const [s, id] = nextId(state, "ca");
    return { state: { ...s, caPolicies: [...s.caPolicies, { id, ...a.policy }] }, message: "Policy created.", targetIds: [id], changed: ["policy", `state: ${a.policy.state}`], data: id };
  },

  "ca.setState": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "ca:write");
    const p = state.caPolicies.find((x) => x.id === a.policyId);
    if (!p) throw new DomainError("NOT_FOUND", "That policy does not exist.");
    if (p.state === a.state) throw new DomainError("NO_CHANGE", "The policy is already in that state.");
    return { state: { ...state, caPolicies: patch(state.caPolicies, p.id, { state: a.state }) }, message: "Policy state changed.", changed: [`state: ${p.state} → ${a.state}`, `state: ${a.state}`] };
  },

  "ca.saveLocation": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "ca:write");
    if (a.location.type === "cidr") {
      const bad = a.location.values.find((v) => !parseCidr(v));
      if (bad) throw new DomainError("INVALID_CIDR", `${bad} is not a valid IP range.`, "Use CIDR notation, for example 192.0.2.0/24.");
    }
    if (state.namedLocations.some((l) => l.name.toLowerCase() === a.location.name.toLowerCase())) throw new DomainError("DUPLICATE_NAME", "Another location already uses that name.");
    const [s, id] = nextId(state, "loc");
    return { state: { ...s, namedLocations: [...s.namedLocations, { id, ...a.location }] }, message: "Named location saved.", targetIds: [id], changed: ["location"] };
  },

  "ca.whatIf": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "ca:read");
    getAccount(state, a.accountId, "entra");
    if (!parseIp(a.ip)) throw new DomainError("INVALID_CIDR", "Enter a valid IPv4 or IPv6 address.", "Documentation addresses such as 203.0.113.10 work well.");
    const result = evaluateConditionalAccess(state, a);
    return { state, message: "What If evaluated. No sign-in took place.", data: result, changed: [`outcome: ${result.outcome}`] };
  },
};

function validatePolicy(state: LabState, p: Omit<CaPolicy, "id">): void {
  const bad = (m: string, next?: string): never => { throw new DomainError("CONTRADICTORY_POLICY", m, next); };
  if (!p.includeAllUsers && !p.includeAccountIds.length && !p.includeGroupIds.length) bad("Choose at least one user or group.");
  if (p.includeAllUsers && (p.includeAccountIds.length || p.includeGroupIds.length)) bad("Choose all users or specific users and groups, not both.");
  if (p.includeAccountIds.some((x) => p.excludeAccountIds.includes(x)) || p.includeGroupIds.some((x) => p.excludeGroupIds.includes(x))) bad("The same user or group is both included and excluded.", "The exclusion would always win. Remove one of them.");
  if (p.includeLocationIds.some((x) => p.excludeLocationIds.includes(x))) bad("The same location is both included and excluded.");
  const known = (ids: string[], list: { id: string }[]) => ids.every((x) => list.some((y) => y.id === x));
  const entraAccounts = state.accounts.filter((x) => x.provider === "entra");
  const entraGroups = state.groups.filter((x) => x.provider === "entra");
  if (!known([...p.includeAccountIds, ...p.excludeAccountIds], entraAccounts) || !known([...p.includeGroupIds, ...p.excludeGroupIds], entraGroups) ||
    !known([...p.includeLocationIds, ...p.excludeLocationIds], state.namedLocations)) throw new DomainError("NOT_FOUND", "The policy refers to something that does not exist in Entra.");
  if (p.apps.some((x) => !APPS.includes(x))) throw new DomainError("NOT_FOUND", "The policy refers to an unknown app.");
  if (p.grant === "block" && p.includeAllUsers && !p.apps.length && !p.excludeAccountIds.length && !p.excludeGroupIds.length && p.state === "on") {
    bad("This would block everyone from everything, including emergency access.", "Exclude the emergency access group, or start in report-only.");
  }
}
