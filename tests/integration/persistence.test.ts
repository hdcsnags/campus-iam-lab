import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LabDb, StaleWorkspaceError } from "../../src/data/db";
import { loadState } from "../../src/data/migrations";
import { buildFixture } from "../../src/data/seed";
import { exportBundle, parseBundle } from "../../src/data/transfer";
import { useLab } from "../../src/app/store";
import { Lab, R } from "../helpers";

let db: LabDb;
beforeEach(() => { db = new LabDb(`t-${Math.random()}`); });
afterEach(async () => { await db.delete(); });

describe("T01 storage", () => {
  it("round-trips a tenant and its appended rows", async () => {
    const l = new Lab();
    const before = l.state;
    const rev = await db.seed("w", before);
    l.ok("riley", { type: "account.testSignIn", accountId: "ga-jordan" });
    await db.commit("w", rev, before, l.state);
    const back = await db.load("w");
    expect(back?.ok && back.state).toEqual(l.state);
  });
  it("writes nothing when another tab has moved on", async () => {
    const l = new Lab();
    const before = l.state;
    const rev = await db.seed("w", before);
    l.ok("riley", { type: "account.resetCookies", accountId: "ga-jordan", reason: R });
    await db.commit("w", rev, before, l.state);
    await expect(db.commit("w", rev, before, l.state)).rejects.toBeInstanceOf(StaleWorkspaceError);
    expect(await db.audit.count()).toBe(l.state.audit.length);
  });
});

describe("T21 migration, import and isolation", () => {
  const s = buildFixture("compact");
  it("upgrades step by step and refuses unknown versions", () => {
    const old = { ...s, meta: { ...s.meta, schemaVersion: 0 }, features: undefined };
    expect(loadState(old, { 0: (x) => ({ ...x, features: s.features }), 1: (x) => x, 2: (x) => x })).toMatchObject({ ok: true });
    expect(loadState(old, {})).toMatchObject({ ok: false });
    expect(loadState({ ...s, meta: { ...s.meta, schemaVersion: 99 } })).toMatchObject({ ok: false });
  });
  it("upgrades a version 1 lab: Exchange is added and earlier work is kept", () => {
    const { mailboxes: _m, messages: _g, mailRules: _r, ...v1 } = buildFixture("sandbox");
    const worked = { ...v1, meta: { ...v1.meta, schemaVersion: 1 }, assignments: v1.assignments.filter((a) => a.id !== "as-morgan-exchange"), roles: v1.roles.filter((r) => r.id !== "r-exchange-admin"), accounts: v1.accounts.map((a) => (a.id === "ea-noah" ? { ...a, passwordVersion: 5 } : a)) };
    const r = loadState(worked);
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.accounts.find((a) => a.id === "ea-noah")?.passwordVersion).toBe(5);
    expect(r.state.mailboxes).toEqual(buildFixture("sandbox").mailboxes);
    expect(r.state.messages.map((m) => m.id).sort()).toEqual(buildFixture("sandbox").messages.map((m) => m.id).sort());
    const l = new Lab();
    l.state = r.state;
    l.ok("morgan", { type: "mailbox.setForwarding", mailboxId: "mb-fiona", forwarding: null });
    expect(loadState({ meta: { schemaVersion: 1 } })).toMatchObject({ ok: false });
  });
  it("upgrades a version 2 lab: the switch is added and earlier work is kept", () => {
    const { switch: _s, ...v2 } = buildFixture("sandbox");
    const r = loadState({ ...v2, meta: { ...v2.meta, schemaVersion: 2 }, accounts: v2.accounts.map((a) => (a.id === "ea-noah" ? { ...a, passwordVersion: 7 } : a)) });
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.accounts.find((a) => a.id === "ea-noah")?.passwordVersion).toBe(7);
    expect(r.state.switch).toEqual(buildFixture("sandbox").switch);
  });
  it("accepts its own export and rejects anything else", () => {
    expect(parseBundle(exportBundle([], s.now, s))).toMatchObject({ ok: true });
    const foreign = { ...s, accounts: s.accounts.map((a, i) => (i ? a : { ...a, login: "someone@real-board.ca" })) };
    for (const bad of ["{", "[]", '{"format":"campus-iam-lab","version":2}', exportBundle([], s.now, foreign), exportBundle([], s.now, { ...s, accounts: "x" } as never), " ".repeat(5 * 1024 * 1024 + 1)]) {
      expect(parseBundle(bad).ok).toBe(false);
    }
  });
  it("keeps attempts apart from the sandbox and keeps past scores on reset", async () => {
    const store = useLab.getState;
    await store().boot();
    const sandbox = store().lab;
    await store().startScenario("L07", "practice");
    const attempt = store().workspace;
    await store().run({ type: "ticket.toggleEvidence", evidenceId: "ev-rowan-pt1" });
    await store().run({ type: "ticket.toggleEvidence", evidenceId: "ev-rowan-home1" });
    await store().run({ type: "ticket.update", notes: "Same managed device, MFA done, travel on calendar.", disposition: "benign" });
    await store().run({ type: "ticket.close" });
    expect(store().attempts.find((a) => a.id === attempt)).toMatchObject({ status: "submitted", score: { score: 100, passed: true } });
    await store().resetCurrent();
    expect(store().workspace).not.toBe(attempt);
    expect(store().lab.ticket.evidenceIds).toEqual([]);
    expect(store().attempts.find((a) => a.id === attempt)?.score?.passed).toBe(true);
    await store().open("sandbox");
    expect(store().lab).toEqual(sandbox);
    await store().resetAll();
    expect(store().attempts).toEqual([]);
  });
});
