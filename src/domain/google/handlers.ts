import type { DetectionRule } from "../contracts";
import { findTriggers, matchRule, RULE_FIELDS } from "../detections/engine";
import { DomainError } from "../errors";
import { getAccount, nextId, patch, type HandlerMap } from "../handler";
import { can, ouWithin, requirePermission } from "../permissions";
import { ms } from "../time";
import type { LabState } from "../contracts";

type RuleInput = Omit<DetectionRule, "id" | "activeSinceSeq" | "createdBy">;

function validateRule(state: LabState, rule: RuleInput): void {
  if (!state.features.activityRules) throw new DomainError("FEATURE_UNAVAILABLE", "Activity rules are turned off in this lab profile.");
  const fields = RULE_FIELDS[rule.source];
  const bad = rule.conditions.find((c) => !fields.some((f) => f.key === c.field));
  if (bad) throw new DomainError("UNSUPPORTED_FIELD", `${bad.field} is not available for this data source.`, `Use one of: ${fields.map((f) => f.label).join(", ")}.`);
  if (!rule.conditions.some((c) => c.field === "action")) {
    throw new DomainError("UNSUPPORTED_FIELD", "Every activity rule needs an Event condition.", "Add a condition on Event, such as document visibility changed.");
  }
  if (rule.conditions.some((c) => (c.op === "in") !== Array.isArray(c.value))) throw new DomainError("INVALID_COMMAND", "Use a list of values with 'is any of' and a single value with the other operators.");
  if (rule.notificationRecipients.some((r) => !state.persons.some((p) => p.id === r))) throw new DomainError("NOT_FOUND", "A notification recipient does not exist.");
}

const investigationOn = (state: LabState) => {
  if (!state.features.investigationTool) throw new DomainError("FEATURE_UNAVAILABLE", "The investigation tool is turned off in this lab profile.");
};

export const googleHandlers: Pick<HandlerMap,
  "account.resetCookies" | "account.moveOu" | "grant.revoke" | "ou.create" | "rule.save" | "rule.setEnabled" | "rule.preview" | "alert.update"
> = {
  "account.resetCookies": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId, "google");
    requirePermission(state, actorId, "google", "google:resetCookies", acct);
    let count = 0;
    const sessions = state.sessions.map((s) => {
      if (s.accountId !== acct.id || s.kind !== "googleCookie" || s.revokedAt || ms(s.expiresAt) <= ms(state.now)) return s;
      count += 1;
      return { ...s, revokedAt: state.now };
    });
    return {
      state: { ...state, sessions, accounts: patch(state.accounts, acct.id, { cookieResetAt: state.now }) }, changed: ["cookieResetAt", `cookieSessions: ${count} ended`],
      message: `${count} browser session${count === 1 ? "" : "s"} ended. App access grants were not changed.`,
    };
  },

  "account.moveOu": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId, "google");
    requirePermission(state, actorId, "google", "google:moveOu", acct);
    const to = state.orgUnits.find((o) => o.id === a.ouId);
    if (!to) throw new DomainError("NOT_FOUND", "That organizational unit does not exist.");
    if (acct.ouId === to.id) throw new DomainError("NO_CHANGE", "The user is already in that organizational unit.");
    const dest = can(state, actorId, "google", "google:moveOu", { ...acct, ouId: to.id });
    if (!dest.allowed) throw new DomainError("OUT_OF_SCOPE", `${to.name} is outside the organizational unit this role is limited to.`, "Ask an administrator with a wider scope.");
    const from = state.orgUnits.find((o) => o.id === acct.ouId)?.name ?? "none";
    return { state: { ...state, accounts: patch(state.accounts, acct.id, { ouId: to.id }) }, message: `${acct.displayName} moved to ${to.name}. Entra was not changed.`, changed: [`ouId: ${from} → ${to.name}`] };
  },

  "grant.revoke": (state, a, { actorId }) => {
    const g = state.grants.find((x) => x.id === a.grantId);
    if (!g) throw new DomainError("NOT_FOUND", "That app grant does not exist.");
    const acct = getAccount(state, g.accountId, "google");
    requirePermission(state, actorId, "google", "google:revokeGrant", acct);
    if (g.revokedAt) throw new DomainError("NO_CHANGE", "This grant is already revoked.");
    const [s, eventId] = nextId(state, "ev-rev");
    return {
      state: {
        ...s, grants: patch(s.grants, g.id, { revokedAt: state.now }),
        events: [...s.events, { id: eventId, time: state.now, provider: "google", source: "oauth", accountId: acct.id, action: "revoke", outcome: "success", app: g.appName, provenance: "simulated", details: { scopes: g.scopes.join(" "), appId: g.appId } }],
      },
      targetIds: [g.id, acct.id], changed: [`grant: ${g.appName}`],
      message: `${g.appName} lost access to this account. The user could approve it again unless app access control blocks it.`,
    };
  },

  "ou.create": (state, a, { actorId }) => {
    requirePermission(state, actorId, "google", "google:manageOu");
    if (!state.orgUnits.some((o) => o.id === a.parentId)) throw new DomainError("NOT_FOUND", "Choose a parent organizational unit.");
    if (state.orgUnits.some((o) => o.parentId === a.parentId && o.name.toLowerCase() === a.name.toLowerCase())) throw new DomainError("DUPLICATE_NAME", "That name is already used under this parent.");
    const [s, id] = nextId(state, "ou");
    const orgUnits = [...s.orgUnits, { id, name: a.name, parentId: a.parentId }];
    if (!orgUnits.some((o) => !o.parentId && ouWithin({ ...s, orgUnits }, id, o.id))) throw new DomainError("OU_CYCLE", "That would create a loop in the tree.");
    return { state: { ...s, orgUnits }, message: `${a.name} was created.`, targetIds: [id], changed: ["organizational unit"] };
  },

  "rule.save": (state, a, { actorId }) => {
    requirePermission(state, actorId, "google", "rules:write");
    validateRule(state, a.rule);
    if (state.rules.some((r) => r.id !== a.ruleId && r.name.toLowerCase() === a.rule.name.toLowerCase())) throw new DomainError("DUPLICATE_NAME", "Another rule already uses that name.");
    const activeSinceSeq = state.ingestLog.length;
    if (a.ruleId) {
      const old = state.rules.find((r) => r.id === a.ruleId);
      if (!old) throw new DomainError("NOT_FOUND", "That rule does not exist.");
      const changed = (Object.keys(a.rule) as (keyof RuleInput)[]).filter((k) => JSON.stringify(a.rule[k]) !== JSON.stringify(old[k]));
      if (!changed.length) throw new DomainError("NO_CHANGE", "Nothing was changed.");
      return { state: { ...state, rules: patch(state.rules, old.id, { ...a.rule, activeSinceSeq }) }, message: "Rule saved. It applies to events that arrive from now on.", changed, data: old.id };
    }
    const [s, id] = nextId(state, "rule");
    return {
      state: { ...s, rules: [...s.rules, { id, ...a.rule, activeSinceSeq, createdBy: actorId }] },
      message: "Rule created. It applies to events that arrive from now on.", targetIds: [id], changed: ["rule"], data: id,
    };
  },

  "rule.setEnabled": (state, a, { actorId }) => {
    requirePermission(state, actorId, "google", "rules:write");
    const r = state.rules.find((x) => x.id === a.ruleId);
    if (!r) throw new DomainError("NOT_FOUND", "That rule does not exist.");
    if (r.enabled === a.enabled) throw new DomainError("NO_CHANGE", "The rule is already in that state.");
    return {
      state: { ...state, rules: patch(state.rules, r.id, { enabled: a.enabled, ...(a.enabled ? { activeSinceSeq: state.ingestLog.length } : {}) }) },
      message: a.enabled ? "Rule turned on." : "Rule turned off. It will not create alerts.", changed: [`enabled: ${r.enabled} → ${a.enabled}`],
    };
  },

  "rule.preview": (state, a, { actorId }) => {
    requirePermission(state, actorId, "google", "rules:write");
    investigationOn(state);
    validateRule(state, a.rule);
    const rule: DetectionRule = { ...a.rule, id: "preview", activeSinceSeq: 0, createdBy: actorId };
    const matches = state.events.filter((e) => matchRule(state, rule, e));
    const triggers = findTriggers(state, rule, state.events);
    return { state, message: `${matches.length} past events match. The rule would have alerted ${triggers.length} time${triggers.length === 1 ? "" : "s"}.`, data: { matchIds: matches.map((m) => m.id), triggers }, changed: [`matches: ${matches.length}`] };
  },

  "alert.update": (state, a, { actorId }) => {
    requirePermission(state, actorId, "google", "alerts:manage");
    const al = state.alerts.find((x) => x.id === a.alertId);
    if (!al) throw new DomainError("NOT_FOUND", "That alert does not exist.");
    const next = {
      ...al, ...(a.assignToMe ? { assigneeId: actorId } : {}), ...(a.status ? { status: a.status } : {}),
      ...(a.disposition ? { disposition: a.disposition } : {}), ...(a.notes !== undefined ? { notes: a.notes } : {}),
    };
    if (next.status !== "new" && !next.assigneeId) throw new DomainError("INVALID_COMMAND", "Assign the alert before you change its status.");
    if (next.status === "resolved" && (!next.disposition || !next.notes)) throw new DomainError("INVALID_COMMAND", "Choose a finding and write a note before you close the alert.");
    const changed = (["assigneeId", "status", "disposition", "notes"] as const).filter((k) => next[k] !== al[k]).map((k) => (k === "notes" ? "notes" : `${k}: ${next[k]}`));
    if (!changed.length) throw new DomainError("NO_CHANGE", "Nothing was changed.");
    return { state: { ...state, alerts: patch(state.alerts, al.id, next) }, message: "Alert updated. Its evidence is unchanged.", changed };
  },
};
