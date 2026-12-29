/**
 * Role catalogue and the authorization check. A teaching subset, not a statement of
 * vendor RBAC: docs/fidelity-matrix.md records the source and every simplification.
 */
import type { Account, Assignment, Group, LabState, Provider, Role } from "./contracts";
import { DomainError } from "./errors";
import { ms } from "./time";

export const PERMISSION_LABELS = {
  "directory:read": "Read users, groups and organizational structure",
  "users:create": "Create users",
  "users:update": "Edit user properties",
  "users:setEnabled": "Block or restore sign-in",
  "users:resetPassword": "Reset passwords",
  "users:revokeSessions": "Revoke refresh tokens",
  "groups:create": "Create groups",
  "groups:changeMember": "Change group members and owners",
  "groups:manageRoleAssignable": "Manage role-assignable groups",
  "signin:read": "Read sign-in logs",
  "audit:read": "Read audit logs",
  "roles:read": "Read role definitions and assignments",
  "pim:assign": "Assign roles and eligibility",
  "pim:approve": "Approve activation requests",
  "ca:read": "Read Conditional Access policies",
  "ca:write": "Edit Conditional Access policies",
  "google:moveOu": "Move users between organizational units",
  "google:manageOu": "Create organizational units",
  "google:resetCookies": "Reset sign-in cookies",
  "google:revokeGrant": "Revoke third-party app access",
  "logs:read": "Search Google log events",
  "rules:read": "Read activity rules",
  "rules:write": "Create and edit activity rules",
  "alerts:read": "Read alerts",
  "alerts:manage": "Triage alerts",
  "exchange:read": "View Exchange recipients and mail flow",
  "exchange:recipients": "Manage mailboxes and distribution lists",
  "exchange:mailflow": "Trace messages and manage mail flow rules",
  "lab:instructor": "Prepare exercises",
} as const;
export type Permission = keyof typeof PERMISSION_LABELS;

type RoleSeed = Omit<Role, "permissions"> & { permissions: Permission[] };
const NON_ADMIN_READ: Permission[] = ["directory:read"];

export const ROLES: RoleSeed[] = [
  { id: "r-security-reader", provider: "entra", name: "Security Reader", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Reads sign-in and audit logs, role assignments and Conditional Access. Changes nothing.",
    permissions: [...NON_ADMIN_READ, "signin:read", "audit:read", "roles:read", "ca:read"] },
  { id: "r-helpdesk", provider: "entra", name: "Helpdesk Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: ["r-helpdesk"],
    description: "Resets passwords and invalidates refresh tokens for ordinary users and a few low-privilege roles.",
    permissions: [...NON_ADMIN_READ, "users:resetPassword", "users:revokeSessions"] },
  { id: "r-groups-admin", provider: "entra", name: "Groups Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Creates and manages ordinary groups. Cannot manage role-assignable groups.",
    permissions: [...NON_ADMIN_READ, "groups:create", "groups:changeMember"] },
  { id: "r-user-admin", provider: "entra", name: "User Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: ["r-helpdesk", "r-groups-admin", "r-user-admin"],
    description: "Manages all aspects of ordinary users and groups. Broader than a password reset needs.",
    permissions: [...NON_ADMIN_READ, "users:create", "users:update", "users:setEnabled", "users:resetPassword", "users:revokeSessions", "groups:create", "groups:changeMember"] },
  { id: "r-ca-admin", provider: "entra", name: "Conditional Access Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Creates and manages Conditional Access policies and named locations.",
    permissions: [...NON_ADMIN_READ, "ca:read", "ca:write"] },
  { id: "r-exchange-admin", provider: "entra", name: "Exchange Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Manages mailboxes, distribution lists, message trace and mail flow rules in Exchange Online.",
    permissions: [...NON_ADMIN_READ, "exchange:read", "exchange:recipients", "exchange:mailflow"] },
  { id: "r-pra", provider: "entra", name: "Privileged Role Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Manages role assignments, PIM and role-assignable groups.",
    permissions: [...NON_ADMIN_READ, "roles:read", "pim:assign", "pim:approve", "groups:manageRoleAssignable"] },
  { id: "r-global-admin", provider: "entra", name: "Global Administrator", targetScope: "tenant", privileged: true, canManageHoldersOf: ["*"],
    description: "Full control of the directory. Kept eligible only, and never the right answer in this lab.",
    permissions: [...NON_ADMIN_READ, "users:create", "users:update", "users:setEnabled", "users:resetPassword", "users:revokeSessions", "groups:create", "groups:changeMember", "groups:manageRoleAssignable", "signin:read", "audit:read", "roles:read", "pim:assign", "pim:approve", "ca:read", "ca:write", "exchange:read", "exchange:recipients", "exchange:mailflow"] },
  { id: "r-lab-instructor", provider: "entra", name: "Lab instructor (simulator only)", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Exists only in this simulator. Prepares PIM exercises and approves requests.",
    permissions: [...NON_ADMIN_READ, "signin:read", "audit:read", "roles:read", "ca:read", "pim:assign", "pim:approve", "lab:instructor"] },

  { id: "g-user-admin", provider: "google", name: "User Management Admin", targetScope: "limited", privileged: true, canManageHoldersOf: [],
    description: "Manages users who are not administrators. Can be limited to an organizational unit.",
    permissions: [...NON_ADMIN_READ, "users:create", "users:update", "users:setEnabled", "users:resetPassword", "google:moveOu", "google:resetCookies", "google:revokeGrant"] },
  { id: "g-helpdesk", provider: "google", name: "Help Desk Admin", targetScope: "limited", privileged: true, canManageHoldersOf: [],
    description: "Resets passwords for users who are not administrators.",
    permissions: [...NON_ADMIN_READ, "users:resetPassword"] },
  { id: "g-groups-admin", provider: "google", name: "Groups Admin", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Creates and manages Google groups.",
    permissions: [...NON_ADMIN_READ, "groups:create", "groups:changeMember"] },
  { id: "g-ou-admin", provider: "google", name: "Organizational unit manager (custom)", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Custom role that creates organizational units.",
    permissions: [...NON_ADMIN_READ, "google:manageOu"] },
  { id: "g-investigator", provider: "google", name: "Security investigator (custom)", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Custom role for log search, activity rules and the alert center.",
    permissions: [...NON_ADMIN_READ, "logs:read", "rules:read", "rules:write", "alerts:read", "alerts:manage"] },
  { id: "g-responder", provider: "google", name: "Security responder (custom)", targetScope: "tenant", privileged: true, canManageHoldersOf: [],
    description: "Custom role that adds account containment to log search and alert triage.",
    permissions: [...NON_ADMIN_READ, "logs:read", "rules:read", "alerts:read", "alerts:manage", "users:resetPassword", "users:setEnabled", "google:resetCookies", "google:revokeGrant"] },
  { id: "g-super-admin", provider: "google", name: "Super Admin", targetScope: "tenant", privileged: true, canManageHoldersOf: ["*"],
    description: "Full control of the Workspace account. No learner persona holds it.",
    permissions: [...NON_ADMIN_READ, "users:create", "users:update", "users:setEnabled", "users:resetPassword", "google:moveOu", "google:manageOu", "google:resetCookies", "google:revokeGrant", "groups:create", "groups:changeMember", "logs:read", "rules:read", "rules:write", "alerts:read", "alerts:manage"] },
];

export type EffectiveRole = { role: Role; assignment: Assignment; via: "direct" | "group"; group?: Group; endsAt?: string };

const live = (x: { status: string; startsAt: string; endsAt?: string }, t: number): boolean =>
  x.status === "enabled" && ms(x.startsAt) <= t && (x.endsAt === undefined || ms(x.endsAt) > t);

export const isLive = (x: { status: string; startsAt: string; endsAt?: string }, now: string): boolean => live(x, ms(now));

/** Stored members plus active PIM memberships. Dynamic groups are always evaluated, never stored. */
export function memberIds(state: LabState, group: Group): string[] {
  if (group.membershipType === "dynamic") {
    const f = group.dynamicFilter;
    if (!f) return [];
    return state.accounts.filter((a) => a.provider === group.provider && a[f.field] === f.value).map((a) => a.id);
  }
  const t = ms(state.now);
  const pim = state.pimMemberships.filter((m) => m.groupId === group.id && m.kind === "active" && live(m, t)).map((m) => m.accountId);
  return pim.length ? [...new Set([...group.memberAccountIds, ...pim])] : group.memberAccountIds;
}

export function effectiveRoles(state: LabState, accountId: string): EffectiveRole[] {
  const t = ms(state.now);
  const out: EffectiveRole[] = [];
  for (const a of state.assignments) {
    if (a.kind !== "active" || !live(a, t)) continue;
    const role = state.roles.find((r) => r.id === a.roleId);
    if (!role) continue;
    if (a.principalType === "account") {
      if (a.principalId === accountId) out.push({ role, assignment: a, via: "direct", endsAt: a.endsAt });
      continue;
    }
    const group = state.groups.find((g) => g.id === a.principalId);
    if (!group || !memberIds(state, group).includes(accountId)) continue;
    const pim = group.memberAccountIds.includes(accountId)
      ? undefined
      : state.pimMemberships.find((m) => m.groupId === group.id && m.accountId === accountId && m.kind === "active" && live(m, t));
    out.push({ role, assignment: a, via: "group", group, endsAt: pim?.endsAt ?? a.endsAt });
  }
  return out;
}

export function ouWithin(state: LabState, ouId: string | undefined, scopeId: string): boolean {
  let cur = ouId;
  for (let hops = 0; cur && hops < 50; hops += 1) {
    if (cur === scopeId) return true;
    cur = state.orgUnits.find((o) => o.id === cur)?.parentId;
  }
  return false;
}

export const actorAccount = (state: LabState, actorId: string, provider: Provider): Account | undefined =>
  state.accounts.find((a) => a.personId === actorId && a.provider === provider);

export type AccessDecision = { allowed: true } | { allowed: false; code: "FORBIDDEN" | "PRIVILEGED_TARGET" | "OUT_OF_SCOPE"; message: string; next: string };

/** Privileged roles that protect an account from routine remediation, active or eligible. */
export function protectedRoleIds(state: LabState, accountId: string): string[] {
  const t = ms(state.now);
  const ids = new Set(effectiveRoles(state, accountId).filter((e) => e.role.privileged).map((e) => e.role.id));
  for (const a of state.assignments) {
    if (a.kind === "eligible" && a.principalType === "account" && a.principalId === accountId && live(a, t)) ids.add(a.roleId);
  }
  for (const g of state.groups) {
    if (!g.roleAssignable) continue;
    const eligible = state.pimMemberships.some((m) => m.groupId === g.id && m.accountId === accountId && live(m, t));
    if (eligible || g.memberAccountIds.includes(accountId) || g.ownerAccountIds.includes(accountId)) ids.add(`member-of:${g.id}`);
  }
  return [...ids];
}

/**
 * The only authorization check. The UI calls it to explain availability; the engine calls
 * it on every command, so hiding a control is never what protects an object.
 */
export function can(state: LabState, actorId: string, provider: Provider, permission: Permission, target?: Account): AccessDecision {
  const label = PERMISSION_LABELS[permission].toLowerCase();
  const account = actorAccount(state, actorId, provider);
  const roles = account?.enabled ? effectiveRoles(state, account.id).filter((e) => e.role.permissions.includes(permission)) : [];
  if (roles.length === 0) {
    const eligible = account !== undefined && provider === "entra" && hasEligibilityFor(state, account.id, permission);
    return {
      allowed: false, code: "FORBIDDEN",
      message: `This persona has no active ${provider === "entra" ? "Entra" : "Google"} role that can ${label}.`,
      next: eligible
        ? "This persona is eligible for a role that can. Request activation in Privileged Identity Management."
        : "Switch to a persona whose role allows it, or open the persona menu to compare roles.",
    };
  }
  if (!target) return { allowed: true };

  const inScope = roles.filter((e) => !e.assignment.scopeId || ouWithin(state, target.ouId, e.assignment.scopeId));
  if (inScope.length === 0) {
    return {
      allowed: false, code: "OUT_OF_SCOPE",
      message: `${target.displayName} is outside the organizational unit this role is limited to.`,
      next: "Hand the request to an administrator whose scope includes this account.",
    };
  }
  if (target.id === account?.id) return { allowed: true };
  const guards = protectedRoleIds(state, target.id);
  const ok = inScope.some((e) => e.role.canManageHoldersOf.includes("*") || guards.every((g) => e.role.canManageHoldersOf.includes(g)));
  if (!ok) {
    return {
      allowed: false, code: "PRIVILEGED_TARGET",
      message: `${target.displayName} holds or is eligible for an administrative role, so this role cannot change the account.`,
      next: "Escalate to a more privileged administrator. Do not remove the target's role to work around this.",
    };
  }
  return { allowed: true };
}

function hasEligibilityFor(state: LabState, accountId: string, permission: Permission): boolean {
  const t = ms(state.now);
  const grants = (roleId: string) => state.roles.find((r) => r.id === roleId)?.permissions.includes(permission) ?? false;
  return (
    state.assignments.some((a) => a.kind === "eligible" && a.principalId === accountId && live(a, t) && grants(a.roleId)) ||
    state.pimMemberships.some((m) => m.kind === "eligible" && m.accountId === accountId && live(m, t) &&
      state.assignments.some((a) => a.principalType === "group" && a.principalId === m.groupId && a.kind === "active" && live(a, t) && grants(a.roleId)))
  );
}

export function requirePermission(state: LabState, actorId: string, provider: Provider, permission: Permission, target?: Account): void {
  const d = can(state, actorId, provider, permission, target);
  if (!d.allowed) throw new DomainError(d.code, d.message, d.next);
}

/** Ordinary groups: a group permission or ownership. Role-assignable: a privileged permission or ownership. */
export function canManageGroup(state: LabState, actorId: string, group: Group): AccessDecision {
  const account = actorAccount(state, actorId, group.provider);
  if (account?.enabled && group.ownerAccountIds.includes(account.id)) return { allowed: true };
  if (group.kind === "distribution") return can(state, actorId, "entra", "exchange:recipients");
  if (!group.roleAssignable) return can(state, actorId, group.provider, "groups:changeMember");
  const d = can(state, actorId, group.provider, "groups:manageRoleAssignable");
  if (d.allowed) return d;
  return {
    allowed: false, code: "FORBIDDEN",
    message: `${group.name} can hold directory roles, so changing it grants or removes privilege. Ordinary group administration is not enough.`,
    next: "Ask a Privileged Role Administrator, or a listed owner of the group.",
  };
}

/** A switch keeps its own user accounts. They have nothing to do with directory roles. */
const SWITCH_ADMINS = ["p-sam", "p-instructor"];
export const isSwitchAdmin = (actorId: string): boolean => SWITCH_ADMINS.includes(actorId);
export function requireSwitchAdmin(actorId: string): void {
  if (!isSwitchAdmin(actorId)) throw new DomainError("FORBIDDEN", "This persona has no account on the switch.", "Switch to Sam Okafor. Switch logins are local to the switch, so no Entra or Google role gives access.");
}
