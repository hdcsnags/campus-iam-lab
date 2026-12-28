import { useState } from "react";
import { useLab } from "../app/store";
import { eligibleRecord } from "../domain/entra/handlers";
import { actorAccount, can, isLive } from "../domain/permissions";
import { personaById } from "../domain/personas";
import type { ActivationRequest } from "../domain/contracts";
import { About, AccountField, ActionButton, Check, DataTable, Field, Page, QuickButton, ReasonField, Section, SelectField, str, Tabs, Tag, TextField, Time, usePersona, useResolveLogin, useTab } from "../ui/kit";
import { AuditTable, auditRows } from "../ui/records";

const STATE: Record<ActivationRequest["state"], [("good" | "bad" | "warn" | "idle"), string]> = { pending: ["warn", "Waiting for approval"], activated: ["good", "Approved and activated"], denied: ["bad", "Denied"], cancelled: ["idle", "Cancelled"], expired: ["idle", "Expired"] };

export function Pim() {
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const tab = useTab("mine");
  const me = actorAccount(lab, persona, "entra");
  const items = [
    ...lab.assignments.filter((a) => a.provider === "entra" && a.principalType === "account").map((a) => ({ ...a, targetType: "role" as const, accountId: a.principalId, targetId: a.roleId, label: lab.roles.find((r) => r.id === a.roleId)?.name ?? a.roleId, what: "Directory role" })),
    ...lab.pimMemberships.map((m) => ({ ...m, targetType: "group" as const, targetId: m.groupId, label: lab.groups.find((g) => g.id === m.groupId)?.name ?? m.groupId, what: "Group membership" })),
  ];
  const live = items.filter((i) => isLive(i, lab.now));
  const mine = live.filter((i) => i.accountId === me?.id);
  const eligible = mine.filter((i) => i.kind === "eligible");
  const active = mine.filter((i) => i.kind === "active");
  const waiting = lab.requests.filter((r) => r.state === "pending");
  const approver = can(lab, persona, "entra", "pim:approve").allowed;
  const admin = can(lab, persona, "entra", "pim:assign").allowed;
  const what = (r: ActivationRequest) => eligibleRecord(lab, r.targetType, r.eligibleAssignmentId)?.label ?? "Ended assignment";
  const policyOf = (id: string) => lab.pimPolicies.find((p) => p.targetId === id) ?? { maxMinutes: 480, requireApproval: false, requireMfa: true, requireJustification: true };

  return (
    <Page title="Privileged access" area="entra" intro="Privileged Identity Management. Eligible access does nothing until you activate it, and it ends on its own.">
      <Tabs tabs={[["mine", "My access"], ["requests", "My requests"], ["approve", `Approvals (${waiting.length})`], ["assign", "Assignments"], ["history", "History"]]} />
      {tab === "mine" && (
        <>
          <Section title="Eligible"><DataTable caption="Access this persona can request" rows={eligible} rowKey={(i) => i.id} empty="This persona has no eligible assignments." columns={[
            { head: "Access", cell: (i) => i.label }, { head: "Type", cell: (i) => i.what }, { head: "Approval", cell: (i) => (policyOf(i.targetId).requireApproval ? "Required" : "Not required") }, { head: "Longest activation", cell: (i) => `${policyOf(i.targetId).maxMinutes / 60} hours` }, { head: "Eligible until", cell: (i) => (i.endsAt ? <Time at={i.endsAt} /> : "No end date") },
            { head: "Action", cell: (i) => (active.some((x) => x.activationOf === i.id) ? <Tag tone="good">Active</Tag> : waiting.some((r) => r.eligibleAssignmentId === i.id) ? <Tag tone="warn">Requested</Tag> : <Activate item={i} policy={policyOf(i.targetId)} />) }]} /></Section>
          <Section title="Active"><DataTable caption="Access in effect now" rows={active} rowKey={(i) => i.id} empty="Nothing is active." columns={[
            { head: "Access", cell: (i) => i.label }, { head: "Type", cell: (i) => i.what }, { head: "Source", cell: (i) => (i.activationOf ? "Activated" : "Standing assignment") }, { head: "Ends", cell: (i) => (i.endsAt ? <Time at={i.endsAt} /> : "No end date") },
            { head: "Action", cell: (i) => i.activationOf && <QuickButton action={{ type: "pim.deactivate", targetType: i.targetType, activationId: i.id }}>Deactivate<span className="sr"> {i.label}</span></QuickButton> }]} /></Section>
        </>
      )}
      {tab === "requests" && <DataTable caption="Requests made by this persona" rows={lab.requests.filter((r) => r.requesterId === persona).reverse()} rowKey={(r) => r.id} empty="No requests yet." columns={[
        { head: "Access", cell: what }, { head: "Requested", cell: (r) => <Time at={r.requestedAt} /> }, { head: "Minutes", num: true, cell: (r) => r.requestedMinutes }, { head: "Justification", cell: (r) => r.justification }, { head: "State", cell: (r) => <Tag tone={STATE[r.state][0]}>{r.state === "activated" && !r.approverId ? "Activated" : STATE[r.state][1]}</Tag> },
        { head: "Action", cell: (r) => r.state === "pending" && <QuickButton action={{ type: "pim.cancel", requestId: r.id }}>Cancel request</QuickButton> }]} />}
      {tab === "approve" && (
        <>{!approver && <p className="note">This persona is not an approver. Dana Whitfield and the instructor are. Nobody can approve their own request.</p>}
          <DataTable caption="Requests waiting for a decision" rows={waiting} rowKey={(r) => r.id} empty="Nothing is waiting for approval." columns={[
            { head: "Requester", cell: (r) => personaById(r.requesterId)?.name }, { head: "Access", cell: what }, { head: "Minutes", num: true, cell: (r) => r.requestedMinutes }, { head: "Justification", cell: (r) => r.justification },
            { head: "Action", cell: (r) => <div className="row">{([true, false] as const).map((approve) => <ActionButton key={String(approve)} small label={approve ? "Approve" : "Deny"} title={`${approve ? "Approve" : "Deny"} ${what(r)} for ${personaById(r.requesterId)?.name}?`} danger={!approve} build={(d) => ({ type: "pim.decide", requestId: r.id, approve, reason: str(d, "reason") })}><p>Justification given: {r.justification}</p><ReasonField /></ActionButton>)}</div> }]} /></>
      )}
      {tab === "assign" && (
        <Section title="Assignments" actions={<Assign />}>
          {!admin && <p className="note">Only a Privileged Role Administrator or the instructor can add or remove assignments.</p>}
          <DataTable caption={`${live.length} current assignments`} rows={live} rowKey={(i) => i.id} columns={[
            { head: "Person", cell: (i) => lab.accounts.find((a) => a.id === i.accountId)?.displayName }, { head: "Access", cell: (i) => i.label }, { head: "Type", cell: (i) => i.what }, { head: "State", cell: (i) => <Tag tone={i.kind === "active" ? "good" : "idle"}>{i.kind === "active" ? "Active" : "Eligible"}</Tag> },
            { head: "Ends", cell: (i) => (i.endsAt ? <Time at={i.endsAt} /> : "No end date") },
            { head: "Action", cell: (i) => !i.activationOf && <ActionButton small label="Remove" title={`Remove ${i.label}?`} submit="Remove assignment" danger build={(d) => ({ type: "pim.revokeAssignment", targetType: i.targetType, assignmentId: i.id, reason: str(d, "reason") })}><p>Any activation that depends on it ends too.</p><ReasonField /></ActionButton> }]} />
        </Section>
      )}
      {tab === "history" && <AuditTable caption="Privileged access history" rows={auditRows(lab, "entra").filter((r) => /activation|assign|deactivate|eligib/i.test(r.action))} />}
      <About sources={["MS-PIM", "MS-PIM-A", "MS-PIM-G", "MS-ROLEGROUP"]}><p>As in the product, approval starts the activation, a request lapses after 24 hours, and an activation cannot be ended in its first five minutes. The lab adds a simulated MFA step that never asks for a code. It covers Entra roles and group membership, not Azure resource roles.</p></About>
    </Page>
  );
}

function Activate({ item, policy }: { item: { id: string; label: string; targetType: "role" | "group" }; policy: { maxMinutes: number; requireApproval: boolean } }) {
  const options = [30, 60, 120, 240, 480].filter((m) => m <= policy.maxMinutes).map((m) => [String(m), m < 60 ? `${m} minutes` : `${m / 60} ${m === 60 ? "hour" : "hours"}`] as const);
  return (
    <ActionButton small primary label="Activate" title={`Activate ${item.label}`} submit={policy.requireApproval ? "Request activation" : "Activate"}
      build={(d) => ({ type: "pim.request", targetType: item.targetType, eligibleId: item.id, justification: str(d, "justification"), minutes: Number(str(d, "minutes")), mfaAcknowledged: d.get("mfa") === "on" })}>
      <SelectField label="Duration" name="minutes" defaultValue="60" options={options} hint="Choose the shortest time that covers the task." />
      <Field label="Justification" hint="Name the ticket and the task.">{(p) => <textarea {...p} name="justification" maxLength={500} />}</Field>
      <Check name="mfa" label="Complete simulated MFA. No code is needed." />
      {policy.requireApproval && <p className="note">Another person must approve this before it becomes active.</p>}
    </ActionButton>
  );
}

function Assign() {
  const lab = useLab((s) => s.lab);
  const resolve = useResolveLogin("entra");
  const [type, setType] = useState<"role" | "group">("role");
  const targets = type === "role" ? lab.roles.filter((r) => r.provider === "entra" && r.id !== "r-lab-instructor") : lab.groups.filter((g) => g.provider === "entra" && g.membershipType === "assigned");
  return (
    <ActionButton small label="Add assignment" build={(d) => ({ type: "pim.assign", targetType: type, targetId: str(d, "target"), accountId: resolve(str(d, "login")), kind: str(d, "kind") as "eligible" | "active", ...(str(d, "days") ? { durationDays: Number(str(d, "days")) } : {}), reason: str(d, "reason") })}>
      <div className="grid2"><SelectField label="Assign" value={type} onChange={(e) => setType(e.target.value as "role" | "group")} options={[["role", "Directory role"], ["group", "Group membership"]]} /><SelectField label={type === "role" ? "Role" : "Group"} name="target" options={targets.map((t) => [t.id, t.name])} /></div>
      <AccountField provider="entra" label="Person" name="login" />
      <div className="grid2"><SelectField label="Assignment type" name="kind" options={[["eligible", "Eligible"], ["active", "Active"]]} hint="Eligible is the safer choice." /><TextField label="Ends after (days)" name="days" type="number" min={1} max={365} defaultValue={90} hint="Leave empty for no end date." /></div>
      <ReasonField />
    </ActionButton>
  );
}
