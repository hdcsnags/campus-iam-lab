import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { DynamicFilter, Group } from "../../domain/contracts";
import { canManageGroup, memberIds } from "../../domain/permissions";
import { Blade, Cmd, Grid, Icon, Person, useAct, type SideGroup } from "../../ui/console";
import { About, ErrorNote, Gate, SelectField, Tag, TextField, Time, usePersona, useTab } from "../../ui/kit";
import { AuditTable, auditRows } from "../../ui/records";
import { DEPARTMENTS, TENANT } from "../shared";
import { PickPane } from "./users";

const KIND = { security: "Security", m365: "Microsoft 365", distribution: "Distribution", google: "Google group" };
const FIELD = { schoolId: "companyName", department: "department", kind: "Account type (lab)" };

const side: SideGroup[] = [
  { items: [{ label: "Overview", icon: "info" }, { label: "All groups", icon: "users", to: "/entra/groups", current: true }, { label: "Deleted groups", icon: "trash" }, { label: "Diagnose and solve problems", icon: "help" }] },
  { title: "Settings", items: [{ label: "General", icon: "gear" }, { label: "Expiration", icon: "clock" }, { label: "Naming policy", icon: "edit" }] },
  { title: "Activity", items: [{ label: "Privileged Identity Management", icon: "shield", to: "/entra/pim?tab=mine&kind=groups" }, { label: "Access reviews", icon: "list" }, { label: "Audit logs", icon: "list", to: "/entra/audit" }, { label: "Bulk operation results", icon: "box" }] },
];

export function EntraGroups() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const rows = lab.groups.filter((g) => g.provider === "entra" && g.name.toLowerCase().includes(q.trim().toLowerCase()) && (!type || g.membershipType === type));
  return (
    <Blade title="Groups" section="All groups" subtitle={TENANT} crumbs={[["Home", "/entra"]]} side={side} commands={<><Cmd icon="plus" label="New group" onClick={() => void go("/entra/groups/new")} /><Cmd icon="download" label="Download groups" /><Cmd icon="refresh" label="Refresh" onClick={() => { setQ(""); setType(""); }} /><Cmd icon="columns" label="Manage view" /><Cmd icon="trash" label="Delete" /><Cmd icon="help" label="Got feedback?" /></>}>
      <Gate provider="entra" permission="directory:read">
        <div className="pills" role="search"><TextField label="Search" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="Membership type" value={type} options={[["", "Any"], ["assigned", "Assigned"], ["dynamic", "Dynamic"]]} onChange={(e) => setType(e.target.value)} /></div>
        <p className="found" role="status">{rows.length} {rows.length === 1 ? "group" : "groups"} found</p>
        <Grid key={q + type} label="Groups" rows={rows} rowKey={(g) => g.id} nameOfRow={(g) => g.name} selected={picked} onSelect={setPicked} empty="No groups found" columns={[{ head: "Name", cell: (g) => <Person name={g.name} to={`/entra/groups/${g.id}`} /> }, { head: "Object Id", cell: (g) => <span className="mono">{g.id}</span> }, { head: "Group type", cell: (g) => KIND[g.kind] }, { head: "Membership type", cell: (g) => (g.membershipType === "dynamic" ? "Dynamic" : "Assigned") }]} />
        <About sources={["MS-MANAGEGROUPS", "MS-GROUP"]}><p>The menu, commands and columns follow Microsoft's published screenshots. Object IDs are shortened. Distribution lists appear here but are managed in the Exchange admin center.</p></About>
      </Gate>
    </Blade>
  );
}

export function NewGroup() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const { act, error, busy } = useAct();
  const [pane, setPane] = useState<"owners" | "members">();
  const [g, setG] = useState({ kind: "security" as "security" | "m365", name: "", description: "", role: false, membership: "assigned" as Group["membershipType"], field: "schoolId" as DynamicFilter["field"], value: "", owners: [] as string[], members: [] as string[] });
  const set = (c: Partial<typeof g>) => setG({ ...g, ...c });
  const values = g.field === "schoolId" ? lab.schools.map((s) => [s.id, s.name] as const) : g.field === "kind" ? ([["staff", "Staff"], ["student", "Student"]] as const) : DEPARTMENTS;
  const people = lab.accounts.filter((a) => a.provider === "entra").map((a) => ({ id: a.id, name: a.displayName, sub: a.login }));
  const dynamic = g.membership === "dynamic";
  const create = async () => {
    const r = await act({ type: "group.create", provider: "entra", name: g.name, description: g.description, kind: g.kind, membershipType: g.membership, roleAssignable: g.role, ...(dynamic ? { dynamicFilter: { field: g.field, operator: "eq" as const, value: g.value || values[0]![0] } } : {}) });
    if (!r) return;
    const groupId = String(r.data);
    for (const accountId of g.owners) await act({ type: "group.addMember", groupId, accountId, as: "owner" });
    if (!dynamic) for (const accountId of g.members) await act({ type: "group.addMember", groupId, accountId, as: "member" });
    void go(`/entra/groups/${groupId}`);
  };
  const link = (k: "owners" | "members") => <div className="field"><span className="label">{k === "owners" ? "Owners" : "Members"}</span><button type="button" className="link" onClick={() => setPane(k)}>{g[k].length ? `${g[k].length} ${g[k].length === 1 ? k.slice(0, -1) : k} selected` : `No ${k} selected`}</button></div>;
  return (
    <Blade title="New Group" crumbs={[["Home", "/entra"], ["Groups | All groups", "/entra/groups"]]} narrow>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <SelectField label="Group type *" value={g.kind} options={[["security", "Security"], ["m365", "Microsoft 365"]]} onChange={(e) => set({ kind: e.target.value as "security" })} />
        <TextField label="Group name *" name="name" required value={g.name} onChange={(e) => set({ name: e.target.value })} />
        <TextField label="Group description" name="description" maxLength={300} value={g.description} onChange={(e) => set({ description: e.target.value })} />
        <div className="field"><span className="label">Microsoft Entra roles can be assigned to the group</span><div><div className="toggle" role="group" aria-label="Microsoft Entra roles can be assigned to the group">{[true, false].map((v) => <button type="button" key={String(v)} aria-pressed={g.role === v} onClick={() => set({ role: v })}>{v ? "Yes" : "No"}</button>)}</div></div></div>
        <SelectField label="Membership type *" value={g.membership} options={[["assigned", "Assigned"], ["dynamic", "Dynamic User"]]} onChange={(e) => set({ membership: e.target.value as "assigned" })} />
        {link("owners")}{!dynamic && link("members")}
        {dynamic && <fieldset><legend>Dynamic user members</legend><div className="grid2"><SelectField label="Property" value={g.field} options={Object.entries(FIELD)} onChange={(e) => set({ field: e.target.value as "kind", value: "" })} /><SelectField label="Equals" value={g.value || values[0]![0]} options={values} onChange={(e) => set({ value: e.target.value })} /></div></fieldset>}
        <ErrorNote error={error} /><div className="foot"><button className="btn primary" disabled={busy}>Create</button></div>
      </form>
      {pane && <PickPane title={pane === "owners" ? "Add owners" : "Add members"} options={people} initial={g[pane]} onClose={() => setPane(undefined)} onSelect={(ids) => { set({ [pane]: ids }); setPane(undefined); }} />}
      <About sources={["MS-MANAGEGROUPS", "MS-ROLEGROUP"]}><p>The form follows Microsoft's published steps. Microsoft 365 groups also ask for an email address, which the lab leaves out.</p></About>
    </Blade>
  );
}

const TABS: [string, string, "info" | "edit" | "users" | "user" | "shield" | "list"][] = [["overview", "Overview", "info"], ["properties", "Properties", "edit"], ["members", "Members", "users"], ["owners", "Owners", "user"], ["roles", "Assigned roles", "shield"], ["audit", "Audit logs", "list"]];
export function EntraGroup() {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const tab = useTab("overview");
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const { act, error, clear } = useAct();
  const crumbs: [string, string][] = [["Home", "/entra"], ["Groups | All groups", "/entra/groups"]];
  const g = lab.groups.find((x) => x.id === id && x.provider === "entra");
  if (!g) return <Blade title="Group not found" crumbs={crumbs}><p>No Entra group has this ID in the current workspace.</p></Blade>;
  const item = (keys: string[]) => TABS.filter(([k]) => keys.includes(k)).map(([k, label, icon]) => ({ label, icon, to: `/entra/groups/${g.id}?tab=${k}`, current: tab === k }));
  const members = memberIds(lab, g);
  const list = tab === "members" || tab === "owners" ? tab : undefined;
  const as = list === "owners" ? "owner" : "member";
  const people = lab.accounts.filter((a) => (list === "owners" ? g.ownerAccountIds : members).includes(a.id) && `${a.displayName} ${a.login}`.toLowerCase().includes(q.trim().toLowerCase()));
  const fixed = g.membershipType === "dynamic" && as === "member";
  const roles = lab.assignments.filter((a) => a.principalType === "group" && a.principalId === g.id && a.status === "enabled");
  const remove = async () => { for (const accountId of picked) if (!(await act({ type: "group.removeMember", groupId: g.id, accountId, as }))) return; setPicked([]); };
  const add = async (ids: string[]) => { for (const accountId of ids) if (!(await act({ type: "group.addMember", groupId: g.id, accountId, as }))) return; setAdding(false); };
  return (
    <Blade title={g.name} section={tab === "overview" ? undefined : TABS.find(([k]) => k === tab)?.[1]} subtitle="Group" crumbs={crumbs}
      side={[{ items: [...item(["overview"]), { label: "Diagnose and solve problems", icon: "help" }] }, { title: "Manage", items: [...item(["properties", "members", "owners"]), { label: "Administrative units", icon: "folder" }, { label: "Group memberships", icon: "users" }, ...item(["roles"]), { label: "Applications", icon: "columns" }] }, { title: "Activity", items: [{ label: "Privileged Identity Management", icon: "shield", to: "/entra/pim?tab=mine&kind=groups" }, ...item(["audit"])] }]}
      commands={list ? <><Cmd icon="plus" label={`Add ${list}`} disabled={fixed} onClick={() => { clear(); setAdding(true); }} /><Cmd icon="x" label="Remove" disabled={fixed || !picked.length} onClick={() => void remove()} /><Cmd icon="refresh" label="Refresh" onClick={() => { setQ(""); setPicked([]); clear(); }} />{list === "members" && <Cmd icon="box" label="Bulk operations" />}</> : tab === "overview" ? <><Cmd icon="trash" label="Delete" /><Cmd icon="help" label="Got feedback?" /></> : undefined}>
      <Gate provider="entra" permission="directory:read">
        {g.kind === "distribution" && <p className="banner"><Icon name="info" /><span>This group is managed in the <Link to="/exchange/groups">Exchange admin center</Link>.</span></p>}
        {(tab === "overview" || tab === "properties") && <><p>{g.description}</p><dl className="facts"><dt>Membership type</dt><dd>{g.membershipType === "dynamic" ? "Dynamic" : "Assigned"}</dd>{g.dynamicFilter && <><dt>Dynamic rule</dt><dd className="mono">user.{FIELD[g.dynamicFilter.field]} -eq "{lab.schools.find((s) => s.id === g.dynamicFilter!.value)?.name ?? g.dynamicFilter.value}"</dd></>}<dt>Source</dt><dd>Cloud</dd><dt>Type</dt><dd>{KIND[g.kind]}</dd><dt>Object Id</dt><dd className="mono">{g.id}</dd><dt>Microsoft Entra roles can be assigned</dt><dd>{g.roleAssignable ? "Yes" : "No"}</dd></dl>
          <div className="cards"><section className="card"><h2>Direct members</h2><p className="big">{members.length}</p><Link to="?tab=members">View members</Link></section><section className="card"><h2>Owners</h2><p className="big">{g.ownerAccountIds.length}</p><Link to="?tab=owners">View owners</Link></section></div></>}
        {list && <>{fixed && <p className="banner"><Icon name="info" /><span>Members come from the dynamic rule. To add or remove someone, change the attribute it reads.</span></p>}{!canManageGroup(lab, persona, g).allowed && <p><Tag tone="warn">This persona cannot change this group</Tag></p>}
          {!adding && <ErrorNote error={error} />}
          <div className="pills" role="search"><TextField label="Search by name" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Grid key={list + q} label={list === "members" ? "Direct members" : "Owners"} rows={people} rowKey={(a) => a.id} nameOfRow={(a) => a.displayName} selected={fixed ? undefined : picked} onSelect={setPicked} empty={`No ${list} have been found`} columns={[{ head: "Name", cell: (a) => <Person name={a.displayName} to={`/entra/users/${a.id}`} /> }, { head: "Type", cell: () => "User" }, { head: "Email", cell: (a) => a.login }, { head: "User type", cell: () => "Member" }]} /></>}
        {tab === "roles" && <Grid label="Assigned roles" rows={roles} rowKey={(r) => r.id} empty="No roles are assigned to this group." columns={[{ head: "Role", cell: (r) => lab.roles.find((x) => x.id === r.roleId)?.name }, { head: "State", cell: () => "Active" }, { head: "End time", cell: (r) => (r.endsAt ? <Time at={r.endsAt} /> : "Permanent") }]} />}
        {tab === "audit" && <Gate provider="entra" permission="audit:read"><AuditTable caption="Changes to this group" rows={auditRows(lab, "entra").filter((r) => r.targets.includes(g.id))} /></Gate>}
        <About sources={["MS-MANAGEGROUPS", "MS-ROLEGROUP", "MS-PIM-G"]}><p>Members, Owners, Add members and Remove match Microsoft's published screenshots. Real dynamic rules support many attributes and operators. The lab supports one attribute with equals.</p></About>
      </Gate>
      {adding && list && <PickPane title={`Add ${list}`} options={lab.accounts.filter((a) => a.provider === "entra" && !people.includes(a)).map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => { setAdding(false); clear(); }} onSelect={(ids) => void add(ids)} error={<ErrorNote error={error} />} />}
    </Blade>
  );
}
