import type { Account, AuditEvent, Group, LabState, Provider } from "./contracts";
import type { ActionOf, ActionType } from "./commands";
import { DomainError } from "./errors";

export type HandlerContext = { actorId: string; commandId: string };
export type HandlerOutput = {
  state: LabState; message: string; changed?: string[]; targetIds?: string[]; provider?: AuditEvent["provider"]; data?: unknown;
};
export type Handler<T extends ActionType> = (state: LabState, action: ActionOf<T>, ctx: HandlerContext) => HandlerOutput;
export type HandlerMap = { [T in ActionType]: Handler<T> };

export function getAccount(state: LabState, id: string, provider?: Provider): Account {
  const a = state.accounts.find((x) => x.id === id);
  if (!a) throw new DomainError("NOT_FOUND", "That account does not exist.");
  if (provider && a.provider !== provider) {
    throw new DomainError("WRONG_PROVIDER", `This action applies to ${provider === "entra" ? "Entra" : "Google"} accounts only.`, "Open the account in the other workspace. The two accounts are independent.");
  }
  return a;
}
export function getGroup(state: LabState, id: string): Group {
  const g = state.groups.find((x) => x.id === id);
  if (!g) throw new DomainError("NOT_FOUND", "That group does not exist.");
  return g;
}
export const patch = <T extends { id: string }>(list: T[], id: string, change: Partial<T>): T[] =>
  list.map((x) => (x.id === id ? { ...x, ...change } : x));

/** Next deterministic id. Returns the state with the counter moved on. */
export function nextId(state: LabState, prefix: string): [LabState, string] {
  const seq = state.seq + 1;
  return [{ ...state, seq }, `${prefix}-${seq}`];
}
