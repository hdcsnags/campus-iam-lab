import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { Account, EventRow } from "../../domain/contracts";
import { DOMAINS } from "../../domain/directory";
import { can, effectiveRoles, isLive, memberIds } from "../../domain/permissions";
import { Blade, Cmd, Grid, Icon, LabBox, MenuButton, Person, Picker, Pivot, useAct, useOff, type SideGroup } from "../../ui/console";
import { About, Check, Dialog, ErrorNote, Gate, QuickButton, SelectField, Tag, TextField, Time, usePersona, useTab } from "../../ui/kit";
import { AuditTable, auditRows, EventDialog, outcomeTag } from "../../ui/records";
import { Sessions } from "../sessions";
import { DEPARTMENTS, FAKE_PASSWORD, ouPath, schoolName, TENANT } from "../shared";

const usersSide = (current: string): SideGroup[] => [
  { items: [{ label: "All users", icon: "users", to: "/entra/users", current: current === "all" }, { label: "Audit logs", icon: "list", to: "/entra/audit" }, { label: "Sign-in logs", icon: "clock", to: "/entra/sign-ins" }, { label: "Diagnose and solve problems", icon: "help" }] },
  { title: "Manage", items: [{ label: "Deleted users", icon: "trash" }, { label: "Password reset", icon: "key" }, { label: "User settings", icon: "gear" }, { label: "Bulk operation results", icon: "box" }] },
  { title: "Troubleshooting + Support", items: [{ label: "New support request", icon: "help" }] },
];

export function EntraUsers() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [q, setQ] = useState("");
  const [f, setF] = useState({ open: false, company: "", department: "", enabled: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const w = q.trim().toLowerCase();
  const rows = lab.accounts.filter((a) => a.provider === "entra" && (!w || a.displayName.toLowerCase().includes(w) || a.login.includes(w)) && (!f.company || a.schoolId === f.company) && (!f.department || a.department === f.department) && (!f.enabled || String(a.enabled) === f.enabled));
  return (
    <Blade title="Users" subtitle={TENANT} crumbs={[["Home", "/entra"]]} side={usersSide("all")} commands={<>
      <MenuButton icon="plus" label="New user" items={[["Create new user", () => void go("/entra/users/new")], ["Invite external user", undefined]]} />
      <Cmd icon="edit" label="Edit" /><Cmd icon="trash" label="Delete" /><Cmd icon="download" label="Download users" /><Cmd icon="box" label="Bulk operations" /><Cmd icon="refresh" label="Refresh" onClick={() => { setQ(""); setPicked([]); }} /><Cmd icon="columns" label="Manage view" /></>}>
      <Gate provider="entra" permission="directory:read">
        <div className="pills" role="search"><TextField label="Search" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          {!f.open ? <button type="button" className="cmd" onClick={() => setF({ ...f, open: true })}><Icon name="filter" />Add filter</button> : <>
            <SelectField label="Company name" value={f.company} options={[["", "Any"], ...lab.schools.map((s) => [s.id, s.name] as const)]} onChange={(e) => setF({ ...f, company: e.target.value })} />
            <SelectField label="Department" value={f.department} options={[["", "Any"], ...DEPARTMENTS]} onChange={(e) => setF({ ...f, department: e.target.value })} />
            <SelectField label="Account enabled" value={f.enabled} options={[["", "Any"], ["true", "Yes"], ["false", "No"]]} onChange={(e) => setF({ ...f, enabled: e.target.value })} /></>}
        </div>
        <p className="found" role="status">{rows.length} {rows.length === 1 ? "user" : "users"} found</p>
        <Grid key={q + JSON.stringify(f)} label="Users" rows={rows} rowKey={(a) => a.id} nameOfRow={(a) => a.displayName} selected={picked} onSelect={setPicked} empty="No users found" columns={[
          { head: "Display name", cell: (a) => <Person name={a.displayName} to={`/entra/users/${a.id}`} /> }, { head: "User principal name", cell: (a) => a.login }, { head: "User type", cell: () => "Member" }, { head: "On-premises sync", cell: () => "No" },
          { head: "Identities", cell: () => "example.org" }, { head: "Company name", cell: (a) => schoolName(lab, a.schoolId) }]} />
        <About sources={["MS-NEWUSER", "MS-ROLE"]}><p>The menu, commands and columns follow Microsoft's published screenshots. In this district the Company name holds the school. Deleting, inviting and bulk operations are not modelled.</p></About>
      </Gate>
    </Blade>
  );
}

const BLANK = { upn: "", domain: DOMAINS.staff as string, displayName: "", enabled: true, jobTitle: "", schoolId: "", department: "", groups: [] as string[] };
const STEPS = ["Basics", "Properties", "Assignments", "Review + create"];
export function NewUser() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const off = useOff();
  const [step, setStep] = useState(0);
  const [u, setU] = useState(BLANK);
  const [pane, setPane] = useState(false);
  const { act, error, busy } = useAct();
  const set = (c: Partial<typeof BLANK>) => setU({ ...u, ...c });
  const groups = lab.groups.filter((g) => g.provider === "entra" && g.membershipType === "assigned" && g.kind !== "distribution");
  const missing = [!u.upn && "User principal name", !u.displayName && "Display name", !u.schoolId && "Company name", !u.department && "Department"].filter(Boolean);
  const create = async () => {
    const r = await act({ type: "account.create", provider: "entra", displayName: u.displayName, login: `${u.upn}@${u.domain}`, kind: u.domain === DOMAINS.staff ? "staff" : "student", schoolId: u.schoolId, department: u.department, jobTitle: u.jobTitle });
    if (!r) return;
    const accountId = String(r.data);
    if (!u.enabled) await act({ type: "account.setEnabled", accountId, enabled: false });
    for (const groupId of u.groups) await act({ type: "group.addMember", groupId, accountId, as: "member" });
    void go(`/entra/users/${accountId}`);
  };
  const facts: [string, string][] = [["User principal name", u.upn && `${u.upn}@${u.domain}`], ["Display name", u.displayName], ["Mail nickname", u.upn], ["Password", "Auto-generated"], ["Account enabled", u.enabled ? "Yes" : "No"], ["User type", "Member"], ["Job title", u.jobTitle], ["Company name", u.schoolId && schoolName(lab, u.schoolId)], ["Department", u.department], ["Groups", u.groups.map((g) => lab.groups.find((x) => x.id === g)?.name).join(", ")], ["Roles", ""]];
  return (
    <Blade title="Create new user" subtitle="Create a new internal user in your organization" crumbs={[["Home", "/entra"], ["Users", "/entra/users"]]} narrow>
      <Pivot label="Steps" tabs={STEPS.map((s, i) => [String(i), s])} value={String(step)} onChange={(v) => setStep(Number(v))} />
      <form className="form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (step < 3) setStep(step + 1); else void create(); }}>
        {step === 0 && <><p>Create a new user in your organization. This user will have a user name like alice@contoso.com.</p><h2>Identity</h2>
          <div className="grid2"><TextField label="User principal name *" name="upn" value={u.upn} onChange={(e) => set({ upn: e.target.value.trim().toLowerCase() })} /><SelectField label="Domain" value={u.domain} options={Object.values(DOMAINS).map((d) => [d, `@ ${d}`])} onChange={(e) => set({ domain: e.target.value })} /></div>
          <TextField label="Mail nickname *" name="nick" value={u.upn} disabled hint="Derived from user principal name" readOnly />
          <TextField label="Display name *" name="displayName" value={u.displayName} onChange={(e) => set({ displayName: e.target.value })} />
          <TextField label="Password *" name="pw" value="••••••••••••" disabled readOnly hint="Auto-generated password. The lab never creates a usable one." />
          <Check label="Account enabled" checked={u.enabled} onChange={() => set({ enabled: !u.enabled })} /></>}
        {step === 1 && <><h2>Identity</h2><p>User type: Member</p><h2>Job information</h2>
          <TextField label="Job title" name="jobTitle" value={u.jobTitle} onChange={(e) => set({ jobTitle: e.target.value })} />
          <SelectField label="Company name" value={u.schoolId} options={[["", "Select"], ...lab.schools.map((s) => [s.id, s.name] as const)]} hint="This district stores the school here. The lab requires it." onChange={(e) => set({ schoolId: e.target.value })} />
          <SelectField label="Department" value={u.department} options={[["", "Select"], ...DEPARTMENTS]} hint="A free text box in the real product. The lab requires it." onChange={(e) => set({ department: e.target.value })} /></>}
        {step === 2 && <><p>Make up to 20 group or role assignments. You can only add a user to up to 1 administrative unit.</p>
          <div className="cmds"><Cmd icon="plus" label="Add administrative unit" /><Cmd icon="plus" label="Add group" onClick={() => setPane(true)} /><Cmd icon="plus" label="Add role" onClick={() => off("Assigning a role while creating a user")} /></div>
          <Grid label="Assignments" rows={u.groups} rowKey={(g) => g} empty="No assignments to display." columns={[{ head: "Name", cell: (g) => lab.groups.find((x) => x.id === g)?.name }, { head: "Type", cell: () => "Group" }, { head: "Action", cell: (g) => <button type="button" className="link" onClick={() => set({ groups: u.groups.filter((x) => x !== g) })}>Remove</button> }]} /></>}
        {step === 3 && <dl className="facts">{facts.map(([k, v]) => <div className="contents" key={k}><dt>{k}</dt><dd>{v || "None"}</dd></div>)}</dl>}
        {step === 3 && missing.length > 0 && <p className="note bad" role="alert">Fill in: {missing.join(", ")}.</p>}
        <ErrorNote error={error} />
        <div className="foot">
          {step === 3 ? <button className="btn primary" disabled={busy || missing.length > 0}>Create</button> : <button type="button" className="btn primary" onClick={() => setStep(3)}>Review + create</button>}
          <button type="button" className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>{"< Previous"}</button>
          {step < 3 && <button className="btn">Next: {STEPS[step + 1]} {">"}</button>}
        </div>
      </form>
      {pane && <PickPane title="Select group" options={groups.map((g) => ({ id: g.id, name: g.name, sub: g.kind === "m365" ? "Microsoft 365" : "Security" }))} initial={u.groups} onClose={() => setPane(false)} onSelect={(ids) => { set({ groups: ids }); setPane(false); }} />}
      <About sources={["MS-NEWUSER"]}><p>The four tabs, field names and buttons follow Microsoft's written steps. The lab fills in the mail nickname and password for you.</p></About>
    </Blade>
  );
}

export function PickPane({ title, options, initial = [], onClose, onSelect, submit = "Select", limit, error }: { title: string; options: { id: string; name: string; sub?: string }[]; initial?: string[]; onClose: () => void; onSelect: (ids: string[]) => void; submit?: string; limit?: number; error?: React.ReactNode }) {
  const [ids, setIds] = useState(initial);
  return <Dialog title={title} variant="side" onClose={onClose}><div className="stack"><Picker options={options} value={ids} onChange={setIds} limit={limit} />{error}<div className="dialog-foot"><button type="button" className="btn primary" onClick={() => onSelect(ids)}>{submit}</button></div></div></Dialog>;
}

const SECTIONS: [string, string, string][] = [["overview", "Overview", ""], ["audit", "Audit logs", ""], ["sign-ins", "Sign-in logs", ""], ["roles", "Assigned roles", "Manage"], ["groups", "Groups", "Manage"], ["licenses", "Licenses", "Manage"], ["devices", "Devices", "Manage"], ["authentication", "Authentication methods", "Manage"]];
export function EntraUser() {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const tab = useTab("overview");
  const [params, setParams] = useSearchParams();
  const [pane, setPane] = useState<"reset" | "revoke">();
  const a = lab.accounts.find((x) => x.id === id && x.provider === "entra");
  const crumbs: [string, string][] = [["Home", "/entra"], ["Users", "/entra/users"]];
  if (!a) return <Blade title="User not found" crumbs={crumbs}><p>No Entra account has this ID in the current workspace.</p></Blade>;
  const icon = { overview: "user", audit: "list", "sign-ins": "clock", roles: "shield", groups: "users", licenses: "copy", devices: "box", authentication: "key" } as const;
  const items = (g: string) => SECTIONS.filter((s) => s[2] === g).map(([k, label]) => ({ label, icon: icon[k as keyof typeof icon], to: `/entra/users/${a.id}?tab=${k}`, current: k === tab }));
  const side: SideGroup[] = [{ items: items("") }, { title: "Manage", items: [...items("Manage"), { label: "Custom security attributes" }, { label: "Applications", icon: "columns" }] }, { title: "Troubleshooting + Support", items: [{ label: "New support request", icon: "help" }] }];
  const edit = params.get("edit") === "1";
  const resetCmds = <><Cmd icon="key" label="Reset password" onClick={() => setPane("reset")} /></>;
  const live = lab.groups.filter((g) => g.provider === "entra" && memberIds(lab, g).includes(a.id));
  const section = SECTIONS.find((s) => s[0] === tab)?.[1];
  return (
    <Blade title={a.displayName} section={tab === "overview" ? undefined : section} subtitle="User" crumbs={crumbs} side={edit ? undefined : side}
      commands={edit ? undefined : tab === "overview" ? <><Cmd icon="edit" label="Edit properties" onClick={() => setParams({ edit: "1" })} /><Cmd icon="trash" label="Delete" /><Cmd icon="refresh" label="Refresh" onClick={() => setParams({})} />{resetCmds}<Cmd icon="block" label="Revoke sessions" onClick={() => setPane("revoke")} /></>
        : tab === "authentication" ? <><Cmd icon="plus" label="Add authentication method" />{resetCmds}<Cmd icon="refresh" label="Require re-register multifactor authentication" /><Cmd icon="block" label="Revoke sessions" onClick={() => setPane("revoke")} /></> : undefined}>
      <Gate provider="entra" permission="directory:read">
        {edit ? <Properties a={a} done={() => setParams({})} /> : <>
          {tab === "overview" && <Overview a={a} edit={() => setParams({ edit: "1" })} groups={live.length} />}
          {tab === "roles" && <Assigned a={a} />}
          {tab === "groups" && <Grid label="Groups" rows={live} rowKey={(g) => g.id} empty="No groups" columns={[{ head: "Name", cell: (g) => <Link to={`/entra/groups/${g.id}`}>{g.name}</Link> }, { head: "Group type", cell: (g) => (g.kind === "m365" ? "Microsoft 365" : g.kind === "distribution" ? "Distribution" : "Security") }, { head: "Membership type", cell: (g) => (g.membershipType === "dynamic" ? "Dynamic" : g.memberAccountIds.includes(a.id) ? "Assigned" : "Assigned, through PIM") }]} />}
          {tab === "licenses" && <Grid label="Licenses" rows={a.licenses} rowKey={(l) => l} empty="No license assignments found." columns={[{ head: "Products", cell: (l) => l }, { head: "State", cell: () => "Active" }]} />}
          {tab === "devices" && <Grid label="Devices" rows={lab.devices.filter((d) => d.ownerAccountId === a.id)} rowKey={(d) => d.id} empty="No devices" columns={[{ head: "Name", cell: (d) => d.name }, { head: "OS", cell: (d) => d.os }, { head: "Compliant", cell: (d) => (d.compliant ? "Yes" : "No") }]} />}
          {tab === "authentication" && <Grid label="Usable authentication methods" rows={a.authMethods.filter((m) => m !== "password")} rowKey={(m) => m} empty="No usable methods." columns={[{ head: "Authentication method", cell: (m) => ({ password: "", totp: "Software OATH token", securityKey: "Passkey (FIDO2 security key)", passkey: "Passkey", push: "Microsoft Authenticator" })[m] }, { head: "Detail", cell: () => "Registered" }]} />}
          {tab === "sign-ins" && <UserSignIns a={a} />}
          {tab === "audit" && <Gate provider="entra" permission="audit:read"><AuditTable caption="Changes to this account" rows={auditRows(lab, "entra").filter((r) => r.targets.includes(a.id))} /></Gate>}
        </>}
        <About sources={["MS-USERS-RESET", "MS-USERAUTH", "MS-REVOKE", "MS-TOKEN"]}><p>Edit properties, Reset password, Revoke sessions and the Account status link follow Microsoft's current written steps. The order of the left menu comes from older screenshots and may differ in your tenant. Resetting a password ends sessions that began with a password. Revoke sessions ends the rest.</p></About>
      </Gate>
      {pane === "reset" && <ResetPane a={a} onClose={() => setPane(undefined)} />}
      {pane === "revoke" && <RevokePane a={a} onClose={() => setPane(undefined)} />}
    </Blade>
  );
}

function ResetPane({ a, onClose }: { a: Account; onClose: () => void }) {
  const { act, error, busy } = useAct();
  const notify = useLab((s) => s.notify);
  const [done, setDone] = useState(false);
  return (
    <Dialog title="Reset password" variant="side" onClose={onClose}>
      <div className="stack"><p><strong>{a.displayName}</strong><br />{a.login}</p>
        {done ? <><div className="note good" role="status"><strong>Password has been reset</strong>Provide this temporary password to the user so they can sign in.</div>
          <div className="field"><label htmlFor="tmp">Temporary password</label><input id="tmp" readOnly value={FAKE_PASSWORD} /></div><div className="row"><button type="button" className="btn" onClick={() => notify("ok", "Copied (simulated). In a real tenant, give the password to the user by a safe route, never by email to the same account.")}><Icon name="copy" />Copy</button></div>
          <p className="muted">The user must change it at the next sign-in. A real temporary password never expires until it is used.</p></>
          : <><p>If you reset this password, the user will be assigned a temporary password that must be changed on the next sign in.</p><ErrorNote error={error} />
            <div className="dialog-foot"><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "account.resetPassword", accountId: a.id, mustChange: true }).then((r) => { if (r) setDone(true); })}>Reset password</button></div></>}
      </div>
    </Dialog>
  );
}
function RevokePane({ a, onClose }: { a: Account; onClose: () => void }) {
  const { act, error, busy } = useAct();
  return <Dialog title="Revoke sessions" onClose={onClose}><div className="stack"><p>Do you want to revoke all sessions for {a.displayName}?</p><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>No</button><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "account.revokeSessions", accountId: a.id }).then((r) => { if (r) onClose(); })}>Yes</button></div></div></Dialog>;
}

function Overview({ a, edit, groups }: { a: Account; edit: () => void; groups: number }) {
  const lab = useLab((s) => s.lab);
  const last = lab.events.findLast((e) => e.accountId === a.id && e.source === "signin" && e.details.interactive === true);
  const readable = can(lab, usePersona(), "entra", "signin:read").allowed;
  const roles = effectiveRoles(lab, a.id).length;
  const other = lab.accounts.find((x) => x.personId === a.personId && x.provider === "google");
  return (
    <>
      <h2>Basic info</h2>
      <dl className="facts"><dt>User principal name</dt><dd>{a.login}</dd><dt>Object ID</dt><dd className="mono">{a.id}</dd><dt>Created date time</dt><dd><Time at={a.createdAt} /></dd><dt>User type</dt><dd>Member</dd><dt>Job title</dt><dd>{a.jobTitle || "None"}</dd><dt>Company name</dt><dd>{schoolName(lab, a.schoolId)}</dd><dt>Department</dt><dd>{a.department}</dd><dt>Group memberships</dt><dd><Link to="?tab=groups">{groups}</Link></dd><dt>Assigned roles</dt><dd><Link to="?tab=roles">{roles}</Link></dd></dl>
      <h2>My Feed</h2>
      <div className="cards">
        <section className="card"><h2>Account status</h2><p><Tag tone={a.enabled ? "good" : "bad"}>{a.enabled ? "Enabled" : "Disabled"}</Tag></p><button type="button" className="link" onClick={edit}>Edit</button></section>
        <section className="card"><h2>Sign-ins</h2><p>Last interactive sign-in:<br />{!readable ? "You do not have access" : last ? <Time at={last.time} /> : "None in the last 14 days"}</p><Link to="?tab=sign-ins">See all sign-ins</Link></section>
        <section className="card"><h2>Authentication</h2><p>{a.mustChangePassword ? "Must change password at next sign-in" : "No password change required"}</p><Link to="?tab=authentication">Authentication methods</Link></section>
      </div>
      <LabBox title="Check your work"><p>See which sessions are left, then test whether an old one still works.</p><div className="row"><QuickButton small={false} action={{ type: "account.testSignIn", accountId: a.id }}>Test sign-in</QuickButton>{other && <Link className="btn" to={`/google/users/${other.id}`}>Open Google account</Link>}</div><Sessions a={a} /></LabBox>
    </>
  );
}

function Properties({ a, done }: { a: Account; done: () => void }) {
  const lab = useLab((s) => s.lab);
  const { act, error, busy } = useAct();
  const [v, setV] = useState({ displayName: a.displayName, jobTitle: a.jobTitle, schoolId: a.schoolId, department: a.department, enabled: a.enabled });
  const { enabled, ...changes } = v;
  const dirty = (Object.keys(changes) as (keyof typeof changes)[]).some((k) => changes[k] !== a[k]);
  const save = async () => {
    if (dirty && !(await act({ type: "account.update", accountId: a.id, changes }))) return;
    if (enabled !== a.enabled && !(await act({ type: "account.setEnabled", accountId: a.id, enabled }))) return;
    done();
  };
  return (
    <form className="form blade-body narrow" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2>Properties</h2><h3>Identity</h3><TextField label="Display name" name="displayName" value={v.displayName} required onChange={(e) => setV({ ...v, displayName: e.target.value })} /><TextField label="User principal name" name="upn" value={a.login} disabled readOnly />
      <h3>Job information</h3><TextField label="Job title" name="jobTitle" value={v.jobTitle} onChange={(e) => setV({ ...v, jobTitle: e.target.value })} />
      <SelectField label="Company name" value={v.schoolId} hint="This district stores the school here." options={lab.schools.map((s) => [s.id, s.name])} onChange={(e) => setV({ ...v, schoolId: e.target.value })} /><SelectField label="Department" value={v.department} options={DEPARTMENTS} onChange={(e) => setV({ ...v, department: e.target.value })} />
      <h3>Settings</h3><Check label="Account enabled" checked={v.enabled} onChange={() => setV({ ...v, enabled: !v.enabled })} />
      <ErrorNote error={error} /><div className="foot"><button className="btn primary" disabled={busy || (!dirty && enabled === a.enabled)}>Save</button><button type="button" className="btn" onClick={done}>Cancel</button></div>
    </form>
  );
}

function Assigned({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const [t, setT] = useState("active");
  const active = effectiveRoles(lab, a.id).map((r) => ({ id: r.assignment.id, name: r.role.name, how: r.via === "group" ? `Group: ${r.group!.name}` : r.assignment.activationOf ? "Activated" : "Assigned", scope: r.assignment.scopeId ? ouPath(lab, r.assignment.scopeId) : "Directory", end: r.endsAt }));
  const eligible = lab.assignments.filter((x) => x.kind === "eligible" && x.principalId === a.id && isLive(x, lab.now)).map((x) => ({ id: x.id, name: lab.roles.find((r) => r.id === x.roleId)?.name ?? "", how: "Eligible", scope: "Directory", end: x.endsAt }));
  return <><Pivot label="Assignments" value={t} onChange={setT} tabs={[["eligible", "Eligible assignments"], ["active", "Active assignments"]]} /><Grid label="Assigned roles" rows={t === "active" ? active : eligible} rowKey={(r) => r.id} empty="No directory roles assigned." columns={[{ head: "Role", cell: (r) => r.name }, { head: "Scope", cell: (r) => r.scope }, { head: "State", cell: (r) => r.how }, { head: "End time", cell: (r) => (r.end ? <Time at={r.end} /> : "Permanent") }]} /></>;
}

function UserSignIns({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const [open, setOpen] = useState<EventRow>();
  const rows = lab.events.filter((e) => e.accountId === a.id && e.source === "signin").reverse();
  return (
    <Gate provider="entra" permission="signin:read">
      <Grid label="Sign-in events" rows={rows} rowKey={(e) => e.id} empty="No sign-ins found" columns={[{ head: "Date", cell: (e) => <button type="button" className="link" onClick={() => setOpen(e)}><Time at={e.time} /></button> }, { head: "Application", cell: (e) => e.app }, { head: "Status", cell: (e) => outcomeTag(e.outcome) }, { head: "IP address", cell: (e) => <span className="mono">{e.ip}</span> }, { head: "Sign-in type", cell: (e) => (e.details.interactive ? "Interactive" : "Non-interactive") }]} />
      {open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}
    </Gate>
  );
}
