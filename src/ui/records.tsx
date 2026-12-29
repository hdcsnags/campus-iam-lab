/** Views of events and audit records that several workspaces share. */
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLab } from "../app/store";
import { actionLabel } from "../domain/commands";
import type { AuditEvent, EventRow, LabState, Provider } from "../domain/contracts";
import { personaById } from "../domain/personas";
import { byTimeThenId } from "../domain/time";
import { country, DataTable, Dialog, QuickButton, Tag, Time } from "./kit";

export function AccountLink({ id }: { id?: string }) {
  const a = useLab((s) => s.lab.accounts.find((x) => x.id === id));
  return a ? <Link to={`/${a.provider}/users/${a.id}`}>{a.displayName}</Link> : <span className="muted">None</span>;
}

/** Turn any record id into something a person can read. */
export function nameOf(lab: LabState, id: string): string {
  const named = [...lab.accounts.map((a) => ({ id: a.id, n: a.login })), ...lab.groups.map((g) => ({ id: g.id, n: g.name })), ...lab.roles.map((r) => ({ id: r.id, n: r.name })), ...lab.orgUnits.map((o) => ({ id: o.id, n: o.name })),
    ...lab.caPolicies.map((p) => ({ id: p.id, n: p.name })), ...lab.rules.map((r) => ({ id: r.id, n: r.name })), ...lab.batches.map((b) => ({ id: b.id, n: b.title })), ...lab.grants.map((g) => ({ id: g.id, n: g.appName })), ...lab.mailboxes.map((m) => ({ id: m.id, n: m.address })), ...lab.mailRules.map((r) => ({ id: r.id, n: r.name })), ...lab.messages.map((m) => ({ id: m.id, n: `Message: ${m.subject}` }))].find((x) => x.id === id);
  const alert = lab.alerts.find((x) => x.id === id);
  return named?.n ?? (alert ? `Alert: ${alert.ruleName}` : personaById(id)?.name ?? id);
}

export function EvidenceButton({ id }: { id: string }) {
  const lab = useLab((s) => s.lab);
  if (!lab.scenario || lab.ticket.status === "closed") return null;
  return <QuickButton action={{ type: "ticket.toggleEvidence", evidenceId: id }} small={false} primary={!lab.ticket.evidenceIds.includes(id)}>{lab.ticket.evidenceIds.includes(id) ? "Remove from ticket" : "Add to ticket"}</QuickButton>;
}

const EVENT_NAMES: Record<string, string> = {
  login_success: "Successful login", login_failure: "Failed login", login_challenge: "Login challenge", authorize: "App authorized", revoke: "App access revoked", activity: "App activity",
  view: "Viewed", edit: "Edited", download: "Downloaded", change_document_visibility: "Visibility changed", CHANGE_PASSWORD: "Password changed by admin",
};
export const eventName = (a: string): string => EVENT_NAMES[a] ?? a;
export const outcomeTag = (o: string): ReactNode => <Tag tone={o === "success" ? "good" : o === "failure" ? "bad" : "warn"}>{o === "success" ? "Success" : o === "failure" ? "Failure" : "Challenge"}</Tag>;

const DETAIL_LABELS: Record<string, string> = {
  resultType: "ResultType", resultDescription: "Result description", interactive: "Interactive", authRequirement: "Authentication requirement", caStatus: "Conditional Access", docTitle: "Document", visibility: "Visibility",
  scopes: "Scopes", appId: "App ID", method: "API method", logonType: "Logon type", summary: "Summary",
};
const PROVENANCE = { baseline: "Generated background activity", scenario: "Written for an exercise", replay: "Replayed event set", simulated: "Created by an action in this lab" };

export function EventDialog({ event: e, onClose }: { event: EventRow; onClose: () => void }) {
  const device = useLab((s) => s.lab.devices.find((d) => d.id === e.deviceId));
  const facts: [string, ReactNode][] = [
    ["Time", <Time key="t" at={e.time} />], ["Account", <AccountLink key="a" id={e.accountId} />], ...(e.actorId ? [["Actor", <AccountLink key="x" id={e.actorId} />] as [string, ReactNode]] : []),
    ["Outcome", outcomeTag(e.outcome)], ["App", e.app], ["IP address", e.ip && <span className="mono">{e.ip}</span>], ["Country", country(e.country)], ["Browser", e.browser], ["Operating system", e.os],
    ["Device", device ? `${device.name} (${device.managed ? "managed" : "unmanaged"}, ${device.compliant ? "compliant" : "not compliant"})` : e.source === "signin" ? "Not registered with the district" : undefined],
    ...Object.entries(e.details).map(([k, v]): [string, ReactNode] => [DETAIL_LABELS[k] ?? k, typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)]),
    ["Event ID", <span key="i" className="mono">{e.id}</span>], ["Data origin", PROVENANCE[e.provenance]],
  ];
  return (
    <Dialog title={eventName(e.action)} onClose={onClose} variant="side">
      <div className="stack">
        <dl className="facts">{facts.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <EvidenceButton id={e.id} />
      </div>
    </Dialog>
  );
}

export type AuditRow = { id: string; time: string; actor: string; provider: AuditEvent["provider"]; action: string; targets: string[]; outcome: "succeeded" | "denied" | "invalid"; detail: string; correlation: string; changes: string[] };
export function auditRows(lab: LabState, provider?: Provider): AuditRow[] {
  const fixture = lab.events.filter((e) => e.source === "audit" && (!provider || e.provider === provider)).map((e): AuditRow => ({
    id: e.id, time: e.time, actor: nameOf(lab, e.actorId ?? ""), provider: e.provider, action: eventName(e.action), targets: e.accountId ? [e.accountId] : [], outcome: "succeeded", detail: "", correlation: e.id, changes: [],
  }));
  const own = lab.audit.filter((a) => !provider || a.provider === provider).map((a): AuditRow => ({
    id: a.id, time: a.time, actor: a.actorId === "system" ? "System" : personaById(a.actorId)?.name ?? a.actorId, provider: a.provider, action: actionLabel(a.action), targets: a.targetIds, outcome: a.outcome,
    detail: a.reason ?? a.reasonCode ?? "", correlation: a.commandId, changes: a.changedFields ?? [],
  }));
  return [...own.reverse(), ...fixture].sort((a, b) => -byTimeThenId(a, { ...b, id: a.id }));
}

const OUTCOME = { succeeded: ["good", "Succeeded"], denied: ["bad", "Denied"], invalid: ["warn", "Not valid"] } as const;
export const PROVIDER_NAME = { entra: "Entra", google: "Google", exchange: "Exchange", switch: "Switch", lab: "Simulator" };
export function AuditTable({ rows, showProvider, caption }: { rows: AuditRow[]; showProvider?: boolean; caption: string }) {
  const lab = useLab((s) => s.lab);
  const [open, setOpen] = useState<AuditRow>();
  return (
    <>
      <DataTable caption={caption} rows={rows} rowKey={(r) => r.id} empty="No changes recorded yet."
        columns={[
          { head: "Action", cell: (r) => <button className="link" onClick={() => setOpen(r)}>{r.action}</button> },
          { head: "Time", cell: (r) => <Time at={r.time} /> }, { head: "Actor", cell: (r) => r.actor },
          ...(showProvider ? [{ head: "Platform", cell: (r: AuditRow) => PROVIDER_NAME[r.provider] }] : []),
          { head: "Target", cell: (r) => (r.targets[0] ? nameOf(lab, r.targets[0]) : "") },
          { head: "Outcome", cell: (r) => <Tag tone={OUTCOME[r.outcome][0]}>{OUTCOME[r.outcome][1]}</Tag> },
        ]} />
      {open && (
        <Dialog title={open.action} onClose={() => setOpen(undefined)} variant="side">
          <div className="stack">
            <dl className="facts">
              <dt>Time</dt><dd><Time at={open.time} /></dd><dt>Actor</dt><dd>{open.actor}</dd><dt>Platform</dt><dd>{PROVIDER_NAME[open.provider]}</dd>
              <dt>Outcome</dt><dd>{OUTCOME[open.outcome][1]}</dd>{open.detail && <><dt>{open.outcome === "succeeded" ? "Reason given" : "Refusal code"}</dt><dd>{open.detail}</dd></>}
              <dt>Targets</dt><dd>{open.targets.map((t) => nameOf(lab, t)).join(", ") || "None"}</dd>
              {open.changes.length > 0 && <><dt>Changes</dt><dd>{open.changes.map((c) => <div key={c}>{c}</div>)}</dd></>}
              <dt>Correlation ID</dt><dd className="mono">{open.correlation}</dd>
            </dl>
            <EvidenceButton id={open.id} />
          </div>
        </Dialog>
      )}
    </>
  );
}
