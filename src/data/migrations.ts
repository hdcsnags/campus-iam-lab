import { SCHEMA_VERSION, zState, type LabState } from "../domain/contracts";

type Raw = Record<string, unknown> & { meta?: { schemaVersion?: unknown } };
/** Key: the version being upgraded from. Add an entry whenever SCHEMA_VERSION goes up. */
export const MIGRATIONS: Record<number, (s: Raw) => Raw> = {};

export type Loaded = { ok: true; state: LabState } | { ok: false; reason: string };

/** Bring stored or imported data up to date and validate it. Never throws, never mutates the input. */
export function loadState(raw: unknown, migrations = MIGRATIONS, target: number = SCHEMA_VERSION): Loaded {
  if (typeof raw !== "object" || raw === null) return { ok: false, reason: "This is not a saved lab." };
  let s = raw as Raw;
  const found = s.meta?.schemaVersion;
  if (typeof found !== "number") return { ok: false, reason: "The saved lab has no version." };
  let version: number = found;
  if (version > target) return { ok: false, reason: `The saved lab uses version ${version}, which is newer than this app.` };
  while (version < target) {
    const up = migrations[version];
    if (!up) return { ok: false, reason: `Version ${version} is no longer supported.` };
    s = up(structuredClone(s));
    version += 1;
    s = { ...s, meta: { ...s.meta, schemaVersion: version } };
  }
  const parsed = zState.safeParse(s);
  if (!parsed.success) {
    const i = parsed.error.issues[0]!;
    return { ok: false, reason: `The saved lab is damaged at ${i.path.join(".") || "the top level"}.` };
  }
  const outside = parsed.data.accounts.find((a) => !/@(?:[a-z]+\.)?example\.org$/.test(a.login));
  if (outside) return { ok: false, reason: "The file contains a login outside example.org. Only fictional accounts are accepted." };
  return { ok: true, state: parsed.data };
}
