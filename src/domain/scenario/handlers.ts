import type { AuditEvent, EventRow, LabState } from "../contracts";
import { reconcile } from "../clock";
import { runRules } from "../detections/engine";
import { DomainError } from "../errors";
import type { HandlerMap } from "../handler";
import { settle } from "../switch/bench";
import { addMinutes, byTimeThenId, iso, maxInstant, ms } from "../time";

const ticketOpen = (state: LabState) => {
  if (!state.scenario) throw new DomainError("NO_TICKET", "There is no active ticket in the open sandbox.", "Start an exercise from Learn.");
  if (state.ticket.status === "closed") throw new DomainError("TICKET_CLOSED", "The ticket is closed.", "Reopen it to change your work.");
};

/** Id of the fixture event an occurrence was copied from. */
export const baseEventId = (id: string): string => id.split("~")[0]!;

export const labHandlers: Pick<HandlerMap,
  "events.replay" | "clock.advance" | "query.record" | "ticket.toggleEvidence" | "ticket.update" | "ticket.close" | "ticket.reopen"
> = {
  "events.replay": (state, a, ctx) => {
    const batch = state.batches.find((b) => b.id === a.batchId);
    if (!batch) throw new DomainError("NOT_FOUND", "That event set does not exist.");
    const asNew = a.mode === "new" && batch.runs > 0;
    const sorted = [...batch.events].sort(byTimeThenId);
    const shift = asNew ? ms(addMinutes(state.now, 1)) - ms(sorted[0]!.time) : 0;
    const incoming: EventRow[] = sorted.map((e) => ({
      ...e, provenance: "replay", ...(asNew ? { id: `${e.id}~${batch.runs + 1}`, time: iso(ms(e.time) + shift) } : {}),
    }));
    const known = new Set(state.events.map((e) => e.id));
    const fresh = incoming.filter((e) => !known.has(e.id));
    if (!fresh.length) {
      return { state, message: "These events were already received. Nothing was counted twice and no alert was created.", changed: ["events: 0 new"], data: { fresh: 0, alerts: 0 } };
    }
    const now = maxInstant(state.now, fresh.at(-1)!.time);
    let s: LabState = {
      ...reconcile(state, now),
      events: [...state.events, ...fresh], ingestLog: [...state.ingestLog, ...fresh.map((e) => e.id)],
      batches: state.batches.map((b) => (b.id === batch.id ? { ...b, runs: b.runs + 1 } : b)),
    };
    const alerts = runRules(s, fresh.map((e) => e.id));
    const audit: AuditEvent[] = [];
    let seq = s.seq;
    for (const al of alerts) {
      const base = { time: al.time, actorId: "system", provider: "google" as const, commandId: ctx.commandId, outcome: "succeeded" as const, scenarioId: s.scenario?.id };
      seq += 1;
      audit.push({ ...base, id: `aud-${seq}`, action: "rule.alert", targetIds: [al.id, al.ruleId] });
      const to = s.rules.find((r) => r.id === al.ruleId)?.notificationRecipients ?? [];
      if (to.length) {
        seq += 1;
        audit.push({ ...base, id: `aud-${seq}`, action: "rule.notify", targetIds: [al.id, ...to] });
      }
    }
    s = { ...s, seq, alerts: [...s.alerts, ...alerts], audit: [...s.audit, ...audit] };
    return {
      state: s, data: { fresh: fresh.length, alerts: alerts.length }, changed: [`events: ${fresh.length} new`, `alerts: ${alerts.length} new`],
      message: `${fresh.length} ${fresh.length === 1 ? "event" : "events"} received. ${alerts.length} alert${alerts.length === 1 ? "" : "s"} created.`,
    };
  },

  "clock.advance": (state, a) => {
    const now = addMinutes(state.now, a.minutes);
    return { state: { ...reconcile(state, now), switch: settle(state.switch, now) }, message: `The simulated clock moved forward ${a.minutes < 120 ? `${a.minutes} minutes` : `${+(a.minutes / 60).toFixed(1)} hours`}.`, changed: [`now: ${now}`] };
  },

  "query.record": (state, a, { actorId }) => ({
    state: { ...state, queryRuns: [...state.queryRuns, { time: state.now, actorId, text: a.text }].slice(-60) }, message: "Query recorded.",
  }),

  "ticket.toggleEvidence": (state, a) => {
    ticketOpen(state);
    const t = state.ticket;
    const has = t.evidenceIds.includes(a.evidenceId);
    const exists = state.events.some((e) => e.id === a.evidenceId) || state.alerts.some((e) => e.id === a.evidenceId) || state.audit.some((e) => e.id === a.evidenceId) || state.messages.some((e) => e.id === a.evidenceId);
    if (!has && !exists) throw new DomainError("NOT_FOUND", "That record does not exist.");
    if (!has && t.evidenceIds.length >= 40) throw new DomainError("INVALID_COMMAND", "A ticket holds at most 40 records.", "Keep the records that support your conclusion.");
    const evidenceIds = has ? t.evidenceIds.filter((x) => x !== a.evidenceId) : [...t.evidenceIds, a.evidenceId];
    return { state: { ...state, ticket: { ...t, evidenceIds, status: "inProgress" } }, message: has ? "Removed from the ticket." : "Added to the ticket as evidence.", changed: [has ? "evidence removed" : "evidence added"] };
  },

  "ticket.update": (state, a) => {
    ticketOpen(state);
    const { type: _type, answers, ...rest } = a;
    const set = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    return { state: { ...state, ticket: { ...state.ticket, ...set, answers: { ...state.ticket.answers, ...answers }, status: "inProgress" } }, message: "Ticket saved." };
  },

  "ticket.close": (state) => {
    ticketOpen(state);
    const t = state.ticket;
    const missing: string[] = [];
    if (!t.disposition) missing.push("a finding");
    if (t.notes.trim().length < 20) missing.push("notes of at least 20 characters");
    if (t.disposition !== "fulfilled" && !t.evidenceIds.length) missing.push("at least one evidence record");
    if (missing.length) throw new DomainError("TICKET_INCOMPLETE", `Before closing, add ${missing.join(", ")}.`);
    return { state: { ...state, ticket: { ...t, status: "closed", closedAt: state.now } }, message: "Ticket closed.", changed: ["status: closed", `finding: ${t.disposition}`] };
  },

  "ticket.reopen": (state) => {
    if (state.ticket.status !== "closed") throw new DomainError("NO_CHANGE", "The ticket is already open.");
    if (state.scenario?.mode === "assessment") throw new DomainError("TICKET_CLOSED", "An assessment ticket cannot be reopened.", "Start a new attempt instead.");
    return { state: { ...state, ticket: { ...state.ticket, status: "inProgress", closedAt: undefined } }, message: "Ticket reopened. Earlier actions still count.", changed: ["status: inProgress"] };
  },
};
