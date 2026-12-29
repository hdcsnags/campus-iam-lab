import type { AuditEvent, LabState } from "./contracts";
import { zCommand, type Action, type ActionType, type Command } from "./commands";
import { reconcile } from "./clock";
import { DENIAL_CODES, DomainError, type LabError } from "./errors";
import { can } from "./permissions";
import type { Handler, HandlerMap } from "./handler";
import { directoryHandlers } from "./directory";
import { entraHandlers } from "./entra/handlers";
import { googleHandlers } from "./google/handlers";
import { exchangeHandlers } from "./exchange/handlers";
import { switchHandlers } from "./switch/handlers";
import { labHandlers } from "./scenario/handlers";

export type Result =
  | { ok: true; state: LabState; message: string; data?: unknown; replayed?: boolean }
  | { ok: false; state: LabState; error: LabError; replayed?: boolean };

const HANDLERS: HandlerMap = { ...directoryHandlers, ...entraHandlers, ...googleHandlers, ...exchangeHandlers, ...switchHandlers, ...labHandlers };
/** Learner bookkeeping would drown out administrative actions in the audit trail. */
const UNAUDITED: ReadonlySet<ActionType> = new Set(["ticket.update"]);

const providerOf = (state: LabState, a: Action): AuditEvent["provider"] => {
  if ("provider" in a) return a.provider;
  if ("accountId" in a) return state.accounts.find((x) => x.id === a.accountId)?.provider ?? "lab";
  if ("groupId" in a) return state.groups.find((x) => x.id === a.groupId)?.provider ?? "lab";
  if (/^mail/.test(a.type)) return "exchange";
  if (/^switch\./.test(a.type)) return "switch";
  if (/^(pim|ca)\./.test(a.type)) return "entra";
  if (/^(rule|alert|ou|grant)\./.test(a.type)) return "google";
  return "lab";
};
const targetsOf = (a: Action): string[] => {
  const out: string[] = [];
  for (const k of ["accountId", "groupId", "ouId", "grantId", "targetId", "eligibleId", "requestId", "activationId", "assignmentId", "policyId", "ruleId", "alertId", "batchId", "mailboxId", "evidenceId"]) {
    const v = (a as Record<string, unknown>)[k];
    if (typeof v === "string") out.push(v);
  }
  return out;
};

/**
 * Validate, authorize and apply one command. Pure: the input state is never modified, and
 * a rejection returns it unchanged except for expiry reconciliation and the audit record.
 */
export function dispatch(input: LabState, raw: Command): Result {
  const parsed = zCommand.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const error: LabError = { code: "INVALID_COMMAND", message: issue?.message ?? "The request is not valid.", next: "Check the highlighted values and try again." };
    return { ok: false, state: input, error };
  }
  const command = parsed.data;
  const { action, actorId } = command;

  const seen = Object.hasOwn(input.commands, command.id) ? input.commands[command.id] : undefined;
  if (seen) {
    return seen.ok
      ? { ok: true, state: input, message: "Already done. Nothing was repeated.", replayed: true }
      : { ok: false, state: input, replayed: true, error: { code: (seen.code ?? "INVALID_COMMAND") as LabError["code"], message: "This request was already rejected." } };
  }

  const state = reconcile(input, input.now);
  const provider = providerOf(state, action);
  const record = (s: LabState, outcome: AuditEvent["outcome"], extra: Partial<AuditEvent>): LabState => {
    const seq = s.seq + 1;
    const audited = !UNAUDITED.has(action.type);
    const entry: AuditEvent = {
      id: `aud-${seq}`, time: s.now, actorId, provider, commandId: command.id, action: action.type,
      targetIds: targetsOf(action), outcome, scenarioId: s.scenario?.id, ...extra,
    };
    return {
      ...s, seq,
      commands: { ...s.commands, [command.id]: outcome === "succeeded" ? { ok: true } : { ok: false, code: extra.reasonCode } },
      audit: audited ? [...s.audit, entry] : s.audit,
    };
  };

  try {
    if (state.scenario && !state.scenario.allowedActorIds.includes(actorId)) {
      throw new DomainError("PERSONA_NOT_ALLOWED", "This persona is not part of the current exercise.", "Choose one of the personas listed on the ticket.");
    }
    if (state.ticket.status === "closed" && !/^(ticket|query|clock)\./.test(action.type)) {
      throw new DomainError("TICKET_CLOSED", "The ticket is closed, so this exercise no longer accepts changes.", "Reopen the ticket or start a new attempt.");
    }
    const handler = HANDLERS[action.type] as Handler<ActionType>;
    const out = handler(state, action as never, { actorId, commandId: command.id });
    const reason = "reason" in action ? action.reason : undefined;
    const next = record(out.state, "succeeded", {
      reason, changedFields: out.changed, ...(out.targetIds ? { targetIds: out.targetIds } : {}), ...(out.provider ? { provider: out.provider } : {}),
    });
    return { ok: true, state: reconcile(next, next.now), message: out.message, data: out.data };
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    const error: LabError = { code: e.code, message: e.message, next: e.next };
    return { ok: false, error, state: record(state, DENIAL_CODES.has(e.code) ? "denied" : "invalid", { reasonCode: e.code }) };
  }
}

export { can };
