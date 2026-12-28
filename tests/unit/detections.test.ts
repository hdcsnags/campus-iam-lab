import { describe, expect, it } from "vitest";
import type { DetectionRule, EventRow, LabState } from "../../src/domain/contracts";
import { findTriggers } from "../../src/domain/detections/engine";
import { addMinutes } from "../../src/domain/time";
import { Lab } from "../helpers";

const T0 = "2026-12-28T14:00:00.000Z";
const ev = (id: string, min: number, who = "ga-lena"): EventRow => ({ id, time: addMinutes(T0, min), provider: "google", source: "drive", accountId: who, action: "download", outcome: "success", ip: "192.0.2.1", provenance: "replay", details: {} });
const rule = (x: Partial<DetectionRule> = {}): DetectionRule => ({
  id: "r", name: "Rule", enabled: true, source: "drive", conditions: [{ field: "action", op: "eq", value: "download" }], combine: "all", threshold: 1, windowMinutes: 10, groupBy: "accountId",
  severity: "low", alertEnabled: true, notificationRecipients: [], dedupMinutes: 0, activeSinceSeq: 0, createdBy: "p-casey", ...x,
});
const { id: _i, activeSinceSeq: _a, createdBy: _c, ...input } = rule({ name: "Roster rule", notificationRecipients: ["p-casey"], conditions: [{ field: "action", op: "eq", value: "change_document_visibility" }, { field: "docTitle", op: "contains", value: "roster" }, { field: "visibility", op: "eq", value: "public_on_the_web" }] });

describe("T16 thresholds and windows", () => {
  const s: LabState = new Lab().state;
  const count = (r: DetectionRule, events: EventRow[]) => findTriggers(s, r, events).length;
  it("excludes an event exactly one window old and includes one just inside", () => {
    expect(count(rule({ threshold: 2 }), [ev("a", 0), ev("b", 10)])).toBe(0);
    expect(count(rule({ threshold: 2 }), [ev("a", 0), ev("b", 9.99)])).toBe(1);
  });
  it("counts identical timestamps in id order and ignores duplicate ids", () => {
    expect(findTriggers(s, rule({ threshold: 2 }), [ev("b", 0), ev("a", 0)])[0]!.evidenceIds).toEqual(["a", "b"]);
    expect(count(rule({ threshold: 2 }), [ev("a", 0), ev("a", 0)])).toBe(0);
  });
  it("groups by key or across everyone", () => {
    const mixed = [ev("a", 0), ev("b", 1, "ga-imani")];
    expect(count(rule({ threshold: 2 }), mixed)).toBe(0);
    expect(count(rule({ threshold: 2, groupBy: "all" }), mixed)).toBe(1);
  });
  it("suppresses inside the dedup period and allows the boundary", () => {
    expect(count(rule({ dedupMinutes: 5 }), [ev("a", 0), ev("b", 4), ev("c", 5)])).toBe(2);
  });
});

describe("T15 preview and replay", () => {
  it("previews without mutation, alerts once, and never double-counts", () => {
    const l = new Lab();
    const events = l.state.events;
    l.ok("casey", { type: "rule.preview", rule: input });
    expect([l.state.events, l.state.alerts, l.state.rules.length]).toEqual([events, [], 1]);
    l.ok("casey", { type: "rule.save", rule: input });
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "same" });
    expect(l.state.alerts).toHaveLength(1);
    expect(l.state.alerts[0]!.evidenceIds).toEqual(["ev-roster-public"]);
    expect(l.state.audit.some((a) => a.action === "rule.notify")).toBe(true);
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "same" });
    expect(l.state.alerts).toHaveLength(1);
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "new" });
    expect(l.state.alerts).toHaveLength(2);
  });
  it("ignores disabled rules and events that arrived before the rule", () => {
    const l = new Lab();
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "same" });
    const ruleId = l.ok("casey", { type: "rule.save", rule: input }) as string;
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "same" });
    expect(l.state.alerts).toHaveLength(0);
    l.ok("casey", { type: "rule.setEnabled", ruleId, enabled: false });
    l.ok("casey", { type: "events.replay", batchId: "batch-roster", mode: "new" });
    expect(l.state.alerts).toHaveLength(0);
  });
  it("validates fields, needs an event condition and the right role", () => {
    const l = new Lab();
    l.fails("casey", { type: "rule.save", rule: { ...input, conditions: [...input.conditions, { field: "country", op: "eq", value: "CA" }] } }, "UNSUPPORTED_FIELD");
    l.fails("casey", { type: "rule.save", rule: { ...input, conditions: input.conditions.slice(1) } }, "UNSUPPORTED_FIELD");
    l.fails("casey", { type: "rule.save", rule: { ...input, threshold: 0 } }, "INVALID_COMMAND");
    l.fails("riley", { type: "rule.save", rule: input }, "FORBIDDEN");
  });
});
