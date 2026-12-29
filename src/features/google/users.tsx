import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { Account, OAuthGrant, EventRow } from "../../domain/contracts";
import { DOMAINS } from "../../domain/directory";
import { effectiveRoles, memberIds } from "../../domain/permissions";
import { Avatar, Blade, Cmd, Grid, Icon, LabBox, MenuButton, Person, useAct, type IconName } from "../../ui/console";
import { About, Dialog, ErrorNote, Gate, QuickButton, SelectField, Tag, TextField, Time, useTab } from "../../ui/kit";
import { AuditTable, auditRows, EventDialog, eventName, outcomeTag } from "../../ui/records";
import { DEPARTMENTS, FAKE_PASSWORD, groupEmail, ouPath, schoolName, TENANT } from "../shared";
import { Sessions } from "../sessions";
import { PickPane } from "../entra/users";

type Task = { kind: "reset" | "suspend" | "move" | "rename"; ids: string[] };
const status = (a: Account) => (a.enabled ? "Active" : "Suspended");

/** Buttons for the organizational unit tree. "" means the whole organization. */
export function OuTree({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const units = useLab((s) => s.lab.orgUnits);
  const branch = (parent?: string): ReactNode => {
    const kids = units.filter((o) => o.parentId === parent);
    return kids.length ? <ul>{kids.map((o) => <li key={o.id}><button type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.name}</button>{branch(o.id)}</li>)}</ul> : null;
  };
  return <div className="tree">{branch()}</div>;
}

export function GoogleUsers() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [ou, setOu] = useState("");
  const [tree, setTree] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [task, setTask] = useState<Task>();
  const within = (id?: string): boolean => !ou || (!!id && (id === ou || within(lab.orgUnits.find((o) => o.id === id)?.parentId)));
  const w = q.trim().toLowerCase();
  const rows = lab.accounts.filter((a) => a.provider === "google" && `${a.displayName} ${a.login}`.toLowerCase().includes(w) && within(a.ouId) && (!state || String(a.enabled) === state));
  const list = (
    <div className="blade-body">
      <h2 className="g-card-head">Users <span>| Showing users from {ou ? ouPath(lab, ou) : "all organizational units"}</span></h2>
      <div className="cmds"><Cmd icon="plus" label="Add new user" onClick={() => void go("/google/users/new")} /><Cmd icon="copy" label="Bulk update users" /><Cmd icon="download" label="Download users" />
        <MenuButton label="More" items={[["Change organizational unit", () => setTask({ kind: "move", ids: picked })], ["Suspend selected users", undefined], ["Add selected users to groups", undefined]]} disabled={!picked.length} /></div>
      <div className="pills" role="search"><TextField label="Search users" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="User status" value={state} options={[["", "Any"], ["true", "Active"], ["false", "Suspended"]]} onChange={(e) => setState(e.target.value)} /></div>
      <p className="found" role="status">{rows.length} {rows.length === 1 ? "user" : "users"}{ou && ` in ${ouPath(lab, ou)}`}</p>
      <Grid key={q + ou + state} label="Users" rows={rows} rowKey={(a) => a.id} nameOfRow={(a) => a.displayName} selected={picked} onSelect={setPicked} empty="No users match" columns={[
        { head: "Name", cell: (a) => <Person name={a.displayName} to={`/google/users/${a.id}`} /> }, { head: "Email", cell: (a) => a.login }, { head: "Status", cell: status }, { head: "Organizational unit", cell: (a) => lab.orgUnits.find((o) => o.id === a.ouId)?.name },
        { head: "Actions", cell: (a) => <div className="row-actions"><button type="button" className="btn small" onClick={() => setTask({ kind: "reset", ids: [a.id] })}>Reset password<span className="sr"> for {a.displayName}</span></button><MenuButton className="btn small" label="More options" name={`More options for ${a.displayName}`} items={[["Rename user", () => setTask({ kind: "rename", ids: [a.id] })], [a.enabled ? "Suspend user" : "Reactivate", () => setTask({ kind: "suspend", ids: [a.id] })], ["Change organizational unit", () => setTask({ kind: "move", ids: [a.id] })], ["Delete user", undefined]]} /></div> }]} />
      <About sources={["G-USERPAGE", "G-RESET", "G-MOVE"]}><p>Button names and steps come from Google's written help. Google publishes almost no screenshots of this console, so spacing, icons and column order are approximate. Reset password and More options appear when you point at a row.</p></About>
    </div>
  );
  return (
    <Blade title="Users" crumbs={[["Directory", "/google/users"]]}>
      <Gate provider="google" permission="directory:read">
        <button type="button" className="cmd" aria-expanded={tree} onClick={() => setTree(!tree)}><Icon name="folder" />{tree ? "Hide organizational units" : "Show organizational units"}</button>
        {tree ? <div className="glist"><section aria-label="Organizational units"><div className="tree"><ul><li><button type="button" aria-pressed={!ou} onClick={() => setOu("")}>All organizational units</button></li></ul></div><OuTree value={ou} onChange={setOu} /></section>{list}</div> : list}
      </Gate>
      {task && <UserTask task={task} onClose={() => { setTask(undefined); setPicked([]); }} />}
    </Blade>
  );
}

/** The dialogs that the list and the user page share. */
function UserTask({ task, onClose }: { task: Task; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const users = lab.accounts.filter((a) => task.ids.includes(a.id));
  const a = users[0];
  if (!a) return null;
  return task.kind === "reset" ? <ResetPassword a={a} onClose={onClose} /> : task.kind === "suspend" ? <Suspend a={a} onClose={onClose} /> : task.kind === "rename" ? <Rename a={a} onClose={onClose} /> : <Move users={users} onClose={onClose} />;
}
function ResetPassword({ a, onClose }: { a: Account; onClose: () => void }) {
  const { act, error, busy } = useAct();
  const notify = useLab((s) => s.notify);
  const [ask, setAsk] = useState(true);
  const [done, setDone] = useState(false);
  return (
    <Dialog title={done ? "Password reset" : `Reset password for ${a.displayName}`} onClose={onClose}>
      {done ? <div className="form"><p>The password for {a.login} has been reset.</p><div className="field"><label htmlFor="gpw">Password</label><input id="gpw" readOnly value={FAKE_PASSWORD} /></div><div className="row"><button type="button" className="btn" onClick={() => notify("ok", "Copied (simulated). In a real domain, share it in person or by phone.")}><Icon name="copy" />Click to copy password</button></div><div className="dialog-foot"><button type="button" className="btn primary" onClick={onClose}>Done</button></div></div> : (
        <div className="form"><fieldset><legend className="sr">Password</legend><label className="radio"><input type="radio" name="how" checked readOnly />Automatically generate a password</label><label className="radio"><input type="radio" name="how" disabled />Create password (not in this lab, so nobody types a real one)</label></fieldset>
          <label className="switch"><input type="checkbox" role="switch" checked={ask} onChange={() => setAsk(!ask)} />Ask for a password change at the next sign-in</label><ErrorNote error={error} />
          <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "account.resetPassword", accountId: a.id, mustChange: ask }).then((r) => { if (r) setDone(true); })}>Reset</button></div></div>)}
    </Dialog>
  );
}
function Suspend({ a, onClose }: { a: Account; onClose: () => void }) {
  const { act, error, busy } = useAct();
  const word = a.enabled ? "Suspend" : "Reactivate";
  return <Dialog title={`${word} ${a.displayName}?`} onClose={onClose}><div className="stack"><p>{a.enabled ? "The user cannot sign in. Their email, documents and other data are kept." : "The user can sign in again with their existing data."}</p><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "account.setEnabled", accountId: a.id, enabled: !a.enabled }).then((r) => { if (r) onClose(); })}>{word}</button></div></div></Dialog>;
}
function Rename({ a, onClose }: { a: Account; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const { act, error, busy } = useAct();
  const [v, setV] = useState({ displayName: a.displayName, jobTitle: a.jobTitle, schoolId: a.schoolId, department: a.department });
  return <Dialog title="User information" onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "account.update", accountId: a.id, changes: v }).then((r) => { if (r) onClose(); }); }}><TextField label="Name" name="name" required value={v.displayName} onChange={(e) => setV({ ...v, displayName: e.target.value })} /><h3>Employee information</h3><TextField label="Job title" name="job" value={v.jobTitle} onChange={(e) => setV({ ...v, jobTitle: e.target.value })} /><SelectField label="Department" value={v.department} options={DEPARTMENTS} onChange={(e) => setV({ ...v, department: e.target.value })} /><SelectField label="Cost center (this district stores the school here)" value={v.schoolId} options={lab.schools.map((s) => [s.id, s.name])} onChange={(e) => setV({ ...v, schoolId: e.target.value })} /><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Save</button></div></form></Dialog>;
}
function Move({ users, onClose }: { users: Account[]; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const { act, error, busy } = useAct();
  const [ou, setOu] = useState("");
  const [sure, setSure] = useState(false);
  const move = async () => { for (const a of users) if (!(await act({ type: "account.moveOu", accountId: a.id, ouId: ou }))) return; onClose(); };
  const who = users.length === 1 ? users[0]!.displayName : `${users.length} users`;
  return (
    <Dialog title="Change organizational unit" onClose={onClose}><div className="stack">
      {sure ? <p>Move {who} to {ouPath(lab, ou)}? They receive the settings of the new organizational unit.</p> : <><p>Choose the new organizational unit for {who}.</p><OuTree value={ou} onChange={setOu} /></>}<ErrorNote error={error} />
      <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button>{sure ? <button type="button" className="btn primary" disabled={busy} onClick={() => void move()}>Change</button> : <button type="button" className="btn primary" disabled={!ou} onClick={() => setSure(true)}>Continue</button>}</div></div></Dialog>
  );
}

export function NewGoogleUser() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const { act, error, busy } = useAct();
  const [v, setV] = useState({ first: "", last: "", local: "", domain: DOMAINS.staff as string, ouId: lab.orgUnits.find((o) => !o.parentId)?.id ?? "", schoolId: "", department: "", jobTitle: "" });
  const [pick, setPick] = useState(false);
  const [made, setMade] = useState<string>();
  const set = (c: Partial<typeof v>) => setV({ ...v, ...c });
  const create = async () => { const r = await act({ type: "account.create", provider: "google", displayName: `${v.first.trim()} ${v.last.trim()}`, login: `${v.local}@${v.domain}`, kind: v.domain === DOMAINS.staff ? "staff" : "student", schoolId: v.schoolId, department: v.department, jobTitle: v.jobTitle, ouId: v.ouId }); if (r) setMade(String(r.data)); };
  return (
    <Blade title="Add new user" crumbs={[["Users", "/google/users"]]} narrow>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h2>User information</h2><div className="grid2"><TextField label="First name *" name="first" required value={v.first} onChange={(e) => set({ first: e.target.value })} /><TextField label="Last name *" name="last" required value={v.last} onChange={(e) => set({ last: e.target.value })} /><TextField label="Primary email *" name="local" required value={v.local} onChange={(e) => set({ local: e.target.value.trim().toLowerCase() })} /><SelectField label="Domain" value={v.domain} options={Object.values(DOMAINS).map((d) => [d, `@ ${d}`])} onChange={(e) => set({ domain: e.target.value })} /></div>
        <details open><summary>Manage user's password, organizational unit, and profile photo</summary><div className="form"><p>Password: automatically generated. The user must change it at the first sign-in.</p><div className="field"><span className="label">Organizational unit</span><p>{ouPath(lab, v.ouId)} <button type="button" className="link" onClick={() => setPick(true)}>Edit<span className="sr"> organizational unit</span></button></p></div></div></details>
        <LabBox title="District details"><p>Google asks for these later, under User information. The lab needs them now.</p><div className="grid2"><SelectField label="School" required value={v.schoolId} options={[["", "Select"], ...lab.schools.map((s) => [s.id, s.name] as const)]} onChange={(e) => set({ schoolId: e.target.value })} /><SelectField label="Department" required value={v.department} options={[["", "Select"], ...DEPARTMENTS]} onChange={(e) => set({ department: e.target.value })} /><TextField label="Job title" name="job" value={v.jobTitle} onChange={(e) => set({ jobTitle: e.target.value })} /></div></LabBox>
        <ErrorNote error={error} /><div className="foot"><button className="btn primary" disabled={busy}>Add New User</button><button type="button" className="btn" onClick={() => void go("/google/users")}>Cancel</button></div>
      </form>
      {pick && <Dialog title="Select organizational unit" onClose={() => setPick(false)}><div className="stack"><OuTree value={v.ouId} onChange={(ouId) => set({ ouId })} /><div className="dialog-foot"><button type="button" className="btn primary" onClick={() => setPick(false)}>Done</button></div></div></Dialog>}
      {made && <Dialog title="New user added" onClose={() => void go(`/google/users/${made}`)}><div className="stack"><p>{v.first} {v.last} can sign in as {v.local}@{v.domain}.</p><p>Password: <span className="mono">{FAKE_PASSWORD}</span></p><div className="dialog-foot"><button type="button" className="btn primary" onClick={() => void go(`/google/users/${made}`)}>Done</button></div></div></Dialog>}
      <About sources={["G-MOVE", "G-USERPAGE"]}><p>Field names follow Google's written steps. The page layout is approximate.</p></About>
    </Blade>
  );
}

export function GoogleUser() {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const tab = useTab("overview");
  const [task, setTask] = useState<Task["kind"]>();
  const a = lab.accounts.find((x) => x.id === id && x.provider === "google");
  if (!a) return <Blade title="User not found" crumbs={[["Users", "/google/users"]]}><p>No Google account has this ID in the current workspace.</p></Blade>;
  const other = lab.accounts.find((x) => x.personId === a.personId && x.provider === "entra");
  const base = `/google/users/${a.id}`;
  const groups = lab.groups.filter((g) => g.provider === "google" && memberIds(lab, g).includes(a.id));
  const roles = effectiveRoles(lab, a.id);
  const action = (icon: IconName, label: string, kind?: Task["kind"]) => <li><Cmd icon={icon} label={label} {...(kind ? { onClick: () => setTask(kind) } : {})} /></li>;
  const card = (title: string, body: ReactNode, to: string, link = `Open ${title.toLowerCase()}`) => <section className="card"><h2><Link to={to}>{title}</Link></h2><div>{body}</div><Link to={to} aria-label={`${link}: ${a.displayName}`}>{link}</Link></section>;
  const section = { security: "Security", groups: "Groups", roles: "Admin roles and privileges", activity: "Login events", audit: "Admin log events" }[tab];
  return (
    <Blade title={a.displayName} section={section} crumbs={[["Users", "/google/users"], ...(section ? [[a.displayName, base] as [string, string]] : [])]}>
      <Gate provider="google" permission="directory:read">
        <div className="gprofile">
          <aside aria-label="User summary"><Avatar name={a.displayName} big /><div><strong>{a.displayName}</strong><br />{a.login}</div><p><Tag tone={a.enabled ? "good" : "bad"}>{status(a)}</Tag></p><p>{ouPath(lab, a.ouId)}</p>
            <ul className="acts">{action("key", "Reset password", "reset")}{action("edit", "Update user", "rename")}{action("mail", "Add alternate emails")}<li><Link className="cmd" to={`${base}?tab=groups`}><Icon name="users" />Add to groups</Link></li>{action("block", a.enabled ? "Suspend user" : "Reactivate", "suspend")}{action("folder", "Change organizational unit", "move")}{action("trash", "Delete user")}</ul></aside>
          <div>
            {!section && <>
              {card("Security", <p>Password, 2-Step Verification, sign-in cookies and connected applications.</p>, `${base}?tab=security`)}
              <section className="card"><div className="card-head"><h2>User information</h2><button type="button" className="link" onClick={() => setTask("rename")}>Edit<span className="sr"> user information</span></button></div><dl className="facts"><dt>Job title</dt><dd>{a.jobTitle || "None"}</dd><dt>Department</dt><dd>{a.department}</dd><dt>School</dt><dd>{schoolName(lab, a.schoolId)}</dd><dt>Created</dt><dd><Time at={a.createdAt} /></dd></dl></section>
              {card("Groups", <p>{groups.length ? groups.map((g) => g.name).join(", ") : "Not a member of any group"}</p>, `${base}?tab=groups`)}
              {card("Admin roles and privileges", <p>{roles.length ? roles.map((r) => r.role.name).join(", ") : "No roles assigned"}</p>, `${base}?tab=roles`)}
              {card("Login events", <p>Sign-ins from the last 14 days.</p>, `${base}?tab=activity`)}
              <section className="card"><h2>Licenses</h2><p>{a.licenses.join(", ") || "None"}</p></section>
            </>}
            {tab === "security" && <SecurityCard a={a} onReset={() => setTask("reset")} />}
            {tab === "groups" && <GroupsCard a={a} />}
            {tab === "roles" && <Grid label="Roles" rows={roles} rowKey={(r) => r.assignment.id} empty="No roles assigned" columns={[{ head: "Role", cell: (r) => r.role.name }, { head: "Scope", cell: (r) => (r.assignment.scopeId ? ouPath(lab, r.assignment.scopeId) : "All organizational units") }]} />}
            {tab === "activity" && <Logins a={a} />}
            {tab === "audit" && <Gate provider="google" permission="logs:read"><AuditTable caption="Changes to this account" rows={auditRows(lab, "google").filter((r) => r.targets.includes(a.id))} /></Gate>}
            {(!section || tab === "security") && <LabBox title="Check your work"><p>See which sessions are left, then test whether an old one still works.</p><div className="row"><QuickButton small={false} action={{ type: "account.testSignIn", accountId: a.id }}>Test sign-in</QuickButton>{other && <Link className="btn" to={`/entra/users/${other.id}`}>Open Entra account</Link>}<Link className="btn" to={`${base}?tab=audit`}>Changes to this account</Link></div><Sessions a={a} /></LabBox>}
          </div>
        </div>
        <About sources={["G-USERPAGE", "G-RESET", "G-OAUTHPW", "G-SUSPEND", "G-MOVE"]}><p>Section and button names come from Google's written help. The layout is approximate, because Google does not publish usable screenshots of it. A password reset ends browser sessions and mail access for apps. Other connected apps keep their access until you remove them.</p></About>
      </Gate>
      {task && <UserTask task={{ kind: task, ids: [a.id] }} onClose={() => setTask(undefined)} />}
    </Blade>
  );
}

function SecurityCard({ a, onReset }: { a: Account; onReset: () => void }) {
  const lab = useLab((s) => s.lab);
  const cookies = useAct();
  const [ask, setAsk] = useState(false);
  const [remove, setRemove] = useState<OAuthGrant>();
  const grants = lab.grants.filter((g) => g.accountId === a.id);
  const has = (...m: Account["authMethods"]) => m.some((x) => a.authMethods.includes(x));
  const second = has("totp", "securityKey", "push");
  return (
    <>
      <section className="card"><div className="card-head"><h2>Password</h2><button type="button" className="btn" onClick={onReset}>Reset password</button></div><p>{a.passwordResetAt ? <>Reset by an administrator <Time at={a.passwordResetAt} /></> : "Not reset by an administrator recently"}</p><p>Require password change: {a.mustChangePassword ? "On" : "Off"}</p></section>
      <section className="card"><h2>Passkeys and security keys</h2><p>{has("securityKey", "passkey") ? "1 registered" : "None registered"}</p></section>
      <section className="card"><h2>Advanced Protection</h2><p>Not enrolled</p></section>
      <section className="card"><h2>2-Step Verification</h2><p>{second ? "On" : "Off"}</p></section>
      <section className="card"><div className="card-head"><h2>Sign-in cookies</h2><button type="button" className="btn" onClick={() => { cookies.clear(); setAsk(true); }}>Reset<span className="sr"> sign-in cookies</span></button></div><p>Sign the user out of their Google Account on all browsers.</p><p>Last reset: {a.cookieResetAt ? <Time at={a.cookieResetAt} /> : "Never"}</p></section>
      <section className="card"><h2>Connected applications</h2><Grid label="Connected applications" rows={grants} rowKey={(g) => g.id} empty="No connected applications" columns={[
        { head: "Application", cell: (g) => <><strong>{g.appName}</strong><div className="muted">{g.publisher}, {g.verified ? "verified" : "not verified"}</div></> }, { head: "Access level", cell: (g) => g.scopes.map((s) => <div key={s} className="mono">{s}</div>) }, { head: "Authorized", cell: (g) => <Time at={g.grantedAt} /> },
        { head: "Status", cell: (g) => <Tag tone={g.revokedAt ? "idle" : "good"}>{g.revokedAt ? "Removed" : "Has access"}</Tag> }, { head: "Action", cell: (g) => !g.revokedAt && <button type="button" className="btn small" onClick={() => setRemove(g)}>Remove<span className="sr"> {g.appName}</span></button> }]} /><p className="muted">The product drops removed apps from this list and shows Remove when you point at a row.</p></section>
      {ask && <Dialog title="Reset sign-in cookies?" onClose={() => setAsk(false)}><div className="stack"><p>{a.displayName} is signed out of all browsers and must sign in again. Connected applications keep their access.</p><ErrorNote error={cookies.error} /><div className="dialog-foot"><button type="button" className="btn" onClick={() => setAsk(false)}>Cancel</button><button type="button" className="btn primary" onClick={() => void cookies.act({ type: "account.resetCookies", accountId: a.id }).then((r) => { if (r) setAsk(false); })}>Reset</button></div></div></Dialog>}
      {remove && <RemoveApp g={remove} name={a.displayName} onClose={() => setRemove(undefined)} />}
    </>
  );
}
function RemoveApp({ g, name, onClose }: { g: OAuthGrant; name: string; onClose: () => void }) {
  const { act, error, busy } = useAct();
  const [done, setDone] = useState(false);
  return <Dialog title={done ? "Application removed" : `Remove ${g.appName}?`} onClose={onClose}><div className="stack">{done ? <><p>{g.appName} no longer has access to {name}'s account.</p><div className="dialog-foot"><button type="button" className="btn primary" onClick={onClose}>Done</button></div></> : <><p>The application loses access to {name}'s data. The user can authorize it again unless you block it.</p><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "grant.revoke", grantId: g.id }).then((r) => { if (r) setDone(true); })}>Remove</button></div></>}</div></Dialog>;
}
function GroupsCard({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const [adding, setAdding] = useState(false);
  const { act, error } = useAct();
  const mine = lab.groups.filter((g) => g.provider === "google" && memberIds(lab, g).includes(a.id));
  const add = async (ids: string[]) => { for (const groupId of ids) if (!(await act({ type: "group.addMember", groupId, accountId: a.id, as: "member" }))) return; setAdding(false); };
  return <><div className="cmds"><Cmd icon="plus" label="Add to groups" onClick={() => setAdding(true)} /></div><Grid label="Groups" rows={mine} rowKey={(g) => g.id} empty="Not a member of any group" columns={[{ head: "Name", cell: (g) => <Link to={`/google/groups/${g.id}`}>{g.name}</Link> }, { head: "Email", cell: (g) => groupEmail(g.name) }, { head: "Role", cell: (g) => (g.ownerAccountIds.includes(a.id) ? "Owner" : "Member") }]} />{adding && <PickPane title="Add to groups" submit="Add" options={lab.groups.filter((g) => g.provider === "google" && !mine.includes(g)).map((g) => ({ id: g.id, name: g.name, sub: groupEmail(g.name) }))} onClose={() => setAdding(false)} onSelect={(ids) => void add(ids)} error={<ErrorNote error={error} />} />}</>;
}
function Logins({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const [open, setOpen] = useState<EventRow>();
  const rows = lab.events.filter((e) => e.accountId === a.id && e.source === "login").reverse();
  return <Gate provider="google" permission="logs:read"><Grid label="Login events" rows={rows} rowKey={(e) => e.id} empty="No events" columns={[{ head: "Event", cell: (e) => <button type="button" className="link" onClick={() => setOpen(e)}>{eventName(e.action)}</button> }, { head: "Date", cell: (e) => <Time at={e.time} /> }, { head: "Result", cell: (e) => outcomeTag(e.outcome) }, { head: "IP address", cell: (e) => e.ip }]} />{open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}</Gate>;
}

export function GoogleHome() {
  const lab = useLab((s) => s.lab);
  const users = lab.accounts.filter((a) => a.provider === "google");
  const fresh = lab.alerts.filter((a) => a.status === "new").length;
  return (
    <Blade title="Home" subtitle={TENANT}>
      <div className="cards">
        <section className="card"><h2>Users</h2><p>{users.length} users, {users.filter((a) => !a.enabled).length} suspended</p><Link to="/google/users">Manage</Link><Link to="/google/users/new">Add a user</Link></section><section className="card"><h2>Alerts</h2><p>{fresh ? `${fresh} not started` : "No new alerts"}</p><Link to="/google/security/alerts">View alerts</Link></section>
        <section className="card"><h2>Groups</h2><p>{lab.groups.filter((g) => g.provider === "google").length} groups</p><Link to="/google/groups">Manage groups</Link></section><section className="card"><h2>Organizational units</h2><p>{lab.orgUnits.length} units</p><Link to="/google/organizational-units">Manage units</Link></section>
        <section className="card"><h2>Rules</h2><p>{lab.rules.filter((r) => r.enabled).length} active activity rules</p><Link to="/google/security/rules">View rules</Link></section><section className="card"><h2>Investigation tool</h2><p>Search log events.</p><Link to="/google/investigate">Open</Link></section>
      </div>
      <About sources={["G-USERPAGE", "G-ALERT"]}><p>Menu names and addresses come from Google's written help. The look of this console is approximate, because Google does not publish usable screenshots. Which menu items appear depends on the edition and on the admin's role.</p></About>
    </Blade>
  );
}
