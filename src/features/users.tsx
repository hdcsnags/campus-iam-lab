import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../app/store";
import type { Account, LabState, Provider } from "../domain/contracts";
import { DOMAINS } from "../domain/directory";
import { can, effectiveRoles, isLive, memberIds, type Permission } from "../domain/permissions";
import { ms } from "../domain/time";
import { About, ActionButton, Check, DataTable, Gate, Page, QuickButton, ReasonField, Section, SelectField, str, Tabs, Tag, TextField, Time, usePersona, useTab } from "../ui/kit";
import { AuditTable, auditRows, EventDialog, eventName, outcomeTag, PROVIDER_NAME } from "../ui/records";
import type { EventRow } from "../domain/contracts";

export const DEPARTMENTS = ["Science", "Mathematics", "English", "Library", "School Office", "Administration", "Finance", "IT Services", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"].map((d) => [d, d] as const);
const PLATFORM = { entra: "Microsoft Entra", google: "Google Workspace" };
export const ouPath = (lab: LabState, id?: string): string => {
  const parts: string[] = [];
  for (let o = lab.orgUnits.find((x) => x.id === id); o && parts.length < 20; o = lab.orgUnits.find((x) => x.id === o!.parentId)) parts.unshift(o.name);
  return parts.join(" / ");
};
const schoolName = (lab: LabState, id: string) => lab.schools.find((s) => s.id === id)?.name ?? id;
const status = (a: Account) => <Tag tone={a.enabled ? "good" : "bad"}>{a.enabled ? "Active" : a.provider === "entra" ? "Sign-in blocked" : "Suspended"}</Tag>;

export function Users({ provider }: { provider: Provider }) {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [f, setF] = useState({ q: "", school: "", kind: "", state: "" });
  const q = f.q.trim().toLowerCase();
  const rows = lab.accounts.filter((a) => a.provider === provider && (!q || a.displayName.toLowerCase().includes(q) || a.login.includes(q)) && (!f.school || a.schoolId === f.school) && (!f.kind || a.kind === f.kind) && (!f.state || String(a.enabled) === f.state));
  return (
    <Page title="Users" area={provider} intro={`${PLATFORM[provider]} accounts. The same person has a separate account on the other platform.`} actions={
      <ActionButton label="New user" title={`New ${PROVIDER_NAME[provider]} user`} submit="Create user" primary wide onDone={(id) => go(`/${provider}/users/${String(id)}`)}
        build={(d) => ({ type: "account.create", provider, displayName: str(d, "displayName"), login: str(d, "login"), kind: str(d, "kind") as Account["kind"], schoolId: str(d, "schoolId"), department: str(d, "department"), jobTitle: str(d, "jobTitle"), ...(provider === "google" ? { ouId: str(d, "ouId") } : {}) })}>
        <div className="grid2">
          <TextField label="Display name" name="displayName" required />
          <TextField label="Login" name="login" required hint={`Staff: first.last@${DOMAINS.staff}. Students: first.last@${DOMAINS.student}.`} />
          <SelectField label="Account type" name="kind" options={[["staff", "Staff"], ["student", "Student"]]} />
          <SelectField label="School" name="schoolId" options={lab.schools.map((s) => [s.id, s.name])} />
          <SelectField label="Department or grade" name="department" options={DEPARTMENTS} />
          <TextField label="Job title" name="jobTitle" hint="Leave empty for students." />
          {provider === "google" && <SelectField label="Organizational unit" name="ouId" options={lab.orgUnits.filter((o) => o.parentId).map((o) => [o.id, ouPath(lab, o.id)])} />}
        </div>
        <p className="muted">The lab never asks for or shows a password. The new user sets one at first sign-in.</p>
      </ActionButton>}>
      <Gate provider={provider} permission="directory:read">
        <div className="filters" role="search">
          <TextField label="Name or login" name="q" type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <SelectField label="School" value={f.school} options={[["", "All schools"], ...lab.schools.map((s) => [s.id, s.name] as const)]} onChange={(e) => setF({ ...f, school: e.target.value })} />
          <SelectField label="Type" value={f.kind} options={[["", "Staff and students"], ["staff", "Staff"], ["student", "Students"]]} onChange={(e) => setF({ ...f, kind: e.target.value })} />
          <SelectField label="Status" value={f.state} options={[["", "Any status"], ["true", "Active"], ["false", provider === "entra" ? "Sign-in blocked" : "Suspended"]]} onChange={(e) => setF({ ...f, state: e.target.value })} />
        </div>
        <DataTable key={JSON.stringify(f)} caption={`${rows.length} ${rows.length === 1 ? "user" : "users"}`} rows={rows} rowKey={(a) => a.id} empty="No user matches. Clear a filter or check the spelling." columns={[
          { head: "Name", cell: (a) => <Link to={`/${provider}/users/${a.id}`}>{a.displayName}</Link> }, { head: "Login", cell: (a) => a.login },
          { head: "School", cell: (a) => schoolName(lab, a.schoolId) }, { head: "Department or grade", cell: (a) => a.department }, { head: "Status", cell: status },
        ]} />
      </Gate>
    </Page>
  );
}

type Tab = [string, string];
export function UserDetail({ provider }: { provider: Provider }) {
  const { id = "" } = useParams();
  const lab = useLab((s) => s.lab);
  const tab = useTab("overview");
  const a = lab.accounts.find((x) => x.id === id && x.provider === provider);
  if (!a) return <Page title="User not found" area={provider} crumbs={[["Users", `/${provider}/users`]]}><p>No {PROVIDER_NAME[provider]} account has this ID in the current workspace.</p></Page>;
  const other = lab.accounts.find((x) => x.personId === a.personId && x.provider !== provider);
  const tabs: Tab[] = [["overview", "Overview"], ["security", "Security"], ["groups", provider === "entra" ? "Groups and roles" : "Groups"], ["activity", "Sign-in activity"], ["audit", "Audit"]];
  return (
    <Page title={a.displayName} area={provider} crumbs={[["Users", `/${provider}/users`]]} intro={a.login}
      actions={other && <Link className="btn" to={`/${other.provider}/users/${other.id}`}>Open {PROVIDER_NAME[other.provider]} account</Link>}>
      <Gate provider={provider} permission="directory:read">
        <Tabs tabs={tabs} />
        {tab === "overview" && <Overview a={a} />}
        {tab === "security" && <Security a={a} />}
        {tab === "groups" && <Access a={a} />}
        {tab === "activity" && <SignInActivity a={a} />}
        {tab === "audit" && <Gate provider={provider} permission={provider === "entra" ? "audit:read" : "logs:read"}><AuditTable caption="Changes to this account" rows={auditRows(lab, provider).filter((r) => r.targets.includes(a.id))} /></Gate>}
        <About sources={provider === "entra" ? ["MS-ROLE", "MS-RESET", "MS-REVOKE", "MS-TOKEN"] : ["G-USERSEC", "G-RESET", "G-OAUTHPW", "G-SUSPEND", "G-OU"]}>
          <p>{provider === "entra"
            ? "A password reset in the Entra admin center ends sessions that began with a password. The lab models that, plus a separate revoke action. It does not model deleting users, licences or changes to authentication methods."
            : "In Workspace, a password reset signs the user out of browser sessions and stops apps with mail access. Suspending also resets sign-in cookies. The lab assumes other app sessions continue after a suspension, because the documentation does not say."}</p>
        </About>
      </Gate>
    </Page>
  );
}

function Overview({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  return (
    <Section title="Properties" actions={
      <><ActionButton label="Edit" title={`Edit ${a.displayName}`} submit="Save" small build={(d) => ({ type: "account.update", accountId: a.id, changes: { displayName: str(d, "displayName"), schoolId: str(d, "schoolId"), department: str(d, "department"), jobTitle: str(d, "jobTitle") } })}>
        <TextField label="Display name" name="displayName" defaultValue={a.displayName} required /><SelectField label="School" name="schoolId" defaultValue={a.schoolId} options={lab.schools.map((s) => [s.id, s.name])} />
        <SelectField label="Department or grade" name="department" defaultValue={a.department} options={DEPARTMENTS} /><TextField label="Job title" name="jobTitle" defaultValue={a.jobTitle} />
      </ActionButton>
      {a.provider === "google" && <ActionButton label="Move" title={`Move ${a.displayName}`} submit="Move user" small build={(d) => ({ type: "account.moveOu", accountId: a.id, ouId: str(d, "ouId") })}>
        <SelectField label="New organizational unit" name="ouId" defaultValue={a.ouId} options={lab.orgUnits.filter((o) => o.parentId).map((o) => [o.id, ouPath(lab, o.id)])} hint="The user receives the settings of the new unit." /></ActionButton>}</>}>
      <dl className="facts">
        <dt>Status</dt><dd>{status(a)}</dd><dt>Account type</dt><dd>{a.kind === "staff" ? "Staff" : "Student"}</dd><dt>School</dt><dd>{schoolName(lab, a.schoolId)}</dd><dt>Department or grade</dt><dd>{a.department}</dd>
        {a.jobTitle && <><dt>Job title</dt><dd>{a.jobTitle}</dd></>}{a.ouId && <><dt>Organizational unit</dt><dd>{ouPath(lab, a.ouId)}</dd></>}
        <dt>Licences</dt><dd>{a.licenses.join(", ") || "None"}</dd><dt>Created</dt><dd><Time at={a.createdAt} /></dd>
      </dl>
    </Section>
  );
}

const METHODS = { password: "Password", totp: "Authenticator code", securityKey: "Security key", passkey: "Passkey", push: "Authenticator approval" };
const KINDS = { entraRefresh: "Refresh session", entraAccess: "Access token", googleCookie: "Sign-in cookie", appIndependent: "App-owned session" };

function Security({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const entra = a.provider === "entra";
  const sessions = lab.sessions.filter((s) => s.accountId === a.id);
  const grants = lab.grants.filter((g) => g.accountId === a.id);
  const on = { accountId: a.id };
  return (
    <>
      <Section title="Actions">
        <ul className="actions-list">
          <ActionRow a={a} permission="users:resetPassword" title="Reset password" text={entra ? "Ends sessions that began with the password. Passkey sessions, access tokens and app sessions continue." : "Ends browser sessions and mail access for apps. Other approved apps keep their access."}>
            <ActionButton label="Reset password" title={`Reset password for ${a.displayName}?`} submit="Reset password" danger build={(d) => ({ type: "account.resetPassword", ...on, mustChange: d.get("mustChange") === "on", reason: str(d, "reason") })}>
              <p>{a.login}</p><p className="muted">No password is created or shown. The lab only records that a reset happened.</p><Check name="mustChange" defaultChecked label="Require a new password at next sign-in" /><ReasonField /></ActionButton>
          </ActionRow>
          {entra ? (
            <ActionRow a={a} permission="users:revokeSessions" title="Revoke sessions" text="Ends every refresh session. Access tokens work until they expire, and apps control their own sessions.">
              <ActionButton label="Revoke sessions" title={`Revoke sessions for ${a.displayName}?`} submit="Revoke sessions" danger build={(d) => ({ type: "account.revokeSessions", ...on, reason: str(d, "reason") })}><p>{a.login}</p><p>The user must sign in again on every device.</p><ReasonField /></ActionButton>
            </ActionRow>
          ) : (
            <ActionRow a={a} permission="google:resetCookies" title="Reset sign-in cookies" text="Signs the user out of browsers. Approved apps keep their access.">
              <ActionButton label="Reset cookies" title={`Reset sign-in cookies for ${a.displayName}?`} submit="Reset cookies" danger build={(d) => ({ type: "account.resetCookies", ...on, reason: str(d, "reason") })}><p>{a.login}</p><ReasonField /></ActionButton>
            </ActionRow>
          )}
          <ActionRow a={a} permission="users:setEnabled" title={a.enabled ? (entra ? "Block sign-in" : "Suspend user") : entra ? "Allow sign-in" : "Restore user"} text={entra ? "Stops new sign-ins only. Existing sessions are separate." : "Stops new sign-ins and resets cookies. The user's data is kept."}>
            <ActionButton label={a.enabled ? (entra ? "Block sign-in" : "Suspend") : entra ? "Allow sign-in" : "Restore"} title={`${a.enabled ? (entra ? "Block sign-in for" : "Suspend") : entra ? "Allow sign-in for" : "Restore"} ${a.displayName}?`} danger={a.enabled} build={(d) => ({ type: "account.setEnabled", ...on, enabled: !a.enabled, reason: str(d, "reason") })}>
              <p>{a.login}</p>{a.enabled && <p>The user cannot start work again until someone reverses this.</p>}<ReasonField /></ActionButton>
          </ActionRow>
          <li><div><h3>Test sign-in</h3><p>Simulates the user's next connection and adds the result to the logs. It changes nothing on the account.</p></div><QuickButton action={{ type: "account.testSignIn", ...on }} small={false}>Test sign-in</QuickButton></li>
        </ul>
      </Section>
      <Section title="Sessions">
        <DataTable caption="Sessions known to the lab" rows={sessions} rowKey={(s) => s.id} empty="This account has no sessions." columns={[
          { head: "Session", cell: (s) => s.label }, { head: "Type", cell: (s) => KINDS[s.kind] }, { head: "Issued", cell: (s) => <Time at={s.issuedAt} /> }, { head: "Expires", cell: (s) => <Time at={s.expiresAt} /> },
          { head: "Status", cell: (s) => (s.revokedAt ? <Tag tone="idle">Ended</Tag> : ms(s.expiresAt) <= ms(lab.now) ? <Tag tone="idle">Expired</Tag> : <Tag tone="warn">Still usable</Tag>) },
        ]} />
      </Section>
      {!entra && (
        <Section title="Connected applications">
          <DataTable caption="Apps this user approved" rows={grants} rowKey={(g) => g.id} empty="The user has not approved any apps." columns={[
            { head: "App", cell: (g) => <><strong>{g.appName}</strong><div className="muted">{g.publisher}, {g.verified ? "verified" : "not verified"}</div></> }, { head: "Access", cell: (g) => g.scopes.map((s) => <div key={s} className="mono">{s}</div>) },
            { head: "Approved", cell: (g) => <Time at={g.grantedAt} /> }, { head: "Status", cell: (g) => <Tag tone={g.revokedAt ? "idle" : "good"}>{g.revokedAt ? "Revoked" : "Has access"}</Tag> },
            { head: "Action", cell: (g) => !g.revokedAt && <ActionButton label="Revoke" title={`Revoke ${g.appName}?`} submit="Revoke access" danger small build={(d) => ({ type: "grant.revoke", grantId: g.id, reason: str(d, "reason") })}><p>{g.appName} loses access to {a.displayName}'s data. Other apps are not affected.</p><ReasonField /></ActionButton> },
          ]} />
        </Section>
      )}
      <Section title="Account security"><dl className="facts">
        <dt>Authentication methods</dt><dd>{a.authMethods.map((m) => METHODS[m]).join(", ")}</dd><dt>Last password reset</dt><dd>{a.passwordResetAt ? <Time at={a.passwordResetAt} /> : "None recorded"}</dd>
        <dt>Must change password</dt><dd>{a.mustChangePassword ? "Yes, at next sign-in" : "No"}</dd><dt>{entra ? "Sessions revoked" : "Cookies reset"}</dt><dd>{(entra ? a.sessionRevocationAt : a.cookieResetAt) ? <Time at={(entra ? a.sessionRevocationAt : a.cookieResetAt)!} /> : "None recorded"}</dd>
      </dl></Section>
    </>
  );
}

function ActionRow({ a, permission, title, text, children }: { a: Account; permission: Permission; title: string; text: string; children: ReactNode }) {
  const lab = useLab((s) => s.lab);
  const d = can(lab, usePersona(), a.provider, permission, a);
  return <li><div><h3>{title}</h3><p>{text}</p>{!d.allowed && <p><Tag tone="warn">Not available to this persona right now</Tag></p>}</div>{children}</li>;
}

function Access({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const groups = lab.groups.filter((g) => g.provider === a.provider && memberIds(lab, g).includes(a.id));
  const owned = lab.groups.filter((g) => g.ownerAccountIds.includes(a.id));
  const roles = effectiveRoles(lab, a.id);
  const eligible = lab.assignments.filter((x) => x.kind === "eligible" && x.principalId === a.id && isLive(x, lab.now));
  return (
    <>
      <Section title="Member of"><DataTable caption={`${groups.length} ${groups.length === 1 ? "group" : "groups"}`} rows={groups} rowKey={(g) => g.id} empty="No group memberships." columns={[
        { head: "Group", cell: (g) => <Link to={`/${a.provider}/groups/${g.id}`}>{g.name}</Link> }, { head: "Membership", cell: (g) => (g.membershipType === "dynamic" ? "Dynamic, by rule" : g.memberAccountIds.includes(a.id) ? "Assigned" : "Temporary, through PIM") }]} />
        {owned.length > 0 && <p>Owner of: {owned.map((g, i) => <span key={g.id}>{i > 0 && ", "}<Link to={`/${a.provider}/groups/${g.id}`}>{g.name}</Link></span>)}</p>}</Section>
      <Section title="Administrative roles"><DataTable caption="Roles in effect now" rows={roles} rowKey={(r) => r.assignment.id} empty="No active administrative roles." columns={[
        { head: "Role", cell: (r) => r.role.name }, { head: "Source", cell: (r) => (r.via === "group" ? `Group: ${r.group!.name}` : r.assignment.activationOf ? "Activated through PIM" : "Direct assignment") },
        { head: "Scope", cell: (r) => (r.assignment.scopeId ? ouPath(lab, r.assignment.scopeId) : "Whole organization") }, { head: "Ends", cell: (r) => (r.endsAt ? <Time at={r.endsAt} /> : "No end date") }]} />
        {eligible.length > 0 && <p>Eligible but not active: {eligible.map((e) => lab.roles.find((r) => r.id === e.roleId)?.name).join(", ")}</p>}</Section>
    </>
  );
}

function SignInActivity({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  const [open, setOpen] = useState<EventRow>();
  const rows = lab.events.filter((e) => e.accountId === a.id && (e.source === "signin" || e.source === "login")).reverse();
  return (
    <Gate provider={a.provider} permission={a.provider === "entra" ? "signin:read" : "logs:read"}>
      <DataTable caption={`${rows.length} sign-in events`} rows={rows} rowKey={(e) => e.id} empty="No sign-ins in the last 14 simulated days." columns={[
        { head: "Event", cell: (e) => <button className="link" onClick={() => setOpen(e)}>{eventName(e.action)}</button> }, { head: "Time", cell: (e) => <Time at={e.time} /> }, { head: "Result", cell: (e) => outcomeTag(e.outcome) },
        { head: "IP address", cell: (e) => <span className="mono">{e.ip}</span> }, { head: "Client", cell: (e) => [e.browser, e.os].filter(Boolean).join(", ") }]} />
      {open && <EventDialog event={open} onClose={() => setOpen(undefined)} />}
    </Gate>
  );
}
