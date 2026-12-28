import type { Instant } from "./time";
import type { AuditEvent, LabState } from "./contracts";
import { addMinutes, ms } from "./time";

const REQUEST_TTL_MINUTES = 24 * 60;

/**
 * Expire everything that has passed its end time. Each expiry is audited once, because
 * the record changes status at the same moment and is skipped from then on.
 */
export function reconcile(state: LabState, now: Instant): LabState {
  const t = ms(now);
  const due = (x: { status: string; endsAt?: string }) => x.status === "enabled" && x.endsAt !== undefined && ms(x.endsAt) <= t;
  const staleRequest = (r: LabState["requests"][number]) =>
    r.state === "pending" && ms(addMinutes(r.requestedAt, REQUEST_TTL_MINUTES)) <= t;

  if (!state.assignments.some(due) && !state.pimMemberships.some(due) && !state.requests.some(staleRequest)) {
    return state.now === now ? state : { ...state, now };
  }

  let seq = state.seq;
  const audit: AuditEvent[] = [];
  const log = (time: Instant, provider: AuditEvent["provider"], action: string, targetIds: string[]) => {
    seq += 1;
    audit.push({
      id: `aud-${seq}`, time, actorId: "system", provider, commandId: `expiry-${seq}`,
      action, targetIds, outcome: "succeeded", scenarioId: state.scenario?.id,
    });
  };

  const assignments = state.assignments.map((a) => {
    if (!due(a)) return a;
    log(a.endsAt!, a.provider, a.kind === "active" ? "pim.expireActivation" : "pim.expireEligibility", [a.id, a.principalId, a.roleId]);
    return { ...a, status: "expired" as const };
  });
  const pimMemberships = state.pimMemberships.map((m) => {
    if (!due(m)) return m;
    log(m.endsAt!, "entra", m.kind === "active" ? "pim.expireActivation" : "pim.expireEligibility", [m.id, m.accountId, m.groupId]);
    return { ...m, status: "expired" as const };
  });
  const requests = state.requests.map((r) => {
    if (!staleRequest(r)) return r;
    const at = addMinutes(r.requestedAt, REQUEST_TTL_MINUTES);
    log(at, "entra", "pim.expireRequest", [r.id]);
    return { ...r, state: "expired" as const, decidedAt: at };
  });
  return { ...state, now, seq, assignments, pimMemberships, requests, audit: [...state.audit, ...audit] };
}
