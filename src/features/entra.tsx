import { useState } from "react";
import { Link } from "react-router-dom";
import { useLab } from "../app/store";
import type { EventRow, Role } from "../domain/contracts";
import { isLive, PERMISSION_LABELS, type Permission } from "../domain/permissions";
import { About, country, DataTable, Dialog, Gate, Page, SelectField, Tabs, Tag, TextField, Time, useTab } from "../ui/kit";
import { AccountLink, AuditTable, auditRows, EventDialog, nameOf, outcomeTag } from "../ui/records";
import { ouPath } from "./users";

export function Roles() {
  const lab = useLab((s) => s.lab);
  const tab = useTab("roles");
  const [open, setOpen] = useState<Role>();
  const live = lab.assignments.filter((a) => isLive(a, lab.now));
  return (
    <Page title="Roles" area="entra" intro="What each role allows in this lab, and who holds it.">
      <Gate provider="entra" permission="roles:read">
        <Tabs tabs={[["roles", "Role definitions"], ["assignments", "Assignments"]]} />
        {tab === "roles" ? (
          <DataTable caption={`${lab.roles.length} roles across both platforms`} rows={lab.roles} rowKey={(r) => r.id} columns={[
            { head: "Role", cell: (r) => <button className="link" onClick={() => setOpen(r)}>{r.name}</button> }, { head: "Platform", cell: (r) => (r.provider === "entra" ? "Entra" : "Google") }, { head: "Purpose", cell: (r) => r.description }]} />
        ) : (
          <DataTable caption={`${live.length} current assignments`} rows={live} rowKey={(a) => a.id} columns={[
            { head: "Holder", cell: (a) => (a.principalType === "group" ? <Link to={`/entra/groups/${a.principalId}`}>{nameOf(lab, a.principalId)}</Link> : <AccountLink id={a.principalId} />) }, { head: "Role", cell: (a) => nameOf(lab, a.roleId) },
            { head: "Platform", cell: (a) => (a.provider === "entra" ? "Entra" : "Google") }, { head: "State", cell: (a) => <Tag tone={a.kind === "active" ? "good" : "idle"}>{a.kind === "active" ? "Active" : "Eligible"}</Tag> },
            { head: "Scope", cell: (a) => (a.scopeId ? ouPath(lab, a.scopeId) : "Whole organization") }, { head: "Ends", cell: (a) => (a.endsAt ? <Time at={a.endsAt} /> : "No end date") }]} />
        )}
        <About sources={["MS-ROLE", "MS-RESET", "G-ROLES", "G-PRIV"]}><p>The lab includes a few roles and only the permissions its exercises use. Entra directory roles are separate from Azure subscription roles. Google roles marked custom combine real privileges into a role a district might create.</p></About>
      </Gate>
      {open && <Dialog title={open.name} onClose={() => setOpen(undefined)} variant="side"><div className="stack"><p>{open.description}</p><h3>Allowed in the lab</h3><ul>{open.permissions.map((p) => <li key={p}>{PERMISSION_LABELS[p as Permission]}</li>)}</ul>
        {open.permissions.includes("users:resetPassword") && <><h3>Can help these administrators</h3><p>{open.canManageHoldersOf.includes("*") ? "Any administrator." : open.canManageHoldersOf.length ? `Holders of ${open.canManageHoldersOf.map((r) => nameOf(lab, r)).join(", ")}.` : "None. Ordinary users only."}</p></>}</div></Dialog>}
    </Page>
  );
}

export function SignIns() {
  const lab = useLab((s) => s.lab);
  const [f, setF] = useState({ user: "", ip: "", country: "", app: "", result: "", kind: "true", days: "14" });
  const [open, setOpen] = useState<EventRow>();
  const all = lab.events.filter((e) => e.source === "signin");
  const accounts = new Map(lab.accounts.map((a) => [a.id, a]));
  const since = Date.parse(lab.now) - Number(f.days) * 86_400_000;
  const u = f.user.trim().toLowerCase();
  const rows = all.filter((e) => {
    const a = accounts.get(e.accountId ?? "");
    return Date.parse(e.time) >= since && (!u || !!a && (a.login.includes(u) || a.displayName.toLowerCase().includes(u))) && (!f.ip || (e.ip ?? "").startsWith(f.ip.trim())) && (!f.country || e.country === f.country) && (!f.app || e.app === f.app) &&
      (!f.result || e.outcome === f.result) && (!f.kind || String(e.details.interactive) === f.kind);
  }).reverse();
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Page title="Sign-in logs" area="entra" intro="Interactive sign-ins and token refreshes for the last 14 simulated days.">
      <Gate provider="entra" permission="signin:read">
        <div className="filters" role="search">
          <TextField label="User" name="user" type="search" value={f.user} onChange={set("user")} /><TextField label="IP address starts with" name="ip" value={f.ip} onChange={set("ip")} />
          <SelectField label="Country" value={f.country} onChange={set("country")} options={[["", "Any country"], ...uniq(all.map((e) => e.country)).map((c) => [c, country(c)] as const)]} />
          <SelectField label="App" value={f.app} onChange={set("app")} options={[["", "Any app"], ...uniq(all.map((e) => e.app)).map((c) => [c, c] as const)]} />
          <SelectField label="Result" value={f.result} onChange={set("result")} options={[["", "Any result"], ["success", "Success"], ["failure", "Failure"]]} />
          <SelectField label="Kind" value={f.kind} onChange={set("kind")} options={[["true", "Interactive"], ["false", "Non-interactive"], ["", "Both"]]} />
          <SelectField label="Period" value={f.days} onChange={set("days")} options={[["1", "Last day"], ["7", "Last 7 days"], ["14", "Last 14 days"]]} />
        </div>
        <DataTable key={JSON.stringify(f)} caption={`${rows.length} events`} rows={rows} rowKey={(e) => e.id} empty="No sign-in matches these filters." columns={[
          { head: "User", cell: (e) => <button className="link" onClick={() => setOpen(e)}>{accounts.get(e.accountId ?? "")?.displayName}<span className="sr">, open event</span></button> }, { head: "Time", cell: (e) => <Time at={e.time} /> },
          { head: "Result", cell: (e) => outcomeTag(e.outcome) }, { head: "Code", cell: (e) => <span className="mono">{String(e.details.resultType)}</span> }, { head: "App", cell: (e) => e.app }, { head: "IP address", cell: (e) => <span className="mono">{e.ip}</span> },
          { head: "Country", cell: (e) => country(e.country) }, { head: "Client", cell: (e) => [e.browser, e.os].filter(Boolean).join(", ") }]} />
        <About sources={["MS-SIGNIN", "MS-ERR"]}><p>Fields and result codes follow the published log schema. Locations are part of the fictional data and are not looked up from the address. The lab has no risk scoring, so you weigh the evidence yourself.</p></About>
      </Gate>
      {open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}
    </Page>
  );
}

export function Audit() {
  const lab = useLab((s) => s.lab);
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState("");
  const rows = auditRows(lab, "entra").filter((r) => (!outcome || r.outcome === outcome) && (!q || [r.action, r.actor, ...r.targets.map((t) => nameOf(lab, t))].join(" ").toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Page title="Audit logs" area="entra" intro="Who changed what in Entra, including requests that were refused.">
      <Gate provider="entra" permission="audit:read">
        <div className="filters" role="search"><TextField label="Action, actor or target" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)} options={[["", "Any outcome"], ["succeeded", "Succeeded"], ["denied", "Denied"], ["invalid", "Not valid"]]} /></div>
        <AuditTable key={q + outcome} caption={`${rows.length} records`} rows={rows} />
        <About sources={["MS-AUDIT"]}><p>The real log does not record every refused click. The lab does, so you can see where a permission stopped you.</p></About>
      </Gate>
    </Page>
  );
}
