import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../app/store";
import type { DynamicFilter, Group, Provider } from "../domain/contracts";
import { canManageGroup, memberIds } from "../domain/permissions";
import { About, AccountField, ActionButton, Check, DataTable, Gate, Page, QuickButton, Section, SelectField, str, Tabs, Tag, TextField, usePersona, useResolveLogin, useTab } from "../ui/kit";
import { AuditTable, auditRows, PROVIDER_NAME } from "../ui/records";
import { DEPARTMENTS } from "./users";

const KIND = { security: "Security", m365: "Microsoft 365", distribution: "Distribution", google: "Google group" };
const FIELD = { schoolId: "School", department: "Department or grade", kind: "Account type" };

export function Groups({ provider }: { provider: Provider }) {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [membership, setMembership] = useState("assigned");
  const [field, setField] = useState<DynamicFilter["field"]>("schoolId");
  const rows = lab.groups.filter((g) => g.provider === provider && g.name.toLowerCase().includes(q.trim().toLowerCase()) && (!type || (type === "role" ? g.roleAssignable : g.membershipType === type)));
  const values = field === "schoolId" ? lab.schools.map((s) => [s.id, s.name] as const) : field === "kind" ? ([["staff", "Staff"], ["student", "Student"]] as const) : DEPARTMENTS;
  return (
    <Page title="Groups" area={provider} intro={provider === "entra" ? "Assigned groups are edited by hand. Dynamic groups follow a rule." : "Google groups have their own members, even when an Entra group has the same name."} actions={
      <ActionButton label="New group" title={`New ${PROVIDER_NAME[provider]} group`} submit="Create group" primary onDone={(id) => go(`/${provider}/groups/${String(id)}`)}
        build={(d) => ({ type: "group.create", provider, name: str(d, "name"), description: str(d, "description"), kind: (provider === "google" ? "google" : str(d, "kind")) as "security" | "m365" | "google", membershipType: provider === "google" ? "assigned" : (str(d, "membership") as Group["membershipType"]),
          roleAssignable: d.get("roleAssignable") === "on", ...(provider === "entra" && str(d, "membership") === "dynamic" ? { dynamicFilter: { field: str(d, "field") as DynamicFilter["field"], operator: "eq" as const, value: str(d, "value") } } : {}) })}>
        <TextField label="Name" name="name" required /><TextField label="Description" name="description" maxLength={300} />
        {provider === "entra" && <>
          <div className="grid2"><SelectField label="Type" name="kind" options={[["security", "Security"], ["m365", "Microsoft 365"]]} /><SelectField label="Membership" name="membership" value={membership} onChange={(e) => setMembership(e.target.value)} options={[["assigned", "Assigned"], ["dynamic", "Dynamic user"]]} /></div>
          {membership === "dynamic" && <fieldset><legend>Rule</legend><div className="grid2"><SelectField label="Attribute" name="field" value={field} onChange={(e) => setField(e.target.value as DynamicFilter["field"])} options={Object.entries(FIELD)} /><SelectField label="Equals" name="value" options={values} /></div></fieldset>}
          <Check name="roleAssignable" label="Directory roles can be assigned to this group. This cannot be changed later." />
        </>}
      </ActionButton>}>
      <Gate provider={provider} permission="directory:read">
        <div className="filters" role="search"><TextField label="Group name" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          {provider === "entra" && <SelectField label="Show" value={type} onChange={(e) => setType(e.target.value)} options={[["", "All groups"], ["assigned", "Assigned"], ["dynamic", "Dynamic"], ["role", "Role-assignable"]]} />}</div>
        <DataTable key={q + type} caption={`${rows.length} ${rows.length === 1 ? "group" : "groups"}`} rows={rows} rowKey={(g) => g.id} empty="No group matches." columns={[
          { head: "Name", cell: (g) => <Link to={`/${provider}/groups/${g.id}`}>{g.name}</Link> }, { head: "Type", cell: (g) => KIND[g.kind] }, { head: "Membership", cell: (g) => (g.membershipType === "dynamic" ? "Dynamic" : "Assigned") },
          ...(provider === "entra" ? [{ head: "Can hold roles", cell: (g: Group) => (g.roleAssignable ? <Tag tone="warn">Yes</Tag> : "No") }] : []), { head: "Members", num: true, cell: (g) => memberIds(lab, g).length },
        ]} />
      </Gate>
    </Page>
  );
}

export function GroupDetail({ provider }: { provider: Provider }) {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const tab = useTab("members");
  const resolve = useResolveLogin(provider);
  const g = lab.groups.find((x) => x.id === id && x.provider === provider);
  if (!g) return <Page title="Group not found" area={provider} crumbs={[["Groups", `/${provider}/groups`]]}><p>No {PROVIDER_NAME[provider]} group has this ID in the current workspace.</p></Page>;
  const access = canManageGroup(lab, persona, g);
  const roles = lab.assignments.filter((a) => a.principalType === "group" && a.principalId === g.id && a.status === "enabled").map((a) => lab.roles.find((r) => r.id === a.roleId)?.name);
  const people = (as: "member" | "owner", ids: string[]) => {
    const list = lab.accounts.filter((a) => ids.includes(a.id));
    const fixed = as === "member" && g.membershipType === "dynamic";
    return (
      <Section title={as === "member" ? "Members" : "Owners"} actions={!fixed && <ActionButton small label={`Add ${as}`} title={`Add ${as === "owner" ? "an owner" : "a member"} to ${g.name}`} submit={`Add ${as}`} build={(d) => ({ type: "group.addMember", groupId: g.id, accountId: resolve(str(d, "login")), as })}><AccountField provider={provider} label="Login" name="login" /></ActionButton>}>
        {fixed && <p className="note">Members come from the rule. To add or remove someone, change the attribute it reads.</p>}
        <DataTable caption={`${list.length} ${list.length === 1 ? as : `${as}s`}`} rows={list} rowKey={(a) => a.id} empty={`No ${as}s.`} columns={[
          { head: "Name", cell: (a) => <Link to={`/${provider}/users/${a.id}`}>{a.displayName}</Link> }, { head: "Login", cell: (a) => a.login },
          ...(fixed ? [] : [{ head: "Action", cell: (a: (typeof list)[number]) => (as === "member" && !g.memberAccountIds.includes(a.id) ? <span className="muted">Temporary, through PIM</span> : <QuickButton action={{ type: "group.removeMember", groupId: g.id, accountId: a.id, as }}>Remove<span className="sr"> {a.displayName}</span></QuickButton>) }]),
        ]} />
      </Section>
    );
  };
  return (
    <Page title={g.name} area={provider} crumbs={[["Groups", `/${provider}/groups`]]} intro={g.description}>
      <Gate provider={provider} permission="directory:read">
        <Section><dl className="facts"><dt>Type</dt><dd>{KIND[g.kind]}</dd><dt>Membership</dt><dd>{g.membershipType === "dynamic" ? `Dynamic: ${FIELD[g.dynamicFilter!.field]} equals ${lab.schools.find((s) => s.id === g.dynamicFilter!.value)?.name ?? g.dynamicFilter!.value}` : "Assigned"}</dd>
          {provider === "entra" && <><dt>Can hold roles</dt><dd>{g.roleAssignable ? "Yes. Only privileged administrators and owners can change it." : "No"}</dd></>}{roles.length > 0 && <><dt>Roles given to members</dt><dd>{roles.join(", ")}</dd></>}</dl>
          {!access.allowed && <p><Tag tone="warn">This persona cannot change this group</Tag></p>}</Section>
        <Tabs tabs={[["members", "Members"], ["owners", "Owners"], ["audit", "Audit"]]} />
        {tab === "members" && people("member", memberIds(lab, g))}
        {tab === "owners" && people("owner", g.ownerAccountIds)}
        {tab === "audit" && <Gate provider={provider} permission={provider === "entra" ? "audit:read" : "logs:read"}><AuditTable caption="Changes to this group" rows={auditRows(lab, provider).filter((r) => r.targets.includes(g.id))} /></Gate>}
        <About sources={provider === "entra" ? ["MS-GROUP", "MS-ROLEGROUP", "MS-PIM-G"] : ["G-ROLES"]}><p>{provider === "entra" ? "Real dynamic rules support many attributes and operators. The lab supports one attribute with equals. Groups inside groups are not modelled." : "Google groups also have a manager role between member and owner. The lab models members and owners only."}</p></About>
      </Gate>
    </Page>
  );
}
