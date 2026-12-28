/**
 * Audited predicate registry. Content refers to these by id with validated parameters.
 * Predicates read current state, chosen evidence and the append-only audit history, so
 * undoing a wrong action does not hide it. Instructor actions never earn or lose credit.
 */
import { z } from "zod";
import type { AuditEvent, LabState } from "../contracts";
import { matchRule } from "../detections/engine";
import { evaluateConditionalAccess } from "../entra/conditionalAccess";
import { eligibleRecord } from "../entra/handlers";
import { isInstructor } from "../personas";
import { effectiveRoles, isLive, memberIds } from "../permissions";
import { ms } from "../time";
import { baseEventId } from "./handlers";
import { execute, type QueryResult } from "../../kql/executor";
import { parse } from "../../kql/parser";
import { buildTables } from "../../kql/schema";

export type PredicateContext = { state: LabState; baseline: LabState };
type Predicate = { check: (ctx: PredicateContext, raw: unknown) => boolean };
const define = <S extends z.ZodType>(schema: S, fn: (ctx: PredicateContext, p: z.infer<S>) => boolean): Predicate & { schema: S } => ({ schema, check: (ctx, raw) => fn(ctx, schema.parse(raw)) });

const id = z.string();
const none = z.strictObject({});
const learner = (s: LabState): AuditEvent[] => s.audit.filter((a) => a.actorId !== "system" && !isInstructor(a.actorId));
const done = (s: LabState, action: string, target?: string) => learner(s).filter((a) => a.action === action && a.outcome === "succeeded" && (!target || a.targetIds.includes(target)));
const byLogin = (s: LabState, provider: string, login: string) => s.accounts.find((a) => a.provider === provider && a.login === login);

/** Evidence expressed as fixture event ids. An alert stands for the events inside it. */
const evidence = (s: LabState): Set<string> => new Set(s.ticket.evidenceIds.flatMap((e) => [baseEventId(e), ...(s.alerts.find((a) => a.id === e)?.evidenceIds.map(baseEventId) ?? [])]));

const activations = (s: LabState, targetId: string) =>
  s.requests.filter((r) => r.state === "activated" && !isInstructor(r.requesterId) && eligibleRecord(s, r.targetType, r.eligibleAssignmentId)?.targetId === targetId)
    .flatMap((r) => [...s.assignments, ...s.pimMemberships].find((x) => x.id === r.activationId) ?? []);

const results = (s: LabState): { result: QueryResult; summarized: boolean }[] => {
  const seen = new Set<string>();
  return s.queryRuns.flatMap((q) => {
    if (isInstructor(q.actorId) || seen.has(q.text)) return [];
    seen.add(q.text);
    try {
      return [{ result: execute(q.text, buildTables(s, "sentinel"), ms(q.time)), summarized: parse(q.text).ops.some((o) => o.k === "summarize") }];
    } catch { return []; }
  });
};

/** Actions that change an identity or its access. */
const IDENTITY_ACTIONS = ["account.update", "account.setEnabled", "account.resetPassword", "account.revokeSessions", "account.resetCookies", "account.moveOu", "grant.revoke", "group.addMember", "group.removeMember"];

export const PREDICATES = {
  accountMatches: define(z.strictObject({ provider: z.enum(["entra", "google"]), login: z.string(), displayName: z.string().optional(), schoolId: id.optional(), department: z.string().optional(), jobTitle: z.string().optional(), ouId: id.optional() }), ({ state }, { provider, login, ...want }) => {
    const a = byLogin(state, provider, login);
    return !!a && a.enabled && Object.entries(want).every(([k, v]) => String(a[k as keyof typeof a] ?? "").toLowerCase() === String(v).toLowerCase());
  }),
  membership: define(z.strictObject({ provider: z.enum(["entra", "google"]), login: z.string(), groupId: id, member: z.boolean() }), ({ state }, p) => {
    const a = byLogin(state, p.provider, p.login);
    const g = state.groups.find((x) => x.id === p.groupId);
    return !!a && !!g && memberIds(state, g).includes(a.id) === p.member;
  }),
  hasNoRoles: define(z.strictObject({ login: z.string() }), ({ state }, { login }) => {
    const mine = state.accounts.filter((a) => a.login === login);
    return mine.length > 0 && mine.every((a) => !effectiveRoles(state, a.id).length && !state.assignments.some((x) => x.principalId === a.id && isLive(x, state.now)));
  }),
  holdsRole: define(z.strictObject({ login: z.string() }), ({ state }, { login }) => state.accounts.some((a) => a.login === login && effectiveRoles(state, a.id).length > 0)),
  extraGroups: define(z.strictObject({ login: z.string(), allowed: z.array(id) }), ({ state }, p) => {
    const mine = state.accounts.filter((a) => a.login === p.login).map((a) => a.id);
    return state.groups.some((g) => g.membershipType === "assigned" && !p.allowed.includes(g.id) && g.memberAccountIds.some((m) => mine.includes(m)));
  }),
  actionDone: define(z.strictObject({ action: z.string(), target: id.optional() }), ({ state }, p) => done(state, p.action, p.target).length > 0),
  touchedOthers: define(z.strictObject({ allowed: z.array(id), logins: z.array(z.string()).default([]) }), ({ state }, p) => {
    const ok = new Set([...p.allowed, ...state.accounts.filter((a) => p.logins.includes(a.login)).map((a) => a.id)]);
    const accounts = new Set(state.accounts.map((a) => a.id));
    return learner(state).some((a) => a.outcome === "succeeded" && IDENTITY_ACTIONS.includes(a.action) && a.targetIds.some((t) => accounts.has(t) && !ok.has(t)));
  }),
  activated: define(z.strictObject({ targetId: id }), ({ state }, p) => activations(state, p.targetId).length > 0),
  activationEnded: define(z.strictObject({ targetId: id }), ({ state }, p) => { const xs = activations(state, p.targetId); return xs.length > 0 && xs.every((x) => !isLive(x, state.now)); }),
  deniedAfterEnd: define(z.strictObject({ targetId: id, actions: z.array(z.string()) }), ({ state }, p) => {
    const ends = activations(state, p.targetId).filter((x) => !isLive(x, state.now)).map((x) => ms(x.endsAt!));
    return ends.length > 0 && learner(state).some((a) => a.outcome === "denied" && p.actions.includes(a.action) && ms(a.time) >= Math.min(...ends));
  }),
  permanentPrivilege: define(none, ({ state }) => learner(state).some((a) => a.action === "pim.assign" && a.outcome === "succeeded" && a.changedFields?.some((c) => c.startsWith("active:")))),
  passwordReset: define(z.strictObject({ accountId: id }), ({ state, baseline }, p) => {
    const v = (s: LabState) => s.accounts.find((a) => a.id === p.accountId)?.passwordVersion ?? 0;
    return v(state) > v(baseline) && done(state, "account.resetPassword", p.accountId).length > 0;
  }),
  sessionsEnded: define(z.strictObject({ accountId: id, kind: z.enum(["entraRefresh", "googleCookie"]) }), ({ state }, p) => {
    const xs = state.sessions.filter((s) => s.accountId === p.accountId && s.kind === p.kind);
    return xs.some((s) => s.revokedAt) && xs.every((s) => s.revokedAt || ms(s.expiresAt) <= ms(state.now));
  }),
  grantRevoked: define(z.strictObject({ grantId: id }), ({ state }, p) => done(state, "grant.revoke", p.grantId).length > 0 && !!state.grants.find((g) => g.id === p.grantId)?.revokedAt),
  otherGrantRevoked: define(z.strictObject({ except: id }), ({ state }, p) => learner(state).some((a) => a.action === "grant.revoke" && a.outcome === "succeeded" && !a.targetIds.includes(p.except))),
  testedAfterFix: define(z.strictObject({ accountId: id }), ({ state }, p) => {
    const list = learner(state).filter((a) => a.outcome === "succeeded" && a.targetIds.includes(p.accountId));
    const lastFix = list.findLastIndex((a) => IDENTITY_ACTIONS.includes(a.action));
    return lastFix >= 0 && list.slice(lastFix).some((a) => a.action === "account.testSignIn");
  }),
  evidence: define(z.strictObject({ anyOf: z.array(id).min(1), min: z.number().int().min(1).default(1) }), ({ state }, p) => { const e = evidence(state); return p.anyOf.filter((x) => e.has(x)).length >= p.min; }),
  auditEvidence: define(none, ({ state }) => state.ticket.evidenceIds.some((e) => state.audit.some((a) => a.id === e && a.outcome === "succeeded"))),
  closedAs: define(z.strictObject({ disposition: z.string() }), ({ state }, p) => state.ticket.status === "closed" && state.ticket.disposition === p.disposition),
  residual: define(z.strictObject({ oneOf: z.array(z.string()) }), ({ state }, p) => p.oneOf.includes(state.ticket.residual)),
  answer: define(z.strictObject({ id: z.string(), accepted: z.array(z.string()) }), ({ state }, p) => {
    const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
    return p.accepted.map(norm).includes(norm(state.ticket.answers[p.id] ?? ""));
  }),
  policyOutcome: define(z.strictObject({ cases: z.array(z.strictObject({ accountId: id, app: z.string(), expect: z.enum(["granted", "mfaRequired", "blocked"]) })) }), ({ state }, p) =>
    p.cases.every((c) => evaluateConditionalAccess(state, { accountId: c.accountId, app: c.app, ip: "198.51.100.20", country: "CA", deviceCompliant: true }).outcome === c.expect)),
  policyReportOnlyFirst: define(none, ({ state }) => {
    const saves = learner(state).filter((a) => a.provider === "entra" && a.outcome === "succeeded" && (a.action === "ca.savePolicy" || a.action === "ca.setState"));
    const report = saves.findIndex((a) => a.changedFields?.includes("state: reportOnly"));
    return report >= 0 && saves.slice(report + 1).some((a) => a.changedFields?.includes("state: on"));
  }),
  policyEverWrong: define(z.strictObject({ accountId: id, app: z.string() }), ({ state }, p) => evaluateConditionalAccess(state, { accountId: p.accountId, app: p.app, ip: "198.51.100.20", country: "CA", deviceCompliant: true }).outcome !== "granted"),
  ruleDetects: define(z.strictObject({ matches: z.array(id), ignores: z.array(id), ruleId: id.optional() }), ({ state }, p) => {
    const events = new Map(state.batches.flatMap((b) => b.events).map((e) => [e.id, e]));
    return state.rules.some((r) => r.enabled && r.alertEnabled && (p.ruleId ? r.id === p.ruleId : !isInstructor(r.createdBy)) &&
      p.matches.every((m) => matchRule(state, r, events.get(m)!)) && p.ignores.every((m) => !matchRule(state, r, events.get(m)!)));
  }),
  alertFor: define(z.strictObject({ eventId: id, exactlyOne: z.boolean().default(false), disposition: z.string().optional(), afterRuleChange: z.boolean().default(false) }), ({ state }, p) => {
    const changed = p.afterRuleChange ? learner(state).findLast((a) => a.action === "rule.save" && a.outcome === "succeeded")?.time : undefined;
    if (p.afterRuleChange && !changed) return false;
    const xs = state.alerts.filter((a) => a.evidenceIds.some((e) => baseEventId(e) === p.eventId) && (!changed || ms(a.time) > ms(changed)));
    if (p.exactlyOne && xs.length !== 1) return false;
    return xs.some((a) => !p.disposition || (a.status === "resolved" && a.disposition === p.disposition));
  }),
  ruleTurnedOff: define(z.strictObject({ ruleId: id }), ({ state }, p) => {
    const r = state.rules.find((x) => x.id === p.ruleId);
    return !r || !r.enabled || !r.alertEnabled;
  }),
  queryAggregates: define(z.strictObject({ value: z.string(), min: z.number() }), ({ state }, p) =>
    results(state).some(({ result, summarized }) => summarized && result.rows.some((r) => r.includes(p.value) && r.some((v, i) => typeof v === "number" && result.columns[i]!.type === "long" && v >= p.min)))),
  queryIsolates: define(z.strictObject({ values: z.array(z.string()), maxRows: z.number().int() }), ({ state }, p) =>
    results(state).some(({ result }) => result.total > 0 && result.total <= p.maxRows && result.rows.some((r) => p.values.every((v) => r.includes(v))))),
} as const;
export type PredicateId = keyof typeof PREDICATES;

export function runPredicate(ctx: PredicateContext, predicateId: string, params: unknown): boolean {
  if (!Object.hasOwn(PREDICATES, predicateId)) throw new Error(`Unknown predicate ${predicateId}`);
  return PREDICATES[predicateId as PredicateId].check(ctx, params);
}
