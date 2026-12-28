/** Progress export and import. Parsing is separate from applying, so a bad file changes nothing. */
import { z } from "zod";
import type { LabState } from "../domain/contracts";
import { zAttempt, type Attempt } from "./db";
import { loadState } from "./migrations";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const zBundle = z.strictObject({ format: z.literal("campus-iam-lab"), version: z.literal(1), exportedAt: z.iso.datetime(), attempts: z.array(zAttempt).max(2000), sandbox: z.unknown().optional() });

export type ImportPreview = { exportedAt: string; attempts: Attempt[]; sandbox?: LabState };
export type ImportResult = { ok: true; preview: ImportPreview } | { ok: false; reason: string };

export function exportBundle(attempts: Attempt[], exportedAt: string, sandbox?: LabState): string {
  return JSON.stringify({ format: "campus-iam-lab", version: 1, exportedAt, attempts: attempts.filter((a) => a.status === "submitted"), ...(sandbox ? { sandbox } : {}) });
}

export function parseBundle(text: string): ImportResult {
  if (new Blob([text]).size > MAX_IMPORT_BYTES) return { ok: false, reason: "The file is larger than 5 MB." };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, reason: "The file is not valid JSON." }; }
  if (typeof raw === "object" && raw !== null && "version" in raw && raw.version !== 1) return { ok: false, reason: "The file was made by a different version of the lab and cannot be read." };
  const b = zBundle.safeParse(raw);
  if (!b.success) return { ok: false, reason: "The file is not a Campus IAM Lab export, or it is damaged." };
  const { exportedAt, attempts, sandbox } = b.data;
  if (attempts.some((a) => a.status !== "submitted")) return { ok: false, reason: "The file contains unfinished attempts." };
  if (sandbox === undefined) return { ok: true, preview: { exportedAt, attempts } };
  const s = loadState(sandbox);
  if (!s.ok) return s;
  if (s.state.scenario) return { ok: false, reason: "Only the open sandbox can be imported, not an exercise." };
  return { ok: true, preview: { exportedAt, attempts, sandbox: s.state } };
}
