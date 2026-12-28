/** Educational activity-rule engine. Pure: takes events and rules, returns alerts. */
import type { Alert, DetectionRule, EventRow, LabState, RuleCondition, RuleSource } from "../contracts";
import { byTimeThenId, ms } from "../time";

export type RuleField = { key: string; label: string; values?: string[] };

export const RULE_FIELDS: Record<RuleSource, RuleField[]> = {
  drive: [
    { key: "action", label: "Event", values: ["view", "download", "edit", "change_user_access", "change_document_visibility"] },
    { key: "docTitle", label: "Document title" },
    { key: "visibility", label: "Visibility", values: ["private", "shared_internally", "shared_externally", "people_with_link", "public_on_the_web"] },
    { key: "actor", label: "Actor login" },
    { key: "ip", label: "IP address" },
  ],
  login: [
    { key: "action", label: "Event", values: ["login_success", "login_failure", "login_challenge", "logout"] },
    { key: "country", label: "Country" },
    { key: "ip", label: "IP address" },
    { key: "actor", label: "Actor login" },
  ],
  oauth: [
    { key: "action", label: "Event", values: ["authorize", "revoke", "activity"] },
    { key: "app", label: "Application name" },
    { key: "scopes", label: "Scopes" },
    { key: "actor", label: "Actor login" },
  ],
  audit: [
    { key: "action", label: "Event" },
    { key: "actor", label: "Actor login" },
    { key: "outcome", label: "Outcome", values: ["success", "failure"] },
  ],
};

export function eventField(state: LabState, e: EventRow, key: string): string {
  switch (key) {
    case "action": return e.action;
    case "outcome": return e.outcome;
    case "ip": return e.ip ?? "";
    case "country": return e.country ?? "";
    case "app": return e.app ?? "";
    case "actor": return state.accounts.find((a) => a.id === (e.actorId ?? e.accountId))?.login ?? "";
    default: return String(e.details[key] ?? "");
  }
}

export function matchCondition(state: LabState, e: EventRow, c: RuleCondition): boolean {
  const actual = eventField(state, e, c.field).toLowerCase();
  const wanted = (Array.isArray(c.value) ? c.value : [c.value]).map((v) => v.toLowerCase());
  if (c.op === "contains") return wanted.some((v) => actual.includes(v));
  return wanted.includes(actual);
}

export function matchRule(state: LabState, rule: Pick<DetectionRule, "source" | "conditions" | "combine">, e: EventRow): boolean {
  if (e.provider !== "google" || e.source !== rule.source) return false;
  return rule.combine === "all"
    ? rule.conditions.every((c) => matchCondition(state, e, c))
    : rule.conditions.some((c) => matchCondition(state, e, c));
}

export type Trigger = { time: string; groupKey: string; evidenceIds: string[] };

/**
 * Window is (t - windowMinutes, t]: an event exactly windowMinutes old has left it.
 * Dedup suppresses triggers strictly less than dedupMinutes after the previous alert.
 * `freshIds` limits which events may trigger; others can still count toward a threshold.
 */
export function findTriggers(state: LabState, rule: DetectionRule, events: EventRow[], freshIds?: ReadonlySet<string>, lastAlertAt = new Map<string, number>()): Trigger[] {
  const unique = [...new Map(events.map((e) => [e.id, e])).values()].filter((e) => matchRule(state, rule, e)).sort(byTimeThenId);
  const last = new Map(lastAlertAt);
  const windows = new Map<string, EventRow[]>();
  const out: Trigger[] = [];
  for (const e of unique) {
    const key = rule.groupBy === "all" ? "all" : ((rule.groupBy === "ip" ? e.ip : (e.actorId ?? e.accountId)) ?? "unknown");
    const t = ms(e.time);
    const win = (windows.get(key) ?? []).filter((x) => ms(x.time) > t - rule.windowMinutes * 60_000);
    win.push(e);
    windows.set(key, win);
    if (win.length < rule.threshold || (freshIds && !freshIds.has(e.id))) continue;
    const prev = last.get(key);
    if (prev !== undefined && t - prev < rule.dedupMinutes * 60_000) continue;
    last.set(key, t);
    out.push({ time: e.time, groupKey: key, evidenceIds: win.map((x) => x.id) });
  }
  return out;
}

/** Evaluate newly ingested events. State must already contain them in events and ingestLog. */
export function runRules(state: LabState, freshIds: string[]): Alert[] {
  const fresh = new Set(freshIds);
  const byId = new Map(state.events.map((e) => [e.id, e]));
  const alerts: Alert[] = [];
  for (const rule of state.rules) {
    if (!rule.enabled || !rule.alertEnabled) continue;
    const visible = state.ingestLog.slice(rule.activeSinceSeq).flatMap((i) => byId.get(i) ?? []);
    const last = new Map<string, number>();
    for (const a of state.alerts) {
      if (a.ruleId === rule.id) last.set(a.groupKey, Math.max(last.get(a.groupKey) ?? 0, ms(a.time)));
    }
    for (const t of findTriggers(state, rule, visible, fresh, last)) {
      alerts.push({
        id: `alert-${rule.id}-${t.evidenceIds.at(-1)}`, ruleId: rule.id, ruleName: rule.name, source: rule.source,
        time: t.time, groupKey: t.groupKey, severity: rule.severity, evidenceIds: t.evidenceIds, status: "new",
      });
    }
  }
  return alerts;
}
