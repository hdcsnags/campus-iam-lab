/** IndexedDB persistence. Events and audit are append-only rows, so a command writes only what it added. */
import Dexie, { type Table } from "dexie";
import { z } from "zod";
import { zMode, type AuditEvent, type EventRow, type LabState } from "../domain/contracts";
import { loadState, type Loaded } from "./migrations";

const zScore = z.object({
  score: z.number().min(0).max(100), passed: z.boolean(), criticalMet: z.boolean(),
  objectives: z.array(z.object({ id: z.string(), title: z.string(), weight: z.number(), required: z.boolean(), met: z.boolean() })).max(50),
  penalties: z.array(z.object({ points: z.number(), explanation: z.string() })).max(50), forbidden: z.array(z.string()).max(50),
});
export const zAttempt = z.object({
  id: z.string().min(1).max(80), scenarioId: z.string().max(40), mode: zMode, startedAt: z.iso.datetime(), submittedAt: z.iso.datetime().optional(),
  status: z.enum(["active", "submitted", "abandoned"]), hintsUsed: z.number().int().min(0), score: zScore.optional(),
});
export type Attempt = z.infer<typeof zAttempt>;

type Core = Omit<LabState, "events" | "audit">;
type WorkspaceRow = { id: string; rev: number; core: Core };
type LogRow<T> = { ws: string; n: number; row: T };
export type Prefs = { activeWorkspace: string; personaId: string; timeZone: "utc" | "local"; queries: string[]; mode: "guided" | "practice" | "assessment" };

export class StaleWorkspaceError extends Error {
  constructor() { super("This lab was changed in another tab. Reload to continue from the latest state."); }
}

export class LabDb extends Dexie {
  workspaces!: Table<WorkspaceRow, string>;
  events!: Table<LogRow<EventRow>, [string, number]>;
  audit!: Table<LogRow<AuditEvent>, [string, number]>;
  attempts!: Table<Attempt, string>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor(name = "campus-iam-lab") {
    super(name);
    this.version(1).stores({ workspaces: "id", events: "[ws+n], ws", audit: "[ws+n], ws", attempts: "id, scenarioId", kv: "key" });
  }

  private get tenant() { return [this.workspaces, this.events, this.audit]; }

  /** Replace a workspace with a full state, optionally with the attempt that owns it. */
  async seed(id: string, state: LabState, attempt?: Attempt): Promise<number> {
    return this.transaction("rw", [...this.tenant, this.attempts], async () => {
      await this.removeRows(id);
      const { events, audit, ...core } = state;
      await this.workspaces.put({ id, rev: 1, core });
      await this.events.bulkPut(events.map((row, n) => ({ ws: id, n, row })));
      await this.audit.bulkPut(audit.map((row, n) => ({ ws: id, n, row })));
      if (attempt) await this.attempts.put(attempt);
      return 1;
    });
  }

  /** Commit one command atomically. Fails without writing if another tab moved the workspace on. */
  async commit(id: string, rev: number, prev: LabState, next: LabState, attempt?: Attempt): Promise<number> {
    return this.transaction("rw", [...this.tenant, this.attempts], async () => {
      const current = await this.workspaces.get(id);
      if (!current || current.rev !== rev) throw new StaleWorkspaceError();
      const { events, audit, ...core } = next;
      await this.workspaces.put({ id, rev: rev + 1, core });
      await this.events.bulkAdd(events.slice(prev.events.length).map((row, i) => ({ ws: id, n: prev.events.length + i, row })));
      await this.audit.bulkAdd(audit.slice(prev.audit.length).map((row, i) => ({ ws: id, n: prev.audit.length + i, row })));
      if (attempt) await this.attempts.put(attempt);
      return rev + 1;
    });
  }

  async load(id: string): Promise<(Loaded & { rev: number }) | undefined> {
    return this.transaction("r", this.tenant, async () => {
      const w = await this.workspaces.get(id);
      if (!w) return undefined;
      const [events, audit] = await Promise.all([this.events.where("ws").equals(id).sortBy("n"), this.audit.where("ws").equals(id).sortBy("n")]);
      return { ...loadState({ ...w.core, events: events.map((e) => e.row), audit: audit.map((a) => a.row) }), rev: w.rev };
    });
  }

  async removeWorkspace(id: string): Promise<void> {
    await this.transaction("rw", this.tenant, () => this.removeRows(id));
  }
  private async removeRows(id: string): Promise<void> {
    await this.workspaces.delete(id);
    await this.events.where("ws").equals(id).delete();
    await this.audit.where("ws").equals(id).delete();
  }

  async getPrefs(): Promise<Partial<Prefs>> { return ((await this.kv.get("prefs"))?.value ?? {}) as Partial<Prefs>; }
  async setPrefs(value: Prefs): Promise<void> { await this.kv.put({ key: "prefs", value }); }
  async clearAll(): Promise<void> {
    await this.transaction("rw", this.tables, async () => { for (const t of this.tables) await t.clear(); });
  }
}
