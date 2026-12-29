import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useLab } from "../../app/store";
import { canManageGroup, memberIds } from "../../domain/permissions";
import { Blade, Cmd, Grid, Person, useAct } from "../../ui/console";
import { About, Dialog, ErrorNote, Gate, SelectField, Tag, TextField, usePersona } from "../../ui/kit";
import { PickPane } from "../entra/users";
import { groupEmail, ouPath } from "../shared";
import { OuTree } from "./users";

export function GoogleGroups() {
  const lab = useLab((s) => s.lab);
  const [q, setQ] = useState("");
  const [add, setAdd] = useState(false);
  const { act, error, busy } = useAct();
  const [v, setV] = useState({ name: "", description: "" });
  const rows = lab.groups.filter((g) => g.provider === "google" && g.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Blade title="Groups" crumbs={[["Directory", "/google/groups"]]} commands={<><Cmd icon="plus" label="Create group" onClick={() => setAdd(true)} /><Cmd icon="download" label="Download groups" /></>}>
      <Gate provider="google" permission="directory:read"><div className="pills" role="search"><TextField label="Search groups" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Grid key={q} label="Groups" rows={rows} rowKey={(g) => g.id} empty="No groups match" columns={[{ head: "Group name", cell: (g) => <Link to={`/google/groups/${g.id}`}>{g.name}</Link> }, { head: "Email address", cell: (g) => groupEmail(g.name) }, { head: "Members", num: true, cell: (g) => memberIds(lab, g).length }]} />
        <About sources={["G-ROLES"]}><p>Names follow Google's written help and the layout is approximate. The lab works out the group address from its name. Access settings such as who can post are not modelled.</p></About></Gate>
      {add && <Dialog title="Create group" onClose={() => setAdd(false)}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "group.create", provider: "google", ...v, kind: "google", membershipType: "assigned", roleAssignable: false }).then((r) => { if (r) { setAdd(false); setV({ name: "", description: "" }); } }); }}><TextField label="Group name *" name="name" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /><TextField label="Group email" name="email" readOnly value={v.name ? groupEmail(v.name) : ""} /><TextField label="Group description" name="description" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={() => setAdd(false)}>Cancel</button><button className="btn primary" disabled={busy}>Create group</button></div></form></Dialog>}
    </Blade>
  );
}

export function GoogleGroup() {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const [sel, setSel] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const { act, error, clear } = useAct();
  const g = lab.groups.find((x) => x.id === id && x.provider === "google");
  if (!g) return <Blade title="Group not found" crumbs={[["Groups", "/google/groups"]]}><p>No Google group has this ID in the current workspace.</p></Blade>;
  const owner = (i: string) => g.ownerAccountIds.includes(i);
  const people = lab.accounts.filter((a) => memberIds(lab, g).includes(a.id) || owner(a.id));
  const add = async (ids: string[]) => { for (const accountId of ids) if (!(await act({ type: "group.addMember", groupId: g.id, accountId, as: "member" }))) return; setAdding(false); };
  const remove = async () => { for (const accountId of sel) if (!(await act({ type: "group.removeMember", groupId: g.id, accountId, as: g.memberAccountIds.includes(accountId) ? "member" : "owner" }))) return; setSel([]); };
  return (
    <Blade title={g.name} subtitle={groupEmail(g.name)} crumbs={[["Groups", "/google/groups"]]} commands={<><Cmd icon="plus" label="Add members" onClick={() => { clear(); setAdding(true); }} /><Cmd icon="x" label="Remove" disabled={!sel.length} onClick={() => void remove()} /><Cmd icon="gear" label="Access settings" /><Cmd icon="trash" label="Delete group" /></>}>
      <Gate provider="google" permission="directory:read"><p>{g.description}</p>{!canManageGroup(lab, persona, g).allowed && <p><Tag tone="warn">This persona cannot change this group</Tag></p>}{!adding && <ErrorNote error={error} />}
        <h2>Members ({people.length})</h2><Grid label="Members" rows={people} rowKey={(a) => a.id} nameOfRow={(a) => a.displayName} selected={sel} onSelect={setSel} empty="No members" columns={[{ head: "Name", cell: (a) => <Person name={a.displayName} to={`/google/users/${a.id}`} /> }, { head: "Email", cell: (a) => a.login }, { head: "Role", cell: (a) => (owner(a.id) ? "Owner" : "Member") }]} />
        <About sources={["G-ROLES"]}><p>Google groups have members, managers and owners. The lab leaves out managers.</p></About></Gate>
      {adding && <PickPane title="Add members" submit="Add to group" options={lab.accounts.filter((a) => a.provider === "google" && !people.includes(a)).map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => { setAdding(false); clear(); }} onSelect={(ids) => void add(ids)} error={<ErrorNote error={error} />} />}
    </Blade>
  );
}

export function OrgUnits() {
  const lab = useLab((s) => s.lab);
  const [picked, setPicked] = useState("ou-students");
  const [form, setForm] = useState<{ name: string; parentId: string }>();
  const { act, error, busy } = useAct();
  const users = lab.accounts.filter((a) => a.ouId === picked);
  return (
    <Blade title="Organizational units" crumbs={[["Directory", "/google/organizational-units"]]} commands={<Cmd icon="plus" label="Create new organizational unit" onClick={() => setForm({ name: "", parentId: picked })} />}>
      <Gate provider="google" permission="directory:read"><div className="glist"><section aria-label="Structure"><OuTree value={picked} onChange={setPicked} /></section><div className="blade-body"><h2>{ouPath(lab, picked)}</h2><p>{users.length} users directly in this unit. To move someone, tick them in <Link to="/google/users">Users</Link>, then choose More and Change organizational unit.</p><Grid key={picked} label="Users in this unit" rows={users} rowKey={(a) => a.id} empty="No users sit directly in this unit." columns={[{ head: "Name", cell: (a) => <Person name={a.displayName} to={`/google/users/${a.id}`} /> }, { head: "Email", cell: (a) => a.login }]} /></div></div>
        <About sources={["G-OU", "G-MOVE"]}><p>In the lab a unit decides which delegated administrator can manage a user. Real units also carry service settings and policies. The product shows the create button when you point at a unit, and does not list users on this page.</p></About></Gate>
      {form && <Dialog title="Create new organizational unit" onClose={() => setForm(undefined)}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "ou.create", ...form }).then((r) => { if (r) setForm(undefined); }); }}><TextField label="Name of organizational unit *" name="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><SelectField label="Parent organizational unit" value={form.parentId} options={lab.orgUnits.map((o) => [o.id, ouPath(lab, o.id)])} onChange={(e) => setForm({ ...form, parentId: e.target.value })} /><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={() => setForm(undefined)}>Cancel</button><button className="btn primary" disabled={busy}>Create</button></div></form></Dialog>}
    </Blade>
  );
}
