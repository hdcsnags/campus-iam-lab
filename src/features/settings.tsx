import { useState } from "react";
import { Link } from "react-router-dom";
import { useLab } from "../app/store";
import { exportBundle, MAX_IMPORT_BYTES, parseBundle, type ImportPreview } from "../data/transfer";
import type { Mode } from "../domain/contracts";
import { Check, Dialog, formatTime, Page, Section, SelectField, TextField } from "../ui/kit";
import { AuditTable, auditRows } from "../ui/records";
import { MODE_TEXT } from "./learn";

export function Activity() {
  const lab = useLab((s) => s.lab);
  const [q, setQ] = useState("");
  const [p, setP] = useState("");
  const own = auditRows({ ...lab, events: [] }).filter((r) => (!p || r.provider === p) && (!q || `${r.action} ${r.actor}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Page title="All activity" intro="Everything done in this workspace, across both platforms. No real product offers this combined view. The lab does, so you can review your own work.">
      <div className="filters" role="search"><TextField label="Action or actor" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="Platform" value={p} onChange={(e) => setP(e.target.value)} options={[["", "All"], ["entra", "Entra"], ["google", "Google"], ["lab", "Simulator"]]} /></div>
      <AuditTable key={q + p} caption={`${own.length} records`} rows={own} showProvider />
    </Page>
  );
}

export function Settings() {
  const { prefs, setPrefs, attempts, lab, resetAll, applyImport } = useLab();
  const [withSandbox, setWithSandbox] = useState(false);
  const [preview, setPreview] = useState<ImportPreview>();
  const [problem, setProblem] = useState<string>();
  const [wipe, setWipe] = useState(false);
  const done = attempts.filter((a) => a.status === "submitted").length;
  const canIncludeSandbox = !lab.scenario;
  const save = () => {
    const now = new Date().toISOString();
    const url = URL.createObjectURL(new Blob([exportBundle(attempts, now, withSandbox && canIncludeSandbox ? lab : undefined)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `campus-iam-lab-${now.slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const read = async (file?: File) => {
    setProblem(undefined);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return setProblem("The file is larger than 5 MB.");
    const r = parseBundle(await file.text());
    if (r.ok) setPreview(r.preview); else setProblem(r.reason);
  };
  return (
    <Page title="Settings">
      <Section title="Preferences"><div className="grid2">
        <SelectField label="Mode for new exercises" value={prefs.mode} hint={MODE_TEXT[prefs.mode]} options={[["guided", "Guided"], ["practice", "Practice"], ["assessment", "Assessment"]]} onChange={(e) => void setPrefs({ mode: e.target.value as Mode })} />
        <SelectField label="Show times in" value={prefs.timeZone} options={[["utc", "UTC"], ["local", "This computer's time zone"]]} onChange={(e) => void setPrefs({ timeZone: e.target.value as "utc" | "local" })} /></div></Section>
      <Section title="Export progress"><p>Your work is saved in this browser only. Clearing site data removes it, and other devices cannot see it. Export a file to keep or move your results.</p>
        {canIncludeSandbox && <Check label="Include the sandbox, with all its changes" checked={withSandbox} onChange={() => setWithSandbox(!withSandbox)} />}
        <div className="row"><button className="btn" onClick={save}>Export {done} {done === 1 ? "result" : "results"}</button></div></Section>
      <Section title="Import progress"><div className="field"><label htmlFor="import">Choose an export file</label><input id="import" type="file" accept="application/json,.json" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /><small>You see what is inside before anything changes.</small></div>
        {problem && <div className="note bad" role="alert"><strong>{problem}</strong>Nothing was imported.</div>}</Section>
      <Section title="Clear all lab data"><p>Removes every result, exercise and sandbox change from this browser.</p><div className="row"><button className="btn danger" onClick={() => setWipe(true)}>Clear all data</button></div></Section>
      <Section title="About this lab"><div className="prose"><p>Campus IAM Lab is a training simulator with an original interface. It is not affiliated with Microsoft or Google, and it never connects to a real organization. Every person, address and event is invented.</p><p>It teaches concepts and working habits. It does not certify anyone. The next step after it is supervised practice in a test environment you are allowed to use.</p><p>Do not type real names, logins or passwords into any field.</p></div></Section>
      {preview && <Dialog title="Import this file?" onClose={() => setPreview(undefined)}><div className="stack"><p>Exported {formatTime(preview.exportedAt, prefs.timeZone)}.</p><p>{preview.attempts.length} {preview.attempts.length === 1 ? "result" : "results"}. Results you already have are skipped.</p>{preview.sandbox && <p className="note warn">The file includes a sandbox. It replaces your current sandbox.</p>}
        <div className="dialog-foot"><button className="btn" onClick={() => setPreview(undefined)}>Cancel</button><button className="btn primary" onClick={() => void applyImport(preview).then(() => setPreview(undefined))}>Import</button></div></div></Dialog>}
      {wipe && <Dialog title="Clear all lab data?" onClose={() => setWipe(false)}><div className="stack"><p>This removes {done} {done === 1 ? "result" : "results"}, any exercise in progress and the sandbox. It cannot be undone. Export first if you want to keep your results.</p><div className="dialog-foot"><button className="btn" onClick={() => setWipe(false)}>Cancel</button><button className="btn danger" onClick={() => void resetAll().then(() => setWipe(false))}>Clear all data</button></div></div></Dialog>}
    </Page>
  );
}

export function NotFound() {
  return <Page title="Page not found"><p>This address does not match anything in the lab. <Link to="/">Go to Home</Link></p></Page>;
}
