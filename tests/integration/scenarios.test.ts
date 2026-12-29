import { describe, expect, it } from "vitest";
import { MODULES } from "../../src/curriculum/modules";
import { SCENARIOS } from "../../src/curriculum/scenarios";
import { sourceById } from "../../src/curriculum/sources";
import { buildFixture, FIXTURES } from "../../src/data/seed";
import { personaById } from "../../src/domain/personas";
import { PREDICATES } from "../../src/domain/scenario/predicates";
import { Lab, R } from "../helpers";

const PRIYA = { displayName: "Priya Nand", login: "priya.nand@staff.example.org", kind: "staff", schoolId: "lakeside", department: "Science", jobTitle: "Teacher" } as const;
const visibilityRule = (values: string[]) => ({
  name: "Exposed class roster", enabled: true, source: "drive", combine: "all", threshold: 1, windowMinutes: 60, groupBy: "all", severity: "high", alertEnabled: true, notificationRecipients: [], dedupMinutes: 0,
  conditions: [{ field: "action", op: "eq", value: "change_document_visibility" }, { field: "docTitle", op: "contains", value: "roster" }, { field: "visibility", op: "in", value: values }],
}) as const;
const OUTSIDE = ["shared_externally", "people_with_link", "public_on_the_web"];

/** One complete, correct run of every exercise. */
const SOLUTIONS: Record<string, (l: Lab) => void> = {
  L01: (l) => {
    const entra = l.ok("alex", { type: "account.create", provider: "entra", ...PRIYA }) as string;
    l.ok("alex", { type: "account.create", provider: "google", ouId: "ou-teachers", ...PRIYA });
    for (const groupId of ["eg-staff-lakeside", "eg-science"]) l.ok("alex", { type: "group.addMember", groupId, accountId: entra, as: "member" });
    l.close("alex", "fulfilled");
  },
  L02: (l) => {
    l.ok("alex", { type: "account.update", accountId: "ea-eli", changes: { schoolId: "lakeside" } });
    l.ok("alex", { type: "account.moveOu", accountId: "ga-eli", ouId: "ou-stu-lakeside" });
    l.ok("alex", { type: "group.removeMember", groupId: "eg-robotics", accountId: "ea-eli", as: "member" });
    l.ok("alex", { type: "group.removeMember", groupId: "gg-robotics", accountId: "ga-eli", as: "member" });
    l.close("alex", "fulfilled");
  },
  L03: (l) => {
    l.activate();
    l.ok("riley", { type: "account.resetPassword", accountId: "ea-noah", mustChange: true, reason: R });
    l.ok("riley", { type: "clock.advance", minutes: 61 });
    l.fails("riley", { type: "account.resetPassword", accountId: "ea-noah", mustChange: true, reason: R }, "FORBIDDEN");
    l.close("riley", "fulfilled");
  },
  L04: (l) => {
    const requestId = l.ok("riley", { type: "pim.request", targetType: "group", eligibleId: "el-riley-groupops", justification: "Add Mia to Yearbook", minutes: 60, mfaAcknowledged: true }) as string;
    l.ok("dana", { type: "pim.decide", requestId, approve: true, reason: "Matches the ticket" });
    l.ok("riley", { type: "group.addMember", groupId: "eg-yearbook", accountId: "ea-mia", as: "member" });
    l.ok("riley", { type: "clock.advance", minutes: 60 });
    l.close("riley", "fulfilled");
  },
  L05: (l) => {
    const policyId = l.ok("noor", { type: "ca.savePolicy", policy: { name: "Payroll MFA", state: "reportOnly", includeAllUsers: false, includeAccountIds: [], includeGroupIds: ["eg-finance"], excludeAccountIds: [], excludeGroupIds: ["eg-emergency"], apps: ["Payroll Portal"], includeLocationIds: [], excludeLocationIds: [], device: "any", grant: "requireMfa" } }) as string;
    l.ok("noor", { type: "ca.whatIf", accountId: "ea-fiona", app: "Payroll Portal", ip: "203.0.113.4", country: "CA", deviceCompliant: true });
    l.ok("noor", { type: "ca.setState", policyId, state: "on" });
    l.close("noor", "fulfilled");
  },
  L06: (l) => {
    l.evidence("riley", "ev-avery-success", "ev-avery-f1");
    l.activate();
    l.ok("riley", { type: "account.resetPassword", accountId: "ea-avery", mustChange: true, reason: R });
    l.ok("riley", { type: "account.revokeSessions", accountId: "ea-avery", reason: R });
    l.ok("riley", { type: "account.testSignIn", accountId: "ea-avery" });
    l.close("riley", "truePositive", "accessTokens");
  },
  L07: (l) => { l.evidence("riley", "ev-rowan-pt1", "ev-rowan-home1"); l.close("riley", "benign"); },
  L08: (l) => {
    l.ok("casey", { type: "rule.save", rule: structuredClone(visibilityRule(OUTSIDE)) as never });
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "same" });
    const alertId = l.state.alerts[0]!.id;
    l.ok("casey", { type: "alert.update", alertId, assignToMe: true, status: "resolved", disposition: "truePositive", notes: "Roster was public." });
    l.evidence("casey", alertId);
    l.close("casey", "truePositive");
  },
  L09: (l) => {
    l.evidence("riley", "ev-imani-consent");
    l.ok("riley", { type: "grant.revoke", grantId: "gr-imani-merge", reason: R });
    l.ok("riley", { type: "account.resetCookies", accountId: "ga-imani", reason: R });
    l.ok("riley", { type: "account.testSignIn", accountId: "ga-imani" });
    l.close("riley", "truePositive");
  },
  L10: (l) => {
    l.evidence("riley", "ev-jordan-success", "ev-jordan-consent");
    l.activate();
    l.ok("riley", { type: "account.resetPassword", accountId: "ea-jordan", mustChange: true, reason: R });
    l.ok("riley", { type: "account.revokeSessions", accountId: "ea-jordan", reason: R });
    l.ok("riley", { type: "account.resetPassword", accountId: "ga-jordan", mustChange: true, reason: R });
    l.ok("riley", { type: "grant.revoke", grantId: "gr-jordan-notes", reason: R });
    for (const accountId of ["ea-jordan", "ga-jordan"]) l.ok("riley", { type: "account.testSignIn", accountId });
    l.close("riley", "truePositive", "accessTokens");
  },
  L11: (l) => {
    l.ok("riley", { type: "query.record", text: 'SigninLogs | where ResultType != "0" | summarize Tries = count(), Users = dcount(UserPrincipalName) by IPAddress | sort by Users' });
    l.ok("riley", { type: "query.record", text: 'SigninLogs | where IPAddress == "203.0.113.200" and ResultType == "0" | project TimeGenerated, UserPrincipalName, IPAddress' });
    l.ok("riley", { type: "ticket.update", answers: { ip: " 203.0.113.200 ", account: "Theo.Banks@students.example.org" } });
    l.evidence("riley", "ev-spray-success");
    l.close("riley", "truePositive");
  },
  L12: (l) => {
    l.ok("casey", { type: "events.replay", batchId: "batch-installer-1", mode: "same" });
    const alertId = l.state.alerts[0]!.id;
    l.ok("casey", { type: "alert.update", alertId, assignToMe: true, status: "resolved", disposition: "falsePositive", notes: "Approved release." });
    const { id, activeSinceSeq: _s, createdBy: _c, ...rule } = l.state.rules[0]!;
    l.ok("casey", { type: "rule.save", ruleId: id, rule: { ...rule, conditions: [...rule.conditions, { field: "visibility", op: "in", value: OUTSIDE }] } });
    l.ok("casey", { type: "events.replay", batchId: "batch-installer-2", mode: "same" });
    expect(l.state.alerts).toHaveLength(2);
    l.evidence("casey", alertId);
    l.close("casey", "falsePositive");
  },
  L13: (l) => {
    const mailboxId = l.ok("morgan", { type: "mailbox.createShared", displayName: "Cedar Grove Attendance", address: "attendance.cedar@staff.example.org" }) as string;
    for (const right of ["fullAccess", "sendAs"] as const) l.ok("morgan", { type: "mailbox.setDelegates", mailboxId, right, accountIds: ["ea-lena"] });
    l.close("morgan", "fulfilled");
  },
  L14: (l) => {
    expect(l.ok("morgan", { type: "mailflow.trace", sender: "northwind-supply.example", recipient: "fiona.grant", days: 1 })).toEqual(["msg-quote-1", "msg-quote-2"]);
    l.ok("morgan", { type: "ticket.update", answers: { status: "Failed", rule: "Block program attachments" } });
    l.evidence("morgan", "msg-quote-1");
    l.close("morgan", "benign");
  },
  L15: (l) => {
    l.evidence("morgan", "msg-payroll-fwd");
    l.ok("morgan", { type: "ticket.update", answers: { address: "fgrant.archive@quickpost.example" } });
    l.ok("morgan", { type: "mailbox.setForwarding", mailboxId: "mb-fiona", forwarding: null });
    l.close("morgan", "truePositive");
  },
  L16: (l) => {
    const groupId = l.ok("morgan", { type: "group.create", provider: "entra", name: "Emergency Contacts", description: "", kind: "distribution", membershipType: "assigned", roleAssignable: false, email: "emergency.contacts@staff.example.org" }) as string;
    for (const accountId of ["ea-rowan", "ea-lena", "ea-dana"]) l.ok("morgan", { type: "group.addMember", groupId, accountId, as: "member" });
    const ruleId = l.ok("morgan", { type: "mailflow.saveRule", rule: { name: "Label outside mail", mode: "enforce", conditions: [{ type: "senderLocation", value: "NotInOrganization" }], action: { type: "prependSubject", value: "[External] " }, exceptSenders: [] } }) as string;
    expect(l.score().objectives.find((o) => o.id === "rule")?.met).toBe(false);
    l.ok("morgan", { type: "mailflow.setRuleEnabled", ruleId, enabled: true });
    l.close("morgan", "fulfilled");
  },
};

describe("content", () => {
  it("refers only to things that exist, with valid parameters", () => {
    const listed = MODULES.flatMap((m) => m.scenarioIds).sort();
    expect(listed).toEqual(SCENARIOS.map((s) => s.id).sort());
    for (const s of SCENARIOS) {
      expect(FIXTURES[s.fixtureId], s.id).toBeDefined();
      const f = buildFixture(s.fixtureId);
      expect(s.sourceIds.every((x) => sourceById(x)), s.id).toBe(true);
      expect(s.allowedPersonaIds.every((x) => personaById(x)), s.id).toBe(true);
      expect(s.prerequisites.every((p) => listed.includes(p)), s.id).toBe(true);
      expect(s.ticket.targetAccountIds.every((t) => f.accounts.some((a) => a.id === t)), s.id).toBe(true);
      const eventIds = new Set([...f.events, ...f.batches.flatMap((b) => b.events), ...f.messages].map((e) => e.id));
      for (const c of [...s.objectives, ...s.penalties]) {
        expect(PREDICATES[c.predicateId as keyof typeof PREDICATES].schema.safeParse(c.params).success, `${s.id} ${c.predicateId}`).toBe(true);
        for (const e of JSON.stringify(c.params).match(/(?:ev|msg)-[\w-]+/g) ?? []) expect(eventIds.has(e), e).toBe(true);
      }
    }
  });
});

describe("every exercise", () => {
  // The switch tickets (N01 onwards) are worked in switch.test.ts.
  for (const s of SCENARIOS.filter((x) => !x.id.startsWith("N"))) {
    it(`${s.id} starts unsolved and can be completed with full marks`, () => {
      const l = Lab.scenario(s.id);
      expect(l.score().passed).toBe(false);
      SOLUTIONS[s.id]!(l);
      const score = l.score();
      expect(score.objectives.filter((o) => !o.met).map((o) => o.id)).toEqual([]);
      expect(score).toMatchObject({ score: 100, passed: true, penalties: [], forbidden: [] });
    });
  }
});

describe("T19 T20 wrong or incomplete work", () => {
  it("L10 penalizes the wrong Jordan even if undone, and fails without the app revocation", () => {
    const l = Lab.scenario("L10");
    l.ok("riley", { type: "account.setEnabled", accountId: "ga-jordanmills", enabled: false, reason: R });
    l.ok("riley", { type: "account.setEnabled", accountId: "ga-jordanmills", enabled: true, reason: R });
    SOLUTIONS.L10!(l);
    expect(l.score()).toMatchObject({ passed: false, criticalMet: true });
    const m = Lab.scenario("L10");
    m.evidence("riley", "ev-jordan-success", "ev-jordan-consent");
    m.close("riley", "truePositive", "accessTokens");
    expect(m.score().passed).toBe(false);
  });
  it("instructor work earns and costs nothing", () => {
    const l = Lab.scenario("L03");
    l.ok("instructor", { type: "pim.assign", targetType: "role", targetId: "r-helpdesk", accountId: "ea-harper", kind: "eligible", reason: R });
    expect(l.score()).toMatchObject({ score: 0, forbidden: [] });
  });
  it("L07 loses marks for acting on a benign account", () => {
    const l = Lab.scenario("L07");
    l.activate();
    l.ok("riley", { type: "account.resetPassword", accountId: "ea-rowan", mustChange: true, reason: R });
    SOLUTIONS.L07!(l);
    expect(l.score()).toMatchObject({ score: 60, passed: false });
  });
  it("L12 rejects turning the rule off", () => {
    const l = Lab.scenario("L12");
    l.ok("casey", { type: "rule.setEnabled", ruleId: "rule-exe", enabled: false });
    expect(l.score().passed).toBe(false);
  });
  it("will not close without a finding, notes and evidence, and locks assessments", () => {
    const l = Lab.scenario("L07", "assessment");
    l.fails("riley", { type: "ticket.close" }, "TICKET_INCOMPLETE");
    SOLUTIONS.L07!(l);
    l.fails("riley", { type: "ticket.reopen" }, "TICKET_CLOSED");
    l.fails("riley", { type: "account.testSignIn", accountId: "ea-rowan" }, "TICKET_CLOSED");
  });
});
