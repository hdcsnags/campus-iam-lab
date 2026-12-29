import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { ActivationRequest } from "../../domain/contracts";
import { eligibleRecord } from "../../domain/entra/handlers";
import { actorAccount, can, isLive } from "../../domain/permissions";
import { personaById } from "../../domain/personas";
import { Blade, Cmd, Grid, Pivot, useAct, type IconName, type SideGroup } from "../../ui/console";
import { About, Dialog, ErrorNote, Field, QuickButton, SelectField, TextField, Time, usePersona, useTab } from "../../ui/kit";
import { AuditTable, auditRows } from "../../ui/records";
import { PickPane } from "./users";

const STATE: Record<ActivationRequest["state"], string> = { pending: "Pending approval", activated: "Provisioned", denied: "Denied", cancelled: "Canceled", expired: "Expired" };
type Item = { id: string; accountId: string; targetId: string; targetType: "role" | "group"; label: string; kind: "eligible" | "active"; startsAt: string; endsAt?: string; activationOf?: string; status: string };

export function Pim() {
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const asked = useTab("mine");
  // An address with an unknown tab still opens My roles.
  const tab = ["mine", "requests", "approve", "roles", "history"].includes(asked) ? asked : "mine";
  const [params] = useSearchParams();
  const kind = params.get("kind") === "groups" ? "group" : "role";
  const me = actorAccount(lab, persona, "entra");
  const items: Item[] = [
    ...lab.assignments.filter((a) => a.provider === "entra" && a.principalType === "account").map((a) => ({ ...a, targetType: "role" as const, accountId: a.principalId, targetId: a.roleId, label: lab.roles.find((r) => r.id === a.roleId)?.name ?? a.roleId })),
    ...lab.pimMemberships.map((m) => ({ ...m, targetType: "group" as const, targetId: m.groupId, label: lab.groups.find((g) => g.id === m.groupId)?.name ?? m.groupId })),
  ].filter((i) => i.targetType === kind);
  const k = kind === "group" ? "&kind=groups" : "";
  const main = (t: string, label: string, icon: IconName) => ({ label, icon, to: `/entra/pim?tab=${t}${k}`, current: tab === t });
  const area = kind === "group" ? "Groups" : "Microsoft Entra roles";
  const second = (title: string): SideGroup => ({ title, items: [{ label: "Microsoft Entra roles", icon: "shield", to: `/entra/pim?tab=${tab}`, current: kind === "role" }, { label: "Groups", icon: "users", to: `/entra/pim?tab=${tab}&kind=groups`, current: kind === "group" }, { label: "Azure resources", icon: "box" }] });
  const side: SideGroup[] = [{ title: "Tasks", items: [main("mine", "My roles", "user"), main("requests", "My requests", "list"), main("approve", "Approve requests", "shield"), { label: "Review access", icon: "list" }] }, { title: "Manage", items: [main("roles", "Assignments", "users"), main("history", "My audit history", "clock")] }, second(tab === "mine" ? "Activate" : "View"), { title: "Troubleshooting + Support", items: [{ label: "Troubleshoot", icon: "gear" }, { label: "New support request", icon: "help" }] }];
  const title = { mine: "My roles", requests: "My requests", approve: "Approve requests", roles: "Assignments", history: "My audit history" }[tab] ?? "My roles";
  return (
    <Blade title={title} section={area} subtitle={`Privileged Identity Management | ${title}`} crumbs={[["Home", "/entra"], ["Privileged Identity Management", "/entra/pim"]]} side={side}>
      {tab === "mine" && <Mine key={kind + persona} items={items.filter((i) => i.accountId === me?.id)} />}
      {tab === "requests" && <Grid label="My requests" rows={lab.requests.filter((r) => r.requesterId === persona && r.targetType === kind).reverse()} rowKey={(r) => r.id} empty="No requests" columns={[{ head: kind === "role" ? "Role" : "Group", cell: (r) => eligibleRecord(lab, r.targetType, r.eligibleAssignmentId)?.label ?? "Ended assignment" }, { head: "Request time", cell: (r) => <Time at={r.requestedAt} /> }, { head: "Reason", cell: (r) => r.justification }, { head: "Request status", cell: (r) => STATE[r.state] }, { head: "Action", cell: (r) => r.state === "pending" && <QuickButton action={{ type: "pim.cancel", requestId: r.id }}>Cancel</QuickButton> }]} />}
      {tab === "approve" && <Approve kind={kind} rows={lab.requests.filter((r) => r.state === "pending" && r.targetType === kind)} other={lab.requests.filter((r) => r.state === "pending" && r.targetType !== kind).length} />}
      {tab === "roles" && <Assignments items={items.filter((i) => isLive(i, lab.now))} kind={kind} />}
      {tab === "history" && <AuditTable caption="Privileged access history" rows={auditRows(lab, "entra").filter((r) => /activation|assign|deactivate|eligib/i.test(r.action))} />}
      <About sources={["MS-PIM", "MS-PIM-A", "MS-PIM-G", "MS-ROLEGROUP"]}><p>My roles, Activate and Approve requests follow Microsoft's published screenshots. The product puts Assignments under Manage, Microsoft Entra roles, Assignments. Approval starts the activation, a request lapses after 24 hours, and an activation cannot be ended in its first five minutes. The verification step never asks for a code here.</p></About>
    </Blade>
  );
}

function Mine({ items }: { items: Item[] }) {
  const lab = useLab((s) => s.lab);
  const [t, setT] = useState("eligible");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Item>();
  const live = items.filter((i) => isLive(i, lab.now));
  const active = live.filter((i) => i.kind === "active");
  const rows = (t === "eligible" ? live.filter((i) => i.kind === "eligible") : t === "active" ? active : items.filter((i) => !isLive(i, lab.now))).filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));
  const waiting = (i: Item) => lab.requests.some((r) => r.state === "pending" && r.eligibleAssignmentId === i.id);
  const word = items[0]?.targetType === "group" ? "Group" : "Role";
  return (
    <>
      <div className="cmds"><Cmd icon="refresh" label="Refresh" onClick={() => setQ("")} /><Cmd icon="box" label="Open in mobile" /><Cmd icon="help" label="Got feedback?" /></div>
      <Pivot label="Assignment state" value={t} onChange={setT} tabs={[["eligible", "Eligible assignments"], ["active", "Active assignments"], ["expired", "Expired assignments"]]} />
      <div className="pills"><TextField label={`Search by ${word.toLowerCase()}`} name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Grid label={`${t} assignments`} rows={rows} rowKey={(i) => i.id} empty="No results" columns={[
        { head: word, cell: (i) => i.label }, { head: "Scope", cell: (i) => (i.targetType === "role" ? "Directory" : "Member") }, { head: "Membership", cell: () => "Direct" }, ...(t === "active" ? [{ head: "State", cell: (i: Item) => (i.activationOf ? "Activated" : "Assigned") }] : []), { head: "End time", cell: (i) => (i.endsAt ? <Time at={i.endsAt} /> : "Permanent") },
        { head: "Action", cell: (i) => t === "eligible" ? (active.some((x) => x.activationOf === i.id) ? "Already active" : waiting(i) ? "Pending approval" : <button type="button" className="link" onClick={() => setOpen(i)}>Activate</button>) : t === "active" && i.activationOf ? <QuickButton action={{ type: "pim.deactivate", targetType: i.targetType, activationId: i.id }}>Deactivate</QuickButton> : null }]} />
      {open && <Activate item={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function Activate({ item, onClose }: { item: Item; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const policy = lab.pimPolicies.find((p) => p.targetId === item.targetId) ?? { maxMinutes: 480, requireApproval: false, requireMfa: true };
  const max = policy.maxMinutes / 60;
  const [hours, setHours] = useState(max);
  const [mfa, setMfa] = useState(false);
  const { act, error, busy } = useAct();
  const reason = (d: FormData) => String(d.get("reason") ?? "");
  return (
    <Dialog title={`Activate - ${item.label}`} variant="side" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "pim.request", targetType: item.targetType, eligibleId: item.id, justification: reason(new FormData(e.currentTarget)), minutes: Math.round(hours * 60), mfaAcknowledged: mfa }).then((r) => { if (r) onClose(); }); }}>
        {policy.requireMfa && (mfa ? <p className="verify done" role="status">Verification complete (simulated)</p> : <button type="button" className="verify" onClick={() => setMfa(true)}><span>Additional verification required. Click to continue</span><span aria-hidden="true">→</span></button>)}
        <Field label="Duration (hours)" hint={`Up to ${max} ${max === 1 ? "hour" : "hours"}. Choose the shortest time that covers the task.`}>{(p) => <span className="row"><input {...p} type="range" min={0.5} max={max} step={0.5} value={hours} onChange={(e) => setHours(Number(e.target.value))} /><output>{hours}</output></span>}</Field>
        <Field label="Reason (max 500 characters) *">{(p) => <textarea {...p} name="reason" maxLength={500} />}</Field>
        {policy.requireApproval && <p className="note">This activation needs approval from another person.</p>}
        <ErrorNote error={error} />
        <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || (policy.requireMfa && !mfa)} aria-describedby={policy.requireMfa && !mfa ? "pim-verify-first" : undefined}>Activate</button></div>
        {policy.requireMfa && !mfa && <p id="pim-verify-first" className="muted">Activate stays unavailable until you click the verification banner at the top of this pane.</p>}
      </form>
    </Dialog>
  );
}

function Approve({ rows, other, kind }: { rows: ActivationRequest[]; other: number; kind: "role" | "group" }) {
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const [picked, setPicked] = useState<string[]>([]);
  const [decide, setDecide] = useState<"approve" | "deny">();
  const { act, error, busy, clear } = useAct();
  const r = rows.find((x) => x.id === picked[0]);
  const what = (x: ActivationRequest) => eligibleRecord(lab, x.targetType, x.eligibleAssignmentId)?.label ?? "Ended assignment";
  const close = () => { setDecide(undefined); clear(); };
  return (
    <>
      <h2>Requests for role activations</h2>
      {!can(lab, persona, "entra", "pim:approve").allowed && <p className="note">This persona is not an approver. Dana Whitfield and the instructor are. Nobody can approve their own request.</p>}
      {other > 0 && <p className="note">{other} more waiting under {kind === "group" ? "Microsoft Entra roles" : "Groups"}. Use the menu on the left.</p>}
      <div className="row"><button type="button" className="btn" disabled={!r} onClick={() => setDecide("approve")}>Approve</button><button type="button" className="btn" disabled={!r} onClick={() => setDecide("deny")}>Deny</button><button type="button" className="btn primary" onClick={() => setPicked([])}>Refresh</button></div>
      <Grid label="Requests for role activations" rows={rows} rowKey={(x) => x.id} nameOfRow={(x) => `${what(x)} for ${personaById(x.requesterId)?.name}`} selected={picked} single onSelect={setPicked} empty="No requests pending approval" columns={[{ head: "Role", cell: what }, { head: "Requestor", cell: (x) => personaById(x.requesterId)?.name }, { head: "Request Time", cell: (x) => <Time at={x.requestedAt} /> }, { head: "Resource type", cell: (x) => (x.targetType === "role" ? "Directory" : "Group") }, { head: "Duration", cell: (x) => `${x.requestedMinutes / 60} h` }, { head: "Reason", cell: (x) => x.justification }]} />
      {decide && r && <Dialog title={decide === "approve" ? "Approve request" : "Deny request"} variant="side" onClose={close}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "pim.decide", requestId: r.id, approve: decide === "approve", reason: String(new FormData(e.currentTarget).get("reason") ?? "") }).then((x) => { if (x) { setPicked([]); close(); } }); }}><p>{what(r)} for {personaById(r.requesterId)?.name}</p><p>Reason given: {r.justification}</p><Field label="Justification *">{(p) => <textarea {...p} name="reason" maxLength={500} />}</Field><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={busy}>Confirm</button></div></form></Dialog>}
    </>
  );
}

function Assignments({ items, kind }: { items: Item[]; kind: "role" | "group" }) {
  const lab = useLab((s) => s.lab);
  const [t, setT] = useState("eligible");
  const [adding, setAdding] = useState(false);
  const remove = useAct();
  return (
    <>
      <div className="cmds"><Cmd icon="plus" label="Add assignments" onClick={() => setAdding(true)} /><Cmd icon="gear" label="Settings" /><Cmd icon="refresh" label="Refresh" onClick={remove.clear} /><Cmd icon="download" label="Export" /></div>
      <Pivot label="Assignment state" value={t} onChange={setT} tabs={[["eligible", "Eligible assignments"], ["active", "Active assignments"]]} /><ErrorNote error={remove.error} />
      <Grid key={t} label={`${t} assignments`} rows={items.filter((i) => i.kind === t)} rowKey={(i) => i.id} empty="No results" columns={[{ head: "Name", cell: (i) => lab.accounts.find((a) => a.id === i.accountId)?.displayName }, { head: kind === "role" ? "Role" : "Group", cell: (i) => i.label }, { head: "Membership", cell: () => "Direct" }, { head: "End time", cell: (i) => (i.endsAt ? <Time at={i.endsAt} /> : "Permanent") }, { head: "Action", cell: (i) => !i.activationOf && <button type="button" className="link" onClick={() => void remove.act({ type: "pim.revokeAssignment", targetType: i.targetType, assignmentId: i.id })}>Remove<span className="sr"> {i.label}</span></button> }]} />
      {adding && <AddAssignment kind={kind} onClose={() => setAdding(false)} />}
    </>
  );
}
function AddAssignment({ kind, onClose }: { kind: "role" | "group"; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const targets = kind === "role" ? lab.roles.filter((r) => r.provider === "entra" && r.id !== "r-lab-instructor") : lab.groups.filter((g) => g.provider === "entra" && g.membershipType === "assigned" && g.kind !== "distribution");
  const [v, setV] = useState({ step: "membership", target: targets[0]!.id, who: "", type: "eligible", permanent: false, days: 90 });
  const [pick, setPick] = useState(false);
  const { act, error, busy } = useAct();
  const person = lab.accounts.find((a) => a.id === v.who);
  return (
    <Dialog title="Add assignments" variant="side" onClose={onClose}>
      <div className="form"><Pivot label="Steps" value={v.step} onChange={(step) => setV({ ...v, step })} tabs={[["membership", "Membership"], ["setting", "Setting"]]} />
        {v.step === "membership" ? <><SelectField label={kind === "role" ? "Select role" : "Select group"} value={v.target} options={targets.map((r) => [r.id, r.name])} onChange={(e) => setV({ ...v, target: e.target.value })} /><div className="field"><span className="label">Select member(s) *</span><button type="button" className="link" onClick={() => setPick(true)}>{person?.displayName ?? "No member selected"}</button></div><div className="dialog-foot"><button type="button" className="btn primary" disabled={!person} onClick={() => setV({ ...v, step: "setting" })}>Next {">"}</button></div></>
          : <><fieldset><legend>Assignment type</legend>{[["eligible", "Eligible"], ["active", "Active"]].map(([k, l]) => <label className="radio" key={k}><input type="radio" name="atype" checked={v.type === k} onChange={() => setV({ ...v, type: k! })} />{l}</label>)}</fieldset>
            <label className="check"><input type="checkbox" checked={v.permanent} onChange={() => setV({ ...v, permanent: !v.permanent })} /><span>Permanently {v.type}</span></label>{!v.permanent && <TextField label="Assignment ends after (days)" name="days" type="number" min={1} max={365} value={v.days} hint="The product asks for start and end dates." onChange={(e) => setV({ ...v, days: Number(e.target.value) })} />}
            <ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn primary" disabled={busy || !person} onClick={() => void act({ type: "pim.assign", targetType: kind, targetId: v.target, accountId: v.who, kind: v.type as "eligible", ...(v.permanent ? {} : { durationDays: v.days }) }).then((r) => { if (r) onClose(); })}>Assign</button></div></>}
      </div>
      {pick && <PickPane title="Select a member" limit={1} options={lab.accounts.filter((a) => a.provider === "entra").map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => setPick(false)} onSelect={(ids) => { setV({ ...v, who: ids[0] ?? "" }); setPick(false); }} />}
    </Dialog>
  );
}
