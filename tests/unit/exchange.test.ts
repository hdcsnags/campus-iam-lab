import { describe, expect, it } from "vitest";
import { Lab } from "../helpers";

const rule = (x: object = {}) => ({ name: "Test rule", mode: "enforce" as const, conditions: [{ type: "subjectContains" as const, value: "invoice" }], action: { type: "prependSubject" as const, value: "[Check] " }, exceptSenders: [], ...x });

describe("Exchange", () => {
  it("needs the Exchange role for every change, and for a trace", () => {
    const l = new Lab();
    for (const who of ["riley", "harper", "alex", "dana"]) {
      l.fails(who, { type: "mailbox.setForwarding", mailboxId: "mb-fiona", forwarding: null }, "FORBIDDEN");
      l.fails(who, { type: "mailflow.saveRule", rule: rule() }, "FORBIDDEN");
      l.fails(who, { type: "mailflow.trace", sender: "", recipient: "", days: 2 }, "FORBIDDEN");
    }
    expect(l.state.audit.at(-1)).toMatchObject({ provider: "exchange", outcome: "denied" });
  });
  it("accepts only reserved example addresses", () => {
    const l = new Lab();
    for (const to of ["someone@gmail.com", "someone@example.org.evil.com", "nobody", "a@notexample.org"]) l.fails("morgan", { type: "mailbox.setForwarding", mailboxId: "mb-avery", forwarding: { to, keepCopy: true } }, "INVALID_DOMAIN");
    l.fails("morgan", { type: "mailbox.setForwarding", mailboxId: "mb-avery", forwarding: { to: "nobody.here@staff.example.org", keepCopy: true } }, "NOT_FOUND");
    l.ok("morgan", { type: "mailbox.setForwarding", mailboxId: "mb-avery", forwarding: { to: "avery@home.example", keepCopy: false } });
  });
  it("keeps the three delegation rights apart and refuses duplicate addresses", () => {
    const l = new Lab();
    l.ok("morgan", { type: "mailbox.setDelegates", mailboxId: "mb-rowan", right: "fullAccess", accountIds: ["ea-lena"] });
    expect(l.state.mailboxes.find((m) => m.id === "mb-rowan")).toMatchObject({ fullAccess: ["ea-lena"], sendAs: [], sendOnBehalf: [] });
    l.fails("morgan", { type: "mailbox.setDelegates", mailboxId: "mb-rowan", right: "sendAs", accountIds: ["ga-lena"] }, "WRONG_PROVIDER");
    l.fails("morgan", { type: "mailbox.createShared", displayName: "Second desk", address: "service.desk@staff.example.org" }, "DUPLICATE_NAME");
    l.fails("morgan", { type: "mailbox.createShared", displayName: "Notices", address: "office.notices@staff.example.org" }, "DUPLICATE_NAME");
  });
  it("leaves distribution lists to Exchange administrators", () => {
    const l = new Lab();
    l.fails("alex", { type: "group.addMember", groupId: "eg-dl-offices", accountId: "ea-avery", as: "member" }, "FORBIDDEN");
    l.ok("morgan", { type: "group.addMember", groupId: "eg-dl-offices", accountId: "ea-avery", as: "member" });
  });
  it("creates rules disabled", () => {
    const l = new Lab();
    const ruleId = l.ok("morgan", { type: "mailflow.saveRule", rule: rule() }) as string;
    expect(l.state.mailRules.at(-1)).toMatchObject({ id: ruleId, enabled: false, createdBy: "p-morgan" });
    l.ok("morgan", { type: "mailflow.setRuleEnabled", ruleId, enabled: true });
    l.ok("morgan", { type: "mailflow.saveRule", ruleId, rule: rule({ mode: "test" }) });
    expect(l.state.mailRules.at(-1)).toMatchObject({ enabled: true, mode: "test" });
  });
});
