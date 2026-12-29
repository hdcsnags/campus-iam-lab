import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { Alert, EventRow, RuleCondition, RuleSource } from "../../domain/contracts";
import { matchCondition, RULE_FIELDS } from "../../domain/detections/engine";
import { personaById } from "../../domain/personas";
import { Blade, Grid } from "../../ui/console";
import { About, ActionForm, country, Field, Gate, QuickButton, SelectField, str, Tag, TextField, Time } from "../../ui/kit";
import { AccountLink, EventDialog, eventName, EvidenceButton, outcomeTag } from "../../ui/records";
import { SOURCE_NAME } from "./rules";

const STATUS = { new: ["bad", "Not started"], investigating: ["warn", "In progress"], resolved: ["good", "Closed"] } as const;
const SEVERITY = { high: ["bad", "High"], medium: ["warn", "Medium"], low: ["idle", "Low"] } as const;
const FINDING = [["", "Choose a finding"], ["truePositive", "Confirmed threat"], ["benign", "Expected activity"], ["falsePositive", "False positive"]] as const;

export function Alerts() {
  const lab = useLab((s) => s.lab);
  const [f, setF] = useState({ status: "", severity: "", assignee: "", source: "" });
  const rows = lab.alerts.filter((a) => (!f.status || a.status === f.status) && (!f.severity || a.severity === f.severity) && (!f.source || a.source === f.source) && (!f.assignee || (f.assignee === "none" ? !a.assigneeId : !!a.assigneeId))).reverse();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Blade title="Alert center" crumbs={[["Security", "/google/security/alerts"]]}>
      <Gate provider="google" permission="alerts:read">
        <div className="pills" role="search"><SelectField label="Status" value={f.status} onChange={set("status")} options={[["", "Any status"], ["new", "Not started"], ["investigating", "In progress"], ["resolved", "Closed"]]} /><SelectField label="Severity" value={f.severity} onChange={set("severity")} options={[["", "Any severity"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]]} />
          <SelectField label="Assignee" value={f.assignee} onChange={set("assignee")} options={[["", "Anyone"], ["none", "Unassigned"], ["some", "Assigned"]]} /><SelectField label="Source" value={f.source} onChange={set("source")} options={[["", "Any source"], ...Object.entries(SOURCE_NAME)]} /></div>
        <p className="found" role="status">{rows.length} {rows.length === 1 ? "alert" : "alerts"}</p>
        <Grid label="Alerts" rows={rows} rowKey={(a) => a.id} empty="No alerts. Rules create them when matching events arrive." columns={[
          { head: "Alert", cell: (a) => <Link to={`/google/security/alerts/${a.id}`}>{a.ruleName}</Link> }, { head: "Time", cell: (a) => <Time at={a.time} /> }, { head: "Severity", cell: (a) => <Tag tone={SEVERITY[a.severity][0]}>{SEVERITY[a.severity][1]}</Tag> },
          { head: "Status", cell: (a) => <Tag tone={STATUS[a.status][0]}>{STATUS[a.status][1]}</Tag> }, { head: "Assignee", cell: (a) => personaById(a.assigneeId ?? "")?.name ?? "Unassigned" }, { head: "Events", num: true, cell: (a) => a.evidenceIds.length }]} />
        <About sources={["G-ALERT", "G-RULE"]}><p>Status, severity and assignee follow the product, and the layout is approximate. The finding is a lab field, close to the feedback you can give in the product. Google also creates its own alerts, which the lab does not simulate.</p></About>
      </Gate>
    </Blade>
  );
}

export function AlertPage() {
  const { id } = useParams();
  const lab = useLab((s) => s.lab);
  const a = lab.alerts.find((x) => x.id === id);
  const crumbs: [string, string][] = [["Security", "/google/security/alerts"], ["Alert center", "/google/security/alerts"]];
  if (!a) return <Blade title="Alert not found" crumbs={crumbs}><p>No alert has this ID in the current workspace.</p></Blade>;
  const events = lab.events.filter((e) => a.evidenceIds.includes(e.id));
  return (
    <Blade title={a.ruleName} section="Alert details" crumbs={crumbs} narrow><Gate provider="google" permission="alerts:read">
      <div className="stack">
        <dl className="facts"><dt>Status</dt><dd><Tag tone={STATUS[a.status][0]}>{STATUS[a.status][1]}</Tag></dd><dt>Severity</dt><dd>{SEVERITY[a.severity][1]}</dd><dt>Source</dt><dd>{SOURCE_NAME[a.source]}</dd><dt>Created</dt><dd><Time at={a.time} /></dd><dt>Assignee</dt><dd>{personaById(a.assigneeId ?? "")?.name ?? "Unassigned"}</dd></dl>
        <h3>Evidence</h3>
        {events.map((e) => <dl className="facts note" key={e.id}><dt>Event</dt><dd>{eventName(e.action)}</dd><dt>Actor</dt><dd><AccountLink id={e.accountId} /></dd><dt>Time</dt><dd><Time at={e.time} /></dd>{e.details.docTitle && <><dt>Document</dt><dd>{String(e.details.docTitle)}</dd></>}{e.details.visibility && <><dt>Visibility</dt><dd>{String(e.details.visibility)}</dd></>}{e.app && <><dt>App</dt><dd>{e.app}</dd></>}<dt>IP address</dt><dd className="mono">{e.ip}</dd></dl>)}
        <div className="row"><EvidenceButton id={a.id} />{!a.assigneeId && <QuickButton small={false} action={{ type: "alert.update", alertId: a.id, assignToMe: true, status: "investigating" }}>Assign to me</QuickButton>}</div>
        <h3>Triage</h3>
        <ActionForm key={`${a.status}${a.assigneeId}`} submit="Save" build={(d) => ({ type: "alert.update", alertId: a.id, status: str(d, "status") as Alert["status"], ...(str(d, "disposition") ? { disposition: str(d, "disposition") as "benign" } : {}), notes: str(d, "notes") })}>
          <div className="grid2"><SelectField label="Status" name="status" defaultValue={a.status} options={[["new", "Not started"], ["investigating", "In progress"], ["resolved", "Closed"]]} /><SelectField label="Finding" name="disposition" defaultValue={a.disposition ?? ""} options={FINDING} /></div>
          <Field label="Notes" hint="Say what the evidence shows.">{(p) => <textarea {...p} name="notes" defaultValue={a.notes} maxLength={4000} />}</Field>
        </ActionForm>
      </div>
    </Gate></Blade>
  );
}

export function Investigate() {
  const lab = useLab((s) => s.lab);
  const [source, setSource] = useState<RuleSource>("login");
  const fromReporting = useSearchParams()[0].get("from") === "reporting";
  const [combine, setCombine] = useState<"all" | "any">("all");
  const [days, setDays] = useState("14");
  const [conds, setConds] = useState<RuleCondition[]>([{ field: "actor", op: "contains", value: "" }]);
  const [open, setOpen] = useState<EventRow>();
  const fields = RULE_FIELDS[source];
  const active = conds.filter((c) => String(c.value).trim());
  const since = Date.parse(lab.now) - Number(days) * 86_400_000;
  const rows = lab.features.investigationTool ? lab.events.filter((e) => e.provider === "google" && e.source === source && Date.parse(e.time) >= since && (!active.length || active[combine === "all" ? "every" : "some"]((c) => matchCondition(lab, e, c)))).reverse() : [];
  const cond = (i: number, c: RuleCondition) => setConds(conds.map((x, n) => (n === i ? c : x)));
  return (
    <Blade title={fromReporting ? "Audit and investigation" : "Investigation tool"} crumbs={fromReporting ? [["Reporting", "/google/investigate?from=reporting"]] : [["Security", "/google/security/alerts"], ["Security center", "/google/investigate"]]}>
      <Gate provider="google" permission="logs:read">
        {!lab.features.investigationTool ? <p className="note warn">The investigation tool is not part of this lab profile. It needs a supported Workspace edition.</p> : <>
          <div className="card form">
            <div className="pills"><SelectField label="Data source" value={source} options={[["login", SOURCE_NAME.login], ["drive", SOURCE_NAME.drive], ["oauth", SOURCE_NAME.oauth], ["audit", SOURCE_NAME.audit]]} onChange={(e) => { setSource(e.target.value as RuleSource); setConds(conds.filter((c) => c.field === "actor" || c.field === "ip")); }} />
              <SelectField label="Match" value={combine} options={[["all", "All conditions"], ["any", "Any condition"]]} onChange={(e) => setCombine(e.target.value as "all" | "any")} /><SelectField label="Period" value={days} options={[["1", "Last day"], ["7", "Last 7 days"], ["14", "Last 14 days"]]} onChange={(e) => setDays(e.target.value)} /></div>
            {conds.map((c, i) => <div className="condition" key={i}><SelectField label={`Field ${i + 1}`} value={c.field} options={fields.map((f) => [f.key, f.label])} onChange={(e) => cond(i, { ...c, field: e.target.value, value: "" })} /><SelectField label={`Operator ${i + 1}`} value={c.op} options={[["contains", "contains"], ["eq", "is"]]} onChange={(e) => cond(i, { ...c, op: e.target.value as "eq" | "contains" })} />
              <TextField label={`Value ${i + 1}`} name={`value${i}`} value={String(c.value)} hint={fields.find((f) => f.key === c.field)?.values?.join(", ")} onChange={(e) => cond(i, { ...c, value: e.target.value })} /><button type="button" className="btn small" onClick={() => setConds(conds.filter((_, n) => n !== i))}>Remove<span className="sr"> condition {i + 1}</span></button></div>)}
            <div className="row"><button className="btn small" disabled={conds.length >= 6} onClick={() => setConds([...conds, { field: conds.some((c) => c.field === "actor") ? "ip" : "actor", op: "contains", value: "" }])}>Add Condition</button></div>
          </div>
          <p className="found" role="status">{rows.length} events</p>
          <Grid key={JSON.stringify([source, conds, days, combine])} label="Search results" rows={rows} rowKey={(e) => e.id} empty="No event matches. Remove a condition or choose a longer period." columns={[
            { head: "Event", cell: (e) => <button className="link" onClick={() => setOpen(e)}>{eventName(e.action)}</button> }, { head: "Time", cell: (e) => <Time at={e.time} /> }, { head: "Account", cell: (e) => <AccountLink id={e.accountId} /> },
            { head: source === "drive" ? "Document" : source === "oauth" ? "App" : "Outcome", cell: (e) => (source === "drive" ? String(e.details.docTitle ?? "") : source === "oauth" ? e.app : outcomeTag(e.outcome)) },
            { head: "IP address", cell: (e) => <span className="mono">{e.ip}</span> }, { head: "Country", cell: (e) => country(e.country) }]} />
        </>}
        <About sources={["G-INV", "G-EVENTS", "G-PRIV"]}><p>The wording follows Google's written help, and results update as you type instead of after Search. Event names come from the Reports API. Your own directory changes appear under All activity. The real tool can also act on search results in bulk, which the lab leaves out on purpose.</p></About>
      </Gate>
      {open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}
    </Blade>
  );
}
