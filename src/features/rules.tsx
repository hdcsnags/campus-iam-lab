import { useState } from "react";
import { useLab } from "../app/store";
import type { DetectionRule, RuleCondition, RuleSource } from "../domain/contracts";
import { RULE_FIELDS } from "../domain/detections/engine";
import type { LabError } from "../domain/errors";
import { PERSONAS } from "../domain/personas";
import { About, Check, DataTable, Dialog, ErrorNote, Field, Gate, Page, QuickButton, Section, SelectField, Tag, TextField } from "../ui/kit";
import { AccountLink, eventName } from "../ui/records";
import { Time } from "../ui/kit";

type Draft = Omit<DetectionRule, "id" | "activeSinceSeq" | "createdBy">;
export const SOURCE_NAME: Record<RuleSource, string> = { drive: "Drive log events", login: "User login events", oauth: "OAuth log events", audit: "Admin log events" };
const BLANK: Draft = { name: "", enabled: true, source: "drive", conditions: [{ field: "action", op: "eq", value: "change_document_visibility" }], combine: "all", threshold: 1, windowMinutes: 60, groupBy: "all", severity: "medium", alertEnabled: true, notificationRecipients: [], dedupMinutes: 0 };
const OPS = [["eq", "is"], ["contains", "contains"], ["in", "is any of"]] as const;
const phrase = (r: Draft) => r.conditions.map((c) => `${RULE_FIELDS[r.source].find((f) => f.key === c.field)?.label ?? c.field} ${OPS.find(([k]) => k === c.op)![1]} ${[c.value].flat().join(", ")}`).join(r.combine === "all" ? " and " : " or ");

export function Rules() {
  const lab = useLab((s) => s.lab);
  const [edit, setEdit] = useState<DetectionRule | "new">();
  return (
    <Page title="Activity rules" area="google" intro="Rules watch log events as they arrive and create alerts." actions={<button className="btn primary" onClick={() => setEdit("new")}>New rule</button>}>
      <Gate provider="google" permission="rules:read">
        <Section title="Rules"><DataTable caption={`${lab.rules.length} ${lab.rules.length === 1 ? "rule" : "rules"}`} rows={lab.rules} rowKey={(r) => r.id} empty="No rules yet." columns={[
          { head: "Rule", cell: (r) => <><button className="link" onClick={() => setEdit(r)}>{r.name}</button><div className="muted">{phrase(r)}</div></> }, { head: "Source", cell: (r) => SOURCE_NAME[r.source] }, { head: "Severity", cell: (r) => r.severity[0]!.toUpperCase() + r.severity.slice(1) },
          { head: "Alerts", num: true, cell: (r) => lab.alerts.filter((a) => a.ruleId === r.id).length }, { head: "Status", cell: (r) => <Tag tone={r.enabled ? "good" : "idle"}>{r.enabled ? "Active" : "Inactive"}</Tag> },
          { head: "Action", cell: (r) => <QuickButton action={{ type: "rule.setEnabled", ruleId: r.id, enabled: !r.enabled }}>Turn {r.enabled ? "off" : "on"}<span className="sr"> {r.name}</span></QuickButton> }]} /></Section>
        <Section title="Replay events">
          <p>A simulator control that sends a prepared set of events through the rules. The clock moves to the last event. Sending the same set again adds nothing, because each event is counted once.</p>
          {lab.batches.length === 0 ? <p className="muted">This exercise has no event sets to replay.</p> : <ul className="actions-list">{lab.batches.map((b) => <li key={b.id}><div><h3>{b.title}</h3><p>{b.description} {b.runs > 0 && `Sent ${b.runs} ${b.runs === 1 ? "time" : "times"}.`}</p></div><div className="row"><QuickButton small={false} action={{ type: "events.replay", batchId: b.id, mode: "same" }}>{b.runs ? "Replay same events" : "Replay events"}<span className="sr"> {b.title}</span></QuickButton>{b.runs > 0 && <QuickButton small={false} action={{ type: "events.replay", batchId: b.id, mode: "new" }}>Send as new events<span className="sr"> {b.title}</span></QuickButton>}</div></li>)}</ul>}
        </Section>
        <About sources={["G-RULE", "G-INV", "G-EVENTS"]}><p>Google combined reporting rules into activity rules, so there is one kind of rule to learn. Every rule needs an Event condition. Real thresholds count events across all users; counting per user or per address is a lab extension, as is the quiet period. Real rules on some data sources can also suspend a user or force a password change. Lab rules only alert. Available features depend on the edition, and the lab assumes Education Plus.</p></About>
      </Gate>
      {edit && <RuleEditor rule={edit === "new" ? undefined : edit} onClose={() => setEdit(undefined)} />}
    </Page>
  );
}

type Preview = { matchIds: string[]; triggers: { time: string; evidenceIds: string[] }[] };
function RuleEditor({ rule, onClose }: { rule?: DetectionRule; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const run = useLab((s) => s.run);
  const [r, setR] = useState<Draft>(() => { if (!rule) return BLANK; const { id: _i, activeSinceSeq: _a, createdBy: _c, ...d } = rule; return d; });
  const [error, setError] = useState<LabError>();
  const [preview, setPreview] = useState<Preview>();
  const fields = RULE_FIELDS[r.source];
  const change = (d: Partial<Draft>) => { setR({ ...r, ...d }); setPreview(undefined); };
  const cond = (i: number, c: RuleCondition) => change({ conditions: r.conditions.map((x, n) => (n === i ? c : x)) });
  const first = (key: string) => fields.find((f) => f.key === key)?.values?.[0] ?? "";
  const test = async () => { const x = await run({ type: "rule.preview", rule: { ...r, name: r.name.trim() || "Untitled rule" } }, { quiet: true }); setError(x.ok ? undefined : x.error); setPreview(x.ok ? (x.data as Preview) : undefined); };
  const save = async () => { const x = await run({ type: "rule.save", ...(rule ? { ruleId: rule.id } : {}), rule: r }); if (x.ok) onClose(); else setError(x.error); };
  return (
    <Dialog title={rule ? `Edit ${rule.name}` : "New activity rule"} onClose={onClose} variant="wide">
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid2"><TextField label="Name" name="name" value={r.name} required onChange={(e) => change({ name: e.target.value })} />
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
        <fieldset><legend>Threshold</legend><div className="grid2">
          <TextField label="Matching events" name="threshold" type="number" min={1} max={1000} value={r.threshold} onChange={(e) => change({ threshold: Number(e.target.value) })} /><TextField label="Within (minutes)" name="window" type="number" min={1} max={1440} value={r.windowMinutes} onChange={(e) => change({ windowMinutes: Number(e.target.value) })} />
          <SelectField label="Count events" value={r.groupBy} options={[["all", "Across everyone"], ["accountId", "Per user (lab extension)"], ["ip", "Per IP address (lab extension)"]]} onChange={(e) => change({ groupBy: e.target.value as DetectionRule["groupBy"] })} />
          <TextField label="Quiet period after an alert (minutes)" name="dedup" type="number" min={0} max={1440} value={r.dedupMinutes} onChange={(e) => change({ dedupMinutes: Number(e.target.value) })} /></div></fieldset>
        <fieldset><legend>Alert</legend><div className="grid2"><SelectField label="Severity" value={r.severity} options={[["high", "High"], ["medium", "Medium"], ["low", "Low"]]} onChange={(e) => change({ severity: e.target.value as DetectionRule["severity"] })} />
          <Field label="Notify" hint="Recorded in the activity log. No email is sent.">{(p) => <select {...p} value={r.notificationRecipients[0] ?? ""} onChange={(e) => change({ notificationRecipients: e.target.value ? [e.target.value] : [] })}><option value="">Nobody</option>{PERSONAS.filter((x) => !x.instructor).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field></div>
          <Check label="Create an alert in the alert center" checked={r.alertEnabled} onChange={() => change({ alertEnabled: !r.alertEnabled })} /><Check label="Rule is active" checked={r.enabled} onChange={() => change({ enabled: !r.enabled })} /></fieldset>
        <ErrorNote error={error} />
        <div aria-live="polite">{preview && <div className="note"><strong>{preview.matchIds.length} past events match. The rule would have alerted {preview.triggers.length} {preview.triggers.length === 1 ? "time" : "times"}.</strong>
          {preview.matchIds.slice(0, 5).map((id) => { const e = lab.events.find((x) => x.id === id)!; return <div key={id}>{eventName(e.action)} by <AccountLink id={e.accountId} />, <Time at={e.time} /> {e.details.docTitle && `(${String(e.details.docTitle)})`}</div>; })}</div>}</div>
        <div className="dialog-foot"><button type="button" className="btn" onClick={() => void test()}>Test on past events</button><button className="btn primary">Save rule</button></div>
      </form>
    </Dialog>
  );
}
