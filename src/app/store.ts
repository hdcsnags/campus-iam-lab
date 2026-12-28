import { create } from "zustand";
import { scenarioById } from "../curriculum/scenarios";
import { LabDb, StaleWorkspaceError, type Attempt, type Prefs } from "../data/db";
import { buildFixture } from "../data/seed";
import type { ImportPreview } from "../data/transfer";
import type { Action } from "../domain/commands";
import type { LabState, Mode } from "../domain/contracts";
import type { LabError } from "../domain/errors";
import { PERSONAS, personaById } from "../domain/personas";
import { scoreAttempt } from "../domain/scenario/scoring";
import { dispatch } from "../domain/transitions";

export const SANDBOX = "sandbox";
const DEFAULT_PREFS: Prefs = { activeWorkspace: SANDBOX, personaId: "p-riley", timeZone: "utc", queries: [], mode: "guided" };

export type Outcome = { ok: true; message: string; data?: unknown } | { ok: false; error: LabError };
type Notice = { id: number; tone: "ok" | "error"; text: string };

type Store = {
  status: "loading" | "ready" | "failed";
  failure?: string;
  lab: LabState;
  rev: number;
  workspace: string;
  prefs: Prefs;
  attempts: Attempt[];
  notice?: Notice;
  boot: () => Promise<void>;
  /** The only way the UI changes the tenant. */
  run: (action: Action, opts?: { quiet?: boolean }) => Promise<Outcome>;
  notify: (tone: Notice["tone"], text: string) => void;
  dismiss: () => void;
  setPrefs: (p: Partial<Prefs>) => Promise<void>;
  startScenario: (scenarioId: string, mode: Mode) => Promise<void>;
  open: (workspace: string) => Promise<void>;
  resetCurrent: () => Promise<void>;
  resetAll: () => Promise<void>;
  useHint: () => Promise<void>;
  applyImport: (p: ImportPreview) => Promise<void>;
};

export const db = new LabDb();
/** Everything that reads or writes the tenant goes through one queue, so commands never interleave. */
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(job: () => Promise<T>): Promise<T> => {
  const p = queue.then(job, job);
  queue = p.catch(() => undefined);
  return p;
};
let noticeId = 0;

export const activePersona = (lab: LabState, wanted: string): string =>
  lab.scenario && !lab.scenario.allowedActorIds.includes(wanted) ? lab.scenario.allowedActorIds[0]! : personaById(wanted) ? wanted : PERSONAS[0]!.id;

export const useLab = create<Store>()((set, get) => {
  const fail = (e: unknown) => set({ status: "failed", failure: e instanceof Error ? e.message : String(e) });
  const writePrefs = async (p: Partial<Prefs>) => {
    const prefs = { ...get().prefs, ...p };
    await db.setPrefs(prefs);
    set({ prefs });
  };
  const enter = async (workspace: string, lab: LabState, rev: number) => {
    await writePrefs({ activeWorkspace: workspace, personaId: activePersona(lab, get().prefs.personaId) });
    set({ lab, rev, workspace, status: "ready" });
  };
  const seedSandbox = async () => {
    const lab = buildFixture("sandbox");
    await enter(SANDBOX, lab, await db.seed(SANDBOX, lab));
  };
  const openNow = async (workspace: string) => {
    const w = await db.load(workspace);
    if (w?.ok) return enter(workspace, w.state, w.rev);
    if (w) get().notify("error", `${w.reason} A fresh sandbox was opened.`);
    if (workspace !== SANDBOX) {
      const s = await db.load(SANDBOX);
      if (s?.ok) return enter(SANDBOX, s.state, s.rev);
    }
    return seedSandbox();
  };
  const start = async (scenarioId: string, mode: Mode) => {
    const def = scenarioById(scenarioId);
    if (!def) throw new Error(`Unknown exercise ${scenarioId}`);
    const id = crypto.randomUUID();
    const lab: LabState = { ...buildFixture(def.fixtureId, undefined, new Date(def.anchorTime).toISOString()), scenario: { id: def.id, attemptId: id, mode, allowedActorIds: [...def.allowedPersonaIds, "p-instructor"] } };
    const attempt: Attempt = { id, scenarioId, mode, startedAt: new Date().toISOString(), status: "active", hintsUsed: 0 };
    const rev = await db.seed(id, lab, attempt);
    // Earlier tenants for this exercise are no longer needed. Their scores stay.
    const attempts = [...get().attempts];
    for (const [i, a] of attempts.entries()) {
      if (a.scenarioId !== scenarioId) continue;
      if (a.status === "active") { attempts[i] = { ...a, status: "abandoned" }; await db.attempts.put(attempts[i]!); }
      await db.removeWorkspace(a.id);
    }
    set({ attempts: [...attempts, attempt] });
    await writePrefs({ mode, personaId: def.allowedPersonaIds[0]! });
    await enter(id, lab, rev);
  };

  return {
    status: "loading", lab: buildFixture("compact"), rev: 0, workspace: SANDBOX, prefs: DEFAULT_PREFS, attempts: [],

    boot: () => serial(async () => {
      try {
        set({ prefs: { ...DEFAULT_PREFS, ...(await db.getPrefs()) }, attempts: await db.attempts.toArray() });
        await openNow(get().prefs.activeWorkspace);
      } catch (e) { fail(e); }
    }),

    run: (action, opts) => serial(async () => {
      const { lab, rev, workspace, prefs, attempts } = get();
      const r = dispatch(lab, { id: crypto.randomUUID(), actorId: activePersona(lab, prefs.personaId), action });
      let attempt = attempts.find((a) => a.id === workspace);
      const changed = attempt && r.ok && (action.type === "ticket.close" || action.type === "ticket.reopen");
      if (attempt && changed) {
        const def = scenarioById(attempt.scenarioId)!;
        attempt = action.type === "ticket.close"
          ? { ...attempt, status: "submitted", submittedAt: new Date().toISOString(), score: scoreAttempt(def, r.state, buildFixture(def.fixtureId)) }
          : { ...attempt, status: "active" };
      }
      try {
        if (r.state !== lab) set({ rev: await db.commit(workspace, rev, lab, r.state, changed ? attempt : undefined) });
      } catch (e) {
        const message = e instanceof StaleWorkspaceError ? e.message : "The change could not be saved, so nothing was changed.";
        get().notify("error", message);
        return { ok: false, error: { code: "INVALID_COMMAND", message, next: "Reload the page. If it happens again, check that this browser allows site storage." } };
      }
      set({ lab: r.state, ...(changed ? { attempts: attempts.map((a) => (a.id === attempt!.id ? attempt! : a)) } : {}) });
      if (!r.ok) return { ok: false, error: r.error };
      if (!opts?.quiet) get().notify("ok", r.message);
      return { ok: true, message: r.message, data: r.data };
    }),

    notify: (tone, text) => set({ notice: { id: (noticeId += 1), tone, text } }),
    dismiss: () => set({ notice: undefined }),
    setPrefs: (p) => serial(() => writePrefs(p)),
    startScenario: (scenarioId, mode) => serial(() => start(scenarioId, mode)),
    open: (workspace) => serial(() => openNow(workspace)),
    resetCurrent: () => serial(async () => {
      const { lab } = get();
      if (lab.scenario) await start(lab.scenario.id, lab.scenario.mode);
      else await seedSandbox();
      get().notify("ok", lab.scenario ? "A new attempt has started from the original data." : "The sandbox is back to its original data.");
    }),
    resetAll: () => serial(async () => {
      await db.clearAll();
      set({ attempts: [], prefs: DEFAULT_PREFS });
      await seedSandbox();
      get().notify("ok", "All local lab data was cleared.");
    }),
    useHint: () => serial(async () => {
      const a = get().attempts.find((x) => x.id === get().workspace);
      if (!a || a.status !== "active") return;
      const next = { ...a, hintsUsed: a.hintsUsed + 1 };
      await db.attempts.put(next);
      set({ attempts: get().attempts.map((x) => (x.id === a.id ? next : x)) });
    }),
    applyImport: (p) => serial(async () => {
      const mine = new Set(get().attempts.map((a) => a.id));
      const added = p.attempts.filter((a) => !mine.has(a.id));
      await db.attempts.bulkPut(added);
      set({ attempts: [...get().attempts, ...added] });
      if (p.sandbox) await enter(SANDBOX, p.sandbox, await db.seed(SANDBOX, p.sandbox));
      get().notify("ok", `Imported ${added.length} attempt${added.length === 1 ? "" : "s"}${p.sandbox ? " and the sandbox" : ""}.`);
    }),
  };
});
