import { useState } from "react";
import { useLab } from "../../app/store";
import type { DetectionRule, RuleCondition, RuleSource } from "../../domain/contracts";
import { RULE_FIELDS } from "../../domain/detections/engine";
import type { LabError } from "../../domain/errors";
import { PERSONAS } from "../../domain/personas";
import { Blade, Cmd, Grid, LabBox, MenuButton } from "../../ui/console";
import { About, Check, Dialog, ErrorNote, Field, Gate, QuickButton, SelectField, Tag, TextField } from "../../ui/kit";
import { AccountLink, eventName } from "../../ui/records";
import { Time } from "../../ui/kit";

type Draft = Omit<DetectionRule, "id" | "activeSinceSeq" | "createdBy">;
export const SOURCE_NAME: Record<RuleSource, string> = { drive: "Drive log events", login: "User login events", oauth: "OAuth log events", audit: "Admin log events" };
const BLANK: Draft = { name: "", enabled: true, source: "drive", conditions: [{ field: "action", op: "eq", value: "change_document_visibility" }], combine: "all", threshold: 1, windowMinutes: 60, groupBy: "all", severity: "medium", alertEnabled: true, notificationRecipients: [], dedupMinutes: 0 };
const OPS = [["eq", "is"], ["contains", "contains"], ["in", "is any of"]] as const;
const phrase = (r: Draft) => r.conditions.map((c) => `${RULE_FIELDS[r.source].find((f) => f.key === c.field)?.label ?? c.field} ${OPS.find(([k]) => k === c.op)![1]} ${[c.value].flat().join(", ")}`).join(r.combine === "all" ? " and " : " or ");

export function Rules() {
  const lab = useLab((s) => s.lab);
  const [edit, setEdit] = useState<DetectionRule | "new">();
  return (
    <Blade title="Rules" crumbs={[["Home", "/google"]]} commands={<><MenuButton icon="plus" label="Create rule" items={[["Activity", () => setEdit("new")], ["Data protection", undefined], ["Trust", undefined]]} /><Cmd icon="download" label="Download rules" /></>}>
      <Gate provider="google" permission="rules:read">
        <Grid label="Rules" rows={lab.rules} rowKey={(r) => r.id} empty="No rules yet." columns={[
          { head: "Name", cell: (r) => <><button type="button" className="link" onClick={() => setEdit(r)}>{r.name}</button><div className="muted">{phrase(r)}</div></> }, { head: "Rule type", cell: () => "Activity" }, { head: "Data source", cell: (r) => SOURCE_NAME[r.source] }, { head: "Severity", cell: (r) => r.severity[0]!.toUpperCase() + r.severity.slice(1) },
          { head: "Alerts", num: true, cell: (r) => lab.alerts.filter((a) => a.ruleId === r.id).length }, { head: "Status", cell: (r) => <Tag tone={r.enabled ? "good" : "idle"}>{r.enabled ? "Active" : "Inactive"}</Tag> },
          { head: "Action", cell: (r) => <QuickButton action={{ type: "rule.setEnabled", ruleId: r.id, enabled: !r.enabled }}>{r.enabled ? "Make inactive" : "Make active"}<span className="sr"> {r.name}</span></QuickButton> }]} />
        <LabBox title="Replay events">
          <p>Sends a prepared set of events through the rules. The clock moves to the last event. Sending the same set again adds nothing, because each event is counted once.</p>
          {lab.batches.length === 0 ? <p className="muted">This exercise has no event sets to replay.</p> : <ul className="actions-list">{lab.batches.map((b) => <li key={b.id}><div><h3>{b.title}</h3><p>{b.description} {b.runs > 0 && `Sent ${b.runs} ${b.runs === 1 ? "time" : "times"}.`}</p></div><div className="row"><QuickButton small={false} action={{ type: "events.replay", batchId: b.id, mode: "same" }}>{b.runs ? "Replay same events" : "Replay events"}<span className="sr"> {b.title}</span></QuickButton>{b.runs > 0 && <QuickButton small={false} action={{ type: "events.replay", batchId: b.id, mode: "new" }}>Send as new events<span className="sr"> {b.title}</span></QuickButton>}</div></li>)}</ul>}
        </LabBox>
        <About sources={["G-RULE", "G-INV", "G-EVENTS"]}><p>The wizard's three steps follow Google's written help, and the layout is approximate. Google combined reporting rules into activity rules. Every rule needs an Event condition. Real rules on some data sources can also suspend a user or force a password change. Lab rules only alert. Available features depend on the edition, and the lab assumes Education Plus.</p></About>
      </Gate>
      {edit && <RuleWizard rule={edit === "new" ? undefined : edit} onClose={() => setEdit(undefined)} />}
    </Blade>
  );
}

type Preview = { matchIds: string[]; triggers: { time: string; evidenceIds: string[] }[] };
function RuleWizard({ rule, onClose }: { rule?: DetectionRule; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const run = useLab((s) => s.run);
  const [r, setR] = useState<Draft>(() => { if (!rule) return BLANK; const { id: _i, activeSinceSeq: _a, createdBy: _c, ...d } = rule; return d; });
  const [error, setError] = useState<LabError>();
  const [at, setAt] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const fields = RULE_FIELDS[r.source];
  const change = (d: Partial<Draft>) => { setR({ ...r, ...d }); setPreview(undefined); };
  const cond = (i: number, c: RuleCondition) => change({ conditions: r.conditions.map((x, n) => (n === i ? c : x)) });
  const first = (key: string) => fields.find((f) => f.key === key)?.values?.[0] ?? "";
  const test = async () => { const x = await run({ type: "rule.preview", rule: { ...r, name: r.name.trim() || "Untitled rule" } }, { quiet: true }); setError(x.ok ? undefined : x.error); setPreview(x.ok ? (x.data as Preview) : undefined); };
  const save = async () => { const x = await run({ type: "rule.save", ...(rule ? { ruleId: rule.id } : {}), rule: r }); if (x.ok) onClose(); else setError(x.error); };
  return (
    <Dialog title={rule ? `Edit ${rule.name}` : "Create activity rule"} onClose={onClose} variant="wide">
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (at < 2) setAt(at + 1); else void save(); }}>
        <ol className="steps">{["Rule name", "Conditions", "Actions"].map((n, i) => <li key={n} aria-current={i === at ? "step" : undefined}>{n}</li>)}</ol>
        {at === 0 && <TextField label="Rule name *" name="name" value={r.name} required onChange={(e) => change({ name: e.target.value })} />}
        {at === 1 && <><div className="grid2">
          <SelectField label="Data source" value={r.source} options={Object.entries(SOURCE_NAME)} onChange={(e) => { const source = e.target.value as RuleSource; change({ source, conditions: [{ field: "action", op: "eq", value: RULE_FIELDS[source][0]!.values?.[0] ?? "" }] }); }} /></div>
        <fieldset><legend>Conditions</legend>
          <SelectField label="Match" value={r.combine} options={[["all", "All conditions"], ["any", "Any condition"]]} onChange={(e) => change({ combine: e.target.value as "all" | "any" })} />
          {r.conditions.map((c, i) => {
            const values = fields.find((f) => f.key === c.field)?.values;
            return (
              <div className="condition" key={i}>
                <SelectField label={`Field ${i + 1}`} value={c.field} options={fields.map((f) => [f.key, f.label])} onChange={(e) => cond(i, { field: e.target.value, op: "eq", value: first(e.target.value) })} />
                <SelectField label={`Operator ${i + 1}`} value={c.op} options={OPS} onChange={(e) => { const op = e.target.value as RuleCondition["op"]; const one = [c.value].flat()[0] ?? ""; cond(i, { ...c, op, value: op === "in" ? [one] : one }); }} />
                {c.op === "in" && values ? <div className="field"><span className="label">Values {i + 1}</span><div className="scroll-list" role="group" aria-label={`Values ${i + 1}`}>{values.map((v) => <Check key={v} label={v} checked={c.value.includes(v)} onChange={() => { const cur = [c.value].flat(); cond(i, { ...c, value: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }); }} />)}</div></div>
                  : c.op === "in" ? <TextField label={`Values ${i + 1}`} name={`v${i}`} value={[c.value].flat().join(", ")} hint="Separate with commas." onChange={(e) => cond(i, { ...c, value: e.target.value.split(/,\s*/) })} />
                    : values && c.op === "eq" ? <SelectField label={`Value ${i + 1}`} value={String(c.value)} options={values.map((v) => [v, v])} onChange={(e) => cond(i, { ...c, value: e.target.value })} />
                      : <TextField label={`Value ${i + 1}`} name={`v${i}`} value={String(c.value)} required onChange={(e) => cond(i, { ...c, value: e.target.value })} />}
                <button type="button" className="btn small" disabled={r.conditions.length === 1} onClick={() => change({ conditions: r.conditions.filter((_, n) => n !== i) })}>Remove<span className="sr"> condition {i + 1}</span></button>
              </div>
            );
          })}
          <div className="row"><button type="button" className="btn small" disabled={r.conditions.length >= 8} onClick={() => { const f = fields.find((x) => !r.conditions.some((c) => c.field === x.key)) ?? fields[0]!; change({ conditions: [...r.conditions, { field: f.key, op: f.values ? "eq" : "contains", value: first(f.key) }] }); }}>Add condition</button></div>
        </fieldset>
        <LabBox title="Test on past events"><div className="row"><button type="button" className="btn" onClick={() => void test()}>Test on past events</button></div><div aria-live="polite">{preview && <div className="note"><strong>{preview.matchIds.length} past events match. The rule would have alerted {preview.triggers.length} {preview.triggers.length === 1 ? "time" : "times"}.</strong>
          {preview.matchIds.slice(0, 5).map((id) => { const e = lab.events.find((x) => x.id === id)!; return <div key={id}>{eventName(e.action)} by <AccountLink id={e.accountId} />, <Time at={e.time} /> {e.details.docTitle && `(${String(e.details.docTitle)})`}</div>; })}</div>}</div></LabBox></>}
        {at === 2 && <>
        <fieldset><legend>Threshold</legend><div className="grid2">
          <TextField label="Matching events" name="threshold" type="number" min={1} max={1000} value={r.threshold} onChange={(e) => change({ threshold: Number(e.target.value) })} /><TextField label="Within (minutes)" name="window" type="number" min={1} max={1440} value={r.windowMinutes} onChange={(e) => change({ windowMinutes: Number(e.target.value) })} /></div></fieldset>
        <LabBox title="Extra threshold options"><div className="grid2">
          <SelectField label="Count events" value={r.groupBy} options={[["all", "Across everyone"], ["accountId", "Per user"], ["ip", "Per IP address"]]} onChange={(e) => change({ groupBy: e.target.value as DetectionRule["groupBy"] })} />
          <TextField label="Quiet period after an alert (minutes)" name="dedup" type="number" min={0} max={1440} value={r.dedupMinutes} onChange={(e) => change({ dedupMinutes: Number(e.target.value) })} /></div></LabBox>
        <fieldset><legend>Actions</legend><div className="grid2"><SelectField label="Severity" value={r.severity} options={[["high", "High"], ["medium", "Medium"], ["low", "Low"]]} onChange={(e) => change({ severity: e.target.value as DetectionRule["severity"] })} />
          <Field label="Email notification recipient" hint="Recorded in the activity log. No email is sent.">{(p) => <select {...p} value={r.notificationRecipients[0] ?? ""} onChange={(e) => change({ notificationRecipients: e.target.value ? [e.target.value] : [] })}><option value="">Nobody</option>{PERSONAS.filter((x) => !x.instructor).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field></div>
          <Check label="Send to alert center" checked={r.alertEnabled} onChange={() => change({ alertEnabled: !r.alertEnabled })} /><Check label="Rule is active" checked={r.enabled} onChange={() => change({ enabled: !r.enabled })} /></fieldset></>}
        <ErrorNote error={error} />
        <div className="foot"><button type="button" className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>Back</button><button className="btn primary">{at < 2 ? "Continue" : rule ? "Update rule" : "Create rule"}</button></div>
      </form>
    </Dialog>
  );
}
