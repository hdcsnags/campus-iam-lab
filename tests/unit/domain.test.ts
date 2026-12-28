import { describe, expect, it } from "vitest";
import { zState } from "../../src/domain/contracts";
import { cidrContains, evaluateConditionalAccess, parseCidr } from "../../src/domain/entra/conditionalAccess";
import { effectiveRoles, memberIds } from "../../src/domain/permissions";
import { buildFixture, FIXTURES } from "../../src/data/seed";
import { Lab, R } from "../helpers";

const newUser = { type: "account.create", provider: "entra", displayName: "Test Person", login: "test.person@staff.example.org", kind: "staff", schoolId: "lakeside", department: "Science", jobTitle: "Teacher" } as const;
const group = (l: Lab, id: string) => l.state.groups.find((g) => g.id === id)!;

describe("fixtures", () => {
  it("are valid, deterministic, and consistent for every fixture id", () => {
    for (const id of Object.keys(FIXTURES)) {
      const s = buildFixture(id);
      expect(zState.safeParse(s).success, id).toBe(true);
      const ids = new Set(s.accounts.map((a) => a.id));
      const eventIds = s.events.map((e) => e.id);
      expect(new Set(eventIds).size).toBe(eventIds.length);
      expect(s.events.every((e) => !e.accountId || ids.has(e.accountId))).toBe(true);
      expect(s.groups.every((g) => [...g.memberAccountIds, ...g.ownerAccountIds].every((m) => ids.has(m) && s.accounts.find((a) => a.id === m)!.provider === g.provider))).toBe(true);
      expect(new Set(s.accounts.map((a) => `${a.provider}|${a.login}`)).size).toBe(s.accounts.length);
      expect(s.events.every((e) => !e.ip || ["192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24"].some((c) => cidrContains(c, e.ip!)))).toBe(true);
    }
  });
  it("matches the requested district size", () => {
    const s = buildFixture("sandbox");
    expect(s.accounts.filter((a) => a.provider === "entra" && a.kind === "student")).toHaveLength(500);
    expect(s.accounts.filter((a) => a.provider === "google" && a.kind === "staff")).toHaveLength(50);
    expect(s.events.length).toBeGreaterThan(2000);
    expect(s.events.length).toBeLessThan(5000);
    expect(s.groups.length).toBeGreaterThanOrEqual(20);
  });
});

describe("accounts and groups", () => {
  it("T02 rejects duplicate and foreign logins without changes", () => {
    const l = new Lab();
    const before = l.state.accounts;
    l.fails("alex", { ...newUser, login: "riley.chen@staff.example.org" }, "DUPLICATE_LOGIN");
    l.fails("alex", { ...newUser, login: "real.person@school.ca" }, "INVALID_DOMAIN");
    expect(l.state.accounts).toBe(before);
  });
  it("T03 changes one provider and audits it", () => {
    const l = new Lab();
    const google = group(l, "gg-science");
    l.ok("alex", { type: "group.addMember", groupId: "eg-science", accountId: "ea-avery", as: "member" });
    expect(group(l, "eg-science").memberAccountIds).toContain("ea-avery");
    expect(group(l, "gg-science")).toBe(google);
    expect(l.state.audit.at(-1)).toMatchObject({ action: "group.addMember", outcome: "succeeded", provider: "entra", actorId: "p-alex" });
    l.fails("alex", { type: "group.addMember", groupId: "eg-science", accountId: "ga-avery", as: "member" }, "WRONG_PROVIDER");
    l.ok("alex", { type: "group.removeMember", groupId: "eg-science", accountId: "ea-avery", as: "member" });
  });
  it("T04 refuses a group operator on a role-assignable group", () => {
    const l = new Lab();
    const before = l.state.groups;
    l.fails("morgan", { type: "group.addMember", groupId: "eg-role-groupops", accountId: "ea-morgan", as: "member" }, "FORBIDDEN");
    expect(l.state.groups).toBe(before);
    expect(l.state.audit.at(-1)).toMatchObject({ outcome: "denied", reasonCode: "FORBIDDEN" });
    l.fails("morgan", { type: "group.create", provider: "entra", name: "Sneaky", description: "", kind: "security", membershipType: "assigned", roleAssignable: true }, "FORBIDDEN");
    l.ok("dana", { type: "group.addMember", groupId: "eg-role-groupops", accountId: "ea-harper", as: "member" });
    expect(effectiveRoles(l.state, "ea-harper").map((r) => r.role.id)).toContain("r-groups-admin");
  });
  it("T05 computes dynamic membership and refuses manual edits", () => {
    const l = new Lab();
    l.fails("alex", { type: "group.addMember", groupId: "eg-community-lakeside", accountId: "ea-eli", as: "member" }, "DYNAMIC_GROUP");
    l.ok("alex", { type: "account.update", accountId: "ea-eli", changes: { schoolId: "lakeside" } });
    expect(memberIds(l.state, group(l, "eg-community-lakeside"))).toContain("ea-eli");
    expect(memberIds(l.state, group(l, "eg-community-cedar"))).not.toContain("ea-eli");
    expect(l.account("ga-eli").schoolId).toBe("cedar");
  });
  it("runs a repeated command id once", () => {
    const l = new Lab();
    l.run("alex", newUser, "same-command-id");
    const after = l.state;
    const again = l.run("alex", newUser, "same-command-id");
    expect(again).toMatchObject({ ok: true, replayed: true });
    expect(l.state).toBe(after);
  });
  it("limits a delegated Google admin to their organizational unit", () => {
    const l = new Lab();
    l.ok("taylor", { type: "account.resetPassword", accountId: "ga-eli", mustChange: true, reason: R });
    l.fails("taylor", { type: "account.resetPassword", accountId: "ga-avery", mustChange: true, reason: R }, "OUT_OF_SCOPE");
    l.fails("taylor", { type: "account.moveOu", accountId: "ga-eli", ouId: "ou-teachers" }, "OUT_OF_SCOPE");
    l.fails("taylor", { ...newUser, provider: "google", ouId: "ou-teachers" }, "OUT_OF_SCOPE");
    l.fails("taylor", { type: "account.resetPassword", accountId: "ea-eli", mustChange: true, reason: R }, "FORBIDDEN");
  });
});

describe("privilege", () => {
  const req = { type: "pim.request", targetType: "role", eligibleId: "el-riley-helpdesk", justification: "Noah is locked out", minutes: 60, mfaAcknowledged: true } as const;
  const reset = { type: "account.resetPassword", accountId: "ea-noah", mustChange: true, reason: R } as const;
  it("T06 T07 needs activation, MFA and justification", () => {
    const l = new Lab();
    l.fails("riley", reset, "FORBIDDEN");
    l.fails("riley", { ...req, mfaAcknowledged: false }, "MFA_REQUIRED");
    l.fails("riley", { ...req, justification: "" }, "JUSTIFICATION_REQUIRED");
    l.fails("riley", { ...req, minutes: 600 }, "DURATION_EXCEEDED");
    l.fails("harper", req, "NOT_ELIGIBLE");
    l.ok("riley", req);
    l.ok("riley", reset);
    expect(l.state.audit.filter((a) => a.outcome === "denied").length).toBe(4);
  });
  it("T08 waits for a different approver", () => {
    const l = new Lab();
    const requestId = l.ok("riley", { ...req, eligibleId: "el-riley-useradmin" }) as string;
    l.fails("riley", reset, "FORBIDDEN");
    l.fails("riley", { type: "pim.decide", requestId, approve: true, reason: "I approve myself" }, "SELF_APPROVAL");
    l.fails("harper", { type: "pim.decide", requestId, approve: true, reason: "Looks fine" }, "FORBIDDEN");
    l.ok("dana", { type: "pim.decide", requestId, approve: true, reason: "Matches the ticket" });
    l.ok("riley", reset);
  });
  it("T09 ends direct and group-derived privilege, audited once", () => {
    const l = new Lab();
    l.ok("riley", req);
    l.fails("riley", { type: "pim.deactivate", targetType: "role", activationId: l.state.assignments.at(-1)!.id }, "TOO_SOON");
    l.ok("riley", { type: "clock.advance", minutes: 60 });
    l.fails("riley", reset, "FORBIDDEN");
    l.ok("riley", { type: "clock.advance", minutes: 60 });
    expect(l.state.audit.filter((a) => a.action === "pim.expireActivation")).toHaveLength(1);

    const requestId = l.ok("riley", { ...req, targetType: "group", eligibleId: "el-riley-groupops" }) as string;
    l.ok("dana", { type: "pim.decide", requestId, approve: true, reason: "Matches the ticket" });
    l.ok("riley", { type: "group.addMember", groupId: "eg-yearbook", accountId: "ea-mia", as: "member" });
    l.ok("riley", { type: "clock.advance", minutes: 5 });
    l.ok("riley", { type: "pim.deactivate", targetType: "group", activationId: l.state.pimMemberships.at(-1)!.id });
    l.fails("riley", { type: "group.removeMember", groupId: "eg-yearbook", accountId: "ea-mia", as: "member" }, "FORBIDDEN");
  });
  it("caps an activation at the end of the eligibility", () => {
    const l = new Lab();
    l.state = { ...l.state, assignments: l.state.assignments.map((a) => (a.id === "el-riley-helpdesk" ? { ...a, endsAt: "2026-12-28T14:20:00.000Z" } : a)) };
    l.ok("riley", req);
    expect(l.state.assignments.at(-1)!.endsAt).toBe("2026-12-28T14:20:00.000Z");
  });
  it("T10 protects administrators, including eligible group members", () => {
    const l = new Lab();
    l.fails("harper", { ...reset, accountId: "ea-dana" }, "PRIVILEGED_TARGET");
    l.fails("alex", { type: "account.setEnabled", accountId: "ea-riley", enabled: false, reason: R }, "PRIVILEGED_TARGET");
    l.fails("harper", { ...reset, accountId: "ga-alex" }, "PRIVILEGED_TARGET");
    l.ok("alex", { ...reset, accountId: "ea-harper" });
  });
  it("refuses personas outside the exercise", () => {
    const l = Lab.scenario("L03");
    l.fails("alex", reset, "PERSONA_NOT_ALLOWED");
  });
});

describe("conditional access", () => {
  const policy = { name: "Base", state: "on", includeAllUsers: true, includeAccountIds: [], includeGroupIds: [], excludeAccountIds: [], excludeGroupIds: ["eg-emergency"], apps: [], includeLocationIds: [], excludeLocationIds: [], device: "any", grant: "requireMfa" } as const;
  const save = (l: Lab, p: object) => l.ok("noor", { type: "ca.savePolicy", policy: { ...policy, ...p } } as never);
  const ctx = { accountId: "ea-fiona", app: "Payroll Portal", ip: "203.0.113.9", country: "PT", deviceCompliant: true };
  it("T11 combines policies, lets block win, and never enforces report-only", () => {
    const l = new Lab();
    save(l, {});
    save(l, { name: "Block abroad", grant: "block", state: "reportOnly", excludeLocationIds: ["loc-canada"] });
    let r = evaluateConditionalAccess(l.state, ctx);
    expect([r.outcome, r.reportOnlyOutcome]).toEqual(["mfaRequired", "blocked"]);
    l.ok("noor", { type: "ca.setState", policyId: l.state.caPolicies[1]!.id, state: "on" });
    expect(evaluateConditionalAccess(l.state, ctx).outcome).toBe("blocked");
    expect(evaluateConditionalAccess(l.state, { ...ctx, country: "CA" }).outcome).toBe("mfaRequired");
    r = evaluateConditionalAccess(l.state, { ...ctx, accountId: "ea-emergency1" });
    expect(r.outcome).toBe("granted");
    expect(r.policies.every((p) => p.match === "excluded")).toBe(true);
  });
  it("rejects malformed ranges and contradictions", () => {
    const l = new Lab();
    for (const bad of ["192.0.2.0", "300.1.1.1/24", "192.0.2.0/33", "2001:db8::1::/64"]) expect(parseCidr(bad), bad).toBeUndefined();
    expect(cidrContains("2001:db8:10::/48", "2001:db8:10:5::9")).toBe(true);
    l.fails("noor", { type: "ca.saveLocation", location: { name: "Bad", type: "cidr", values: ["192.0.2.0/99"] } }, "INVALID_CIDR");
    l.fails("noor", { type: "ca.savePolicy", policy: { ...policy, includeAllUsers: false, includeGroupIds: ["eg-emergency"], excludeGroupIds: ["eg-emergency"], excludeAccountIds: [], includeAccountIds: [], apps: [], includeLocationIds: [], excludeLocationIds: [] } }, "CONTRADICTORY_POLICY");
    l.fails("noor", { type: "ca.savePolicy", policy: { ...policy, grant: "block", excludeGroupIds: [], includeAccountIds: [], includeGroupIds: [], excludeAccountIds: [], apps: [], includeLocationIds: [], excludeLocationIds: [] } }, "CONTRADICTORY_POLICY");
  });
});

describe("sessions", () => {
  const open = (l: Lab, id: string) => l.state.sessions.filter((s) => s.accountId === id && !s.revokedAt).map((s) => s.kind).sort();
  it("T12 Entra reset ends password sessions, revoke ends the rest, Google is untouched", () => {
    const l = new Lab();
    const googleBefore = open(l, "ga-jordan");
    l.activate();
    l.ok("riley", { type: "account.resetPassword", accountId: "ea-jordan", mustChange: true, reason: R });
    expect(l.account("ea-jordan").passwordVersion).toBe(2);
    expect(open(l, "ea-jordan")).toEqual(["appIndependent", "entraAccess", "entraRefresh"]);
    l.ok("riley", { type: "account.revokeSessions", accountId: "ea-jordan", reason: R });
    expect(open(l, "ea-jordan")).toEqual(["appIndependent", "entraAccess"]);
    expect(open(l, "ga-jordan")).toEqual(googleBefore);
    expect(l.account("ga-jordan").passwordVersion).toBe(1);
  });
  it("T13 Google cookies and grants are separate, Entra is untouched", () => {
    const l = new Lab();
    const entra = open(l, "ea-jordan");
    l.ok("riley", { type: "account.resetCookies", accountId: "ga-jordan", reason: R });
    expect(open(l, "ga-jordan")).toEqual(["appIndependent"]);
    expect(l.state.grants.every((g) => !g.revokedAt)).toBe(true);
    l.ok("riley", { type: "grant.revoke", grantId: "gr-jordan-notes", reason: R });
    expect(l.state.grants.filter((g) => g.revokedAt).map((g) => g.id)).toEqual(["gr-jordan-notes"]);
    expect(open(l, "ea-jordan")).toEqual(entra);
  });
  it("T14 suspending keeps history and app sessions", () => {
    const l = new Lab();
    const events = l.state.events.length;
    l.ok("riley", { type: "account.setEnabled", accountId: "ga-jordan", enabled: false, reason: R });
    expect(open(l, "ga-jordan")).toEqual(["appIndependent"]);
    expect(l.state.grants.find((g) => g.id === "gr-jordan-notes")!.revokedAt).toBeUndefined();
    l.ok("riley", { type: "account.testSignIn", accountId: "ga-jordan" });
    expect(l.state.events).toHaveLength(events + 1);
    expect(l.state.events.at(-1)).toMatchObject({ action: "login_failure" });
  });
});
