import { useState } from "react";
import { Link } from "react-router-dom";
import { useLab } from "../../app/store";
import type { EventRow, Role } from "../../domain/contracts";
import { isLive, PERMISSION_LABELS, type Permission } from "../../domain/permissions";
import { Blade, Cmd, Grid, Pivot } from "../../ui/console";
import { About, country, Dialog, Gate, SelectField, TextField, Time } from "../../ui/kit";
import { AccountLink, AuditTable, auditRows, EventDialog, nameOf } from "../../ui/records";
import { TENANT } from "../shared";

export function EntraHome() {
  const lab = useLab((s) => s.lab);
  const n = (f: (a: (typeof lab.accounts)[number]) => boolean) => lab.accounts.filter((a) => a.provider === "entra" && f(a)).length;
  return (
    <Blade title="Home" subtitle={TENANT}>
      <div className="cards">
        <section className="card"><h2>Users</h2><p className="big">{n(() => true)}</p><Link to="/entra/users">View users</Link></section><section className="card"><h2>Groups</h2><p className="big">{lab.groups.filter((g) => g.provider === "entra").length}</p><Link to="/entra/groups">View groups</Link></section>
        <section className="card"><h2>Conditional Access policies</h2><p className="big">{lab.caPolicies.length}</p><Link to="/entra/conditional-access">View policies</Link></section><section className="card"><h2>Privileged Identity Management</h2><p>Activate a role you are eligible for.</p><Link to="/entra/pim">My roles</Link></section>
      </div>
      <h2>Organization</h2><dl className="facts"><dt>Name</dt><dd>{TENANT}</dd><dt>Primary domain</dt><dd>staff.example.org</dd><dt>License</dt><dd>Microsoft Entra ID P2</dd><dt>Blocked accounts</dt><dd>{n((a) => !a.enabled)}</dd></dl>
      <About sources={["MS-ADMIN"]}><p>The left menu uses the section names in Microsoft's current written steps, such as Entra ID, Monitoring & health and ID Governance. The cards on this page are simplified. A real tenant shows more menu items, and Microsoft moves them from time to time.</p></About>
    </Blade>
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
  const rows = all.filter((e) => { const a = accounts.get(e.accountId ?? ""); return Date.parse(e.time) >= since && String(e.details.interactive) === f.kind && (!u || (!!a && `${a.login} ${a.displayName.toLowerCase()}`.includes(u))) && (e.ip ?? "").startsWith(f.ip.trim()) && (!f.country || e.country === f.country) && (!f.app || e.app === f.app) && (!f.result || e.outcome === f.result); }).reverse();
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Blade title="Sign-in logs" subtitle={TENANT} crumbs={[["Home", "/entra"]]} commands={<><Cmd icon="download" label="Download" /><Cmd icon="gear" label="Export Data Settings" /><Cmd icon="help" label="Troubleshoot" /><Cmd icon="refresh" label="Refresh" onClick={() => setF({ ...f, user: "", ip: "", country: "", app: "", result: "" })} /><Cmd icon="columns" label="Columns" /></>}>
      <Gate provider="entra" permission="signin:read">
        <div className="pills" role="search"><SelectField label="Date" value={f.days} onChange={set("days")} options={[["1", "Last 24 hours"], ["7", "Last 7 days"], ["14", "Last 14 days"]]} /><TextField label="User" name="user" type="search" value={f.user} onChange={set("user")} /><TextField label="IP address starts with" name="ip" value={f.ip} onChange={set("ip")} />
          <SelectField label="Status" value={f.result} onChange={set("result")} options={[["", "Any"], ["success", "Success"], ["failure", "Failure"]]} /><SelectField label="Application" value={f.app} onChange={set("app")} options={[["", "Any"], ...uniq(all.map((e) => e.app)).map((c) => [c, c] as const)]} /><SelectField label="Location" value={f.country} onChange={set("country")} options={[["", "Any"], ...uniq(all.map((e) => e.country)).map((c) => [c, country(c)] as const)]} /></div>
        <Pivot label="Sign-in type" value={f.kind} onChange={(kind) => setF({ ...f, kind })} tabs={[["true", "User sign-ins (interactive)"], ["false", "User sign-ins (non-interactive)"]]} />
        <p className="found" role="status">{rows.length} events</p>
        <Grid key={JSON.stringify(f)} label="Sign-in events" rows={rows} rowKey={(e) => e.id} empty="No sign-ins found" columns={[{ head: "Date", cell: (e) => <button type="button" className="link" onClick={() => setOpen(e)}><Time at={e.time} /></button> }, { head: "User", cell: (e) => accounts.get(e.accountId ?? "")?.displayName }, { head: "Application", cell: (e) => e.app }, { head: "Status", cell: (e) => (e.outcome === "success" ? "Success" : "Failure") }, { head: "Error code", cell: (e) => String(e.details.resultType) }, { head: "IP address", cell: (e) => e.ip }, { head: "Location", cell: (e) => country(e.country) }, { head: "Authentication requirement", cell: (e) => (e.details.authRequirement === "multiFactorAuthentication" ? "Multifactor authentication" : "Single-factor authentication") }]} />
        <About sources={["MS-SIGNIN", "MS-ERR"]}><p>The two user tabs and the field names follow Microsoft's documentation. The product also has tabs for service principals and managed identities, and a details pane with its own tabs. The lab shows every detail in one list and has no risk scoring.</p></About>
      </Gate>
      {open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}
    </Blade>
  );
}

export function Audit() {
  const lab = useLab((s) => s.lab);
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState("");
  const rows = auditRows(lab, "entra").filter((r) => (!outcome || r.outcome === outcome) && (!q || [r.action, r.actor, ...r.targets.map((t) => nameOf(lab, t))].join(" ").toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Blade title="Audit logs" subtitle={TENANT} crumbs={[["Home", "/entra"]]} commands={<><Cmd icon="download" label="Download" /><Cmd icon="gear" label="Export Data Settings" /><Cmd icon="refresh" label="Refresh" onClick={() => { setQ(""); setOutcome(""); }} /><Cmd icon="columns" label="Columns" /></>}>
      <Gate provider="entra" permission="audit:read"><div className="pills" role="search"><TextField label="Activity, target or initiated by" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="Status" value={outcome} onChange={(e) => setOutcome(e.target.value)} options={[["", "Any"], ["succeeded", "Success"], ["denied", "Denied"], ["invalid", "Not valid"]]} /></div>
        <AuditTable key={q + outcome} caption={`${rows.length} records`} rows={rows} /><About sources={["MS-AUDIT"]}><p>The real log does not record every refused click. The lab does, so you can see where a permission stopped you. Activity names are the lab's own.</p></About></Gate>
    </Blade>
  );
}

export function Roles() {
  const lab = useLab((s) => s.lab);
  const [open, setOpen] = useState<Role>();
  const [q, setQ] = useState("");
  const rows = lab.roles.filter((r) => r.provider === "entra" && r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const held = open ? lab.assignments.filter((a) => a.roleId === open.id && isLive(a, lab.now)) : [];
  return (
    <Blade title="Roles and administrators" section="All roles" subtitle={TENANT} crumbs={[["Home", "/entra"]]} side={[{ items: [{ label: "All roles", icon: "shield", to: "/entra/roles", current: true }, { label: "Protected actions", icon: "lock" }, { label: "Diagnose and solve problems", icon: "help" }] }, { title: "Activity", items: [{ label: "Access reviews", icon: "list" }, { label: "Audit logs", icon: "list", to: "/entra/audit" }] }]} commands={<><Cmd icon="plus" label="New custom role" /><Cmd icon="trash" label="Delete custom role" /><Cmd icon="download" label="Download assignments" /><Cmd icon="refresh" label="Refresh" onClick={() => setQ("")} /></>}>
      <Gate provider="entra" permission="roles:read"><p>Administrative roles are used for granting access for privileged actions in Microsoft Entra ID.</p><div className="pills" role="search"><TextField label="Search by name or description" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Grid label="Administrative roles" rows={rows} rowKey={(r) => r.id} columns={[{ head: "Role", cell: (r) => <button type="button" className="link" onClick={() => setOpen(r)}>{r.name}</button> }, { head: "Description", cell: (r) => r.description }, { head: "Privileged", cell: (r) => (r.privileged ? "PRIVILEGED" : "") }, { head: "Assignments", num: true, cell: (r) => lab.assignments.filter((a) => a.roleId === r.id && isLive(a, lab.now)).length }]} />
        <About sources={["MS-ROLE", "MS-RESET"]}><p>A real tenant lists more than a hundred roles. The lab has the ones its exercises use, with only the permissions they need.</p></About></Gate>
      {open && <Dialog title={open.name} variant="side" onClose={() => setOpen(undefined)}><div className="stack"><p>{open.description}</p><h3>Assignments</h3><Grid label="Role assignments" rows={held} rowKey={(a) => a.id} empty="No assignments" columns={[{ head: "Name", cell: (a) => (a.principalType === "group" ? <Link to={`/entra/groups/${a.principalId}`}>{nameOf(lab, a.principalId)}</Link> : <AccountLink id={a.principalId} />) }, { head: "State", cell: (a) => (a.kind === "active" ? "Active" : "Eligible") }, { head: "End time", cell: (a) => (a.endsAt ? <Time at={a.endsAt} /> : "Permanent") }]} /><p><Link to="/entra/pim?tab=roles">Manage in PIM</Link></p><h3>Allowed in the lab</h3><ul>{open.permissions.map((x) => <li key={x}>{PERMISSION_LABELS[x as Permission]}</li>)}</ul></div></Dialog>}
    </Blade>
  );
}
