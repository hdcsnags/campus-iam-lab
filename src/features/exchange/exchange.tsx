import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { Mailbox, MailMessage, MailRule } from "../../domain/contracts";
import { canManageGroup } from "../../domain/permissions";
import { Avatar, Blade, Cmd, Grid, Icon, Person, Pivot, useAct, useOff } from "../../ui/console";
import { About, Check, Dialog, ErrorNote, Field, Gate, SelectField, Tag, TextField, Time, usePersona } from "../../ui/kit";
import { EvidenceButton, nameOf } from "../../ui/records";
import { TENANT } from "../shared";
import { PickPane } from "../entra/users";

const HOME: [string, string][] = [["Home", "/exchange"]];
const Guard = ({ children }: { children: ReactNode }) => <Gate provider="entra" permission="exchange:read">{children}</Gate>;

export function ExchangeHome() {
  const lab = useLab((s) => s.lab);
  return (
    <Blade title="Home" subtitle={TENANT}><Guard>
      <div className="cards"><section className="card"><h2>Mailboxes</h2><p className="big">{lab.mailboxes.length}</p><Link to="/exchange/mailboxes">Manage mailboxes</Link></section><section className="card"><h2>Distribution lists</h2><p className="big">{lab.groups.filter((g) => g.kind === "distribution").length}</p><Link to="/exchange/groups">Manage groups</Link></section>
        <section className="card"><h2>Message trace</h2><p>Find out what happened to a message.</p><Link to="/exchange/message-trace">Open message trace</Link></section><section className="card"><h2>Mail flow rules</h2><p className="big">{lab.mailRules.filter((r) => r.enabled).length}</p><Link to="/exchange/rules">Manage rules</Link></section></div>
      <About sources={["MS-EAC"]}><p>Microsoft documents two addresses for this console: admin.exchange.microsoft.com and admin.cloud.microsoft/exchange. The left menu names follow its feature list. The cards here are simplified.</p></About></Guard></Blade>
  );
}

export function Mailboxes() {
  const lab = useLab((s) => s.lab);
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [add, setAdd] = useState(false);
  const w = q.trim().toLowerCase();
  const rows = lab.mailboxes.filter((m) => `${m.displayName} ${m.address}`.toLowerCase().includes(w) && (!type || m.kind === type));
  const open = lab.mailboxes.find((m) => m.id === params.get("open"));
  const show = (id?: string) => setParams(id ? { open: id } : {});
  return (
    <Blade title="Manage mailboxes" crumbs={HOME} commands={<><Cmd icon="plus" label="Add a shared mailbox" onClick={() => setAdd(true)} /><Cmd icon="mail" label="Mail flow settings" /><Cmd icon="download" label="Export mailboxes" /><Cmd icon="refresh" label="Refresh" onClick={() => { setQ(""); setType(""); }} /></>}>
      <Guard><p>Create and manage settings for user and shared mailboxes. Select a mailbox to open its details.</p>
        <div className="pills" role="search"><TextField label="Search" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><SelectField label="Filter" value={type} options={[["", "All mailboxes"], ["user", "User mailboxes"], ["shared", "Shared mailboxes"]]} onChange={(e) => setType(e.target.value)} /></div>
        <p className="found" role="status">{rows.length} {rows.length === 1 ? "item" : "items"}</p>
        <Grid key={q + type} label="Mailboxes" rows={rows} rowKey={(m) => m.id} empty="No mailboxes found" columns={[{ head: "Display name", cell: (m) => <button type="button" className="link" onClick={() => show(m.id)}>{m.displayName}</button> }, { head: "Email address", cell: (m) => m.address }, { head: "Recipient type", cell: (m) => (m.kind === "shared" ? "SharedMailbox" : "UserMailbox") }, { head: "Archive status", cell: () => "None" }]} />
        <About sources={["MS-EAC", "MS-EXO-SHARED", "MS-EXO-PERM", "MS-EXO-FWD"]}><p>Page names, tabs and setting names follow Microsoft's written steps. Few public screenshots of this list exist, so spacing and column order are approximate.</p></About></Guard>
      {add && <AddShared onClose={(id) => { setAdd(false); if (id) show(id); }} />}
      {open && <MailboxPane key={open.id} m={open} onClose={() => show()} />}
    </Blade>
  );
}

function AddShared({ onClose }: { onClose: (id?: string) => void }) {
  const { act, error, busy } = useAct();
  const [made, setMade] = useState<string>();
  return (
    <Dialog title="Add a shared mailbox" variant="side" onClose={() => onClose()}>
      {made ? <div className="stack"><div className="note good" role="status"><strong>Shared mailbox was created</strong>It may take a few minutes in the real product before you can add members.</div><h3>Next steps</h3><button type="button" className="link" onClick={() => onClose(made)}>Add users to this mailbox</button><div className="dialog-foot"><button type="button" className="btn primary" onClick={() => onClose()}>Done</button></div></div> : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void act({ type: "mailbox.createShared", displayName: String(d.get("name")), address: `${String(d.get("address"))}@${String(d.get("domain"))}` }).then((r) => { if (r) setMade(String(r.data)); }); }}>
          <p>Shared mailboxes let a group of people monitor and send email from a common address, like info@contoso.com.</p><TextField label="Display name *" name="name" required /><div className="grid2"><TextField label="Email address *" name="address" required /><SelectField label="Domain" name="domain" options={["staff.example.org", "students.example.org"].map((d) => [d, `@ ${d}`])} /></div>
          <ErrorNote error={error} /><div className="dialog-foot"><button className="btn primary" disabled={busy}>Create</button></div></form>)}
    </Dialog>
  );
}

const RIGHTS = [["sendAs", "Send as", "The delegate can send email from this mailbox. The message appears to come from the mailbox owner."], ["sendOnBehalf", "Send on behalf", "The delegate can send email on behalf of this mailbox. The From line shows that a delegate sent it."], ["fullAccess", "Read and manage (Full Access)", "The delegate can open this mailbox and act as its owner, but cannot send from it."]] as const;
type Sub = "forwarding" | "hide" | "replies" | (typeof RIGHTS)[number][0];
function MailboxPane({ m, onClose }: { m: Mailbox; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const off = useOff();
  const [tab, setTab] = useState("general");
  const [sub, setSub] = useState<Sub>();
  const row = (label: string, value: string, go?: () => void) => <li key={label}><div><h3>{label}</h3><p>{value}</p></div><button type="button" className="link" onClick={go ?? (() => off(label))}>{go ? label.startsWith("Manage") ? label : `Manage ${label.toLowerCase()}` : "Manage"}{!go && <span className="sr"> {label}</span>}</button></li>;
  const right = RIGHTS.find(([k]) => k === sub);
  return (
    <Dialog title={m.displayName} variant="side" onClose={onClose}>
      <div className="stack"><div className="person"><Avatar name={m.displayName} big /><span>{m.kind === "shared" ? "Shared mailbox" : "User mailbox"}<br />{m.address}</span></div>
        <Pivot label="Mailbox sections" value={tab} onChange={setTab} tabs={[["general", "General"], ["organization", "Organization"], ["delegation", "Delegation"], ["mailbox", "Mailbox"], ["others", "Others"]]} />
        {tab === "general" && <ul className="actions-list">{row("Hide from global address list (GAL)", m.hidden ? "Yes" : "No", () => setSub("hide"))}{row("Email addresses", m.address)}{row("Mailbox usage", "0% of 50 GB used")}{row("Email apps & mobile devices", "All enabled")}</ul>}
        {tab === "organization" && <OrganizationTab m={m} />}
        {tab === "delegation" && <ul className="actions-list">{RIGHTS.map(([k, label, text]) => <li key={k}><div><h3>{label} ({m[k].length})</h3><p>{text}</p><p>{m[k].map((i) => lab.accounts.find((a) => a.id === i)?.displayName).join(", ")}</p></div><button type="button" className="btn" onClick={() => setSub(k)}>Edit<span className="sr"> {label}</span></button></li>)}</ul>}
        {tab === "mailbox" && <ul className="actions-list"><li><div><h3>Mail flow settings</h3><p>Email forwarding: {m.forwarding ? `Enabled, to ${m.forwarding.to}` : "None"}</p></div><button type="button" className="link" onClick={() => setSub("forwarding")}>Manage email forwarding</button></li>{row("Message size restriction", "Sent 35 MB, received 36 MB")}{row("Message delivery restriction", "Accept messages from all senders")}{row("Mailbox policies", "Default policies")}</ul>}
        {tab === "others" && <ul className="actions-list">{row("Automatic replies", m.autoReply ? "On" : "Off", () => setSub("replies"))}{row("Custom attributes", "None")}{row("Recover deleted items", "")}{row("Litigation hold", "Off")}{row("Mailbox archive", "None")}{m.kind === "user" && row("Convert to shared mailbox", "")}{row("Recipient limit", "500")}{row("Mail tip", "None")}</ul>}
      </div>
      {right && <Delegates m={m} right={right[0]} label={right[1]} onClose={() => setSub(undefined)} />}
      {sub === "forwarding" && <Forwarding m={m} onClose={() => setSub(undefined)} />}
      {sub === "hide" && <HideFromGal m={m} onClose={() => setSub(undefined)} />}
      {sub === "replies" && <Replies m={m} onClose={() => setSub(undefined)} />}
    </Dialog>
  );
}
function OrganizationTab({ m }: { m: Mailbox }) {
  const a = useLab((s) => s.lab.accounts.find((x) => x.id === m.accountId));
  return a ? <dl className="facts"><dt>Title</dt><dd>{a.jobTitle || "None"}</dd><dt>Department</dt><dd>{a.department}</dd><dt>Account</dt><dd><Link to={`/entra/users/${a.id}`}>Open in Entra</Link></dd></dl> : <p>A shared mailbox has no person behind it.</p>;
}
function Delegates({ m, right, label, onClose }: { m: Mailbox; right: (typeof RIGHTS)[number][0]; label: string; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const { act, error, busy } = useAct();
  const [ids, setIds] = useState(m[right]);
  const [pick, setPick] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  return (
    <Dialog title={`Manage ${label === "Read and manage (Full Access)" ? "read and manage" : label.toLowerCase()} permissions`} variant="side" onClose={onClose}>
      <div className="stack"><div className="cmds"><Cmd icon="plus" label={right === "fullAccess" ? "Add permissions" : "Add members"} onClick={() => setPick(true)} /><Cmd icon="x" label="Remove" disabled={!sel.length} onClick={() => { setIds(ids.filter((i) => !sel.includes(i))); setSel([]); }} /></div>
        <Grid label={label} rows={ids} rowKey={(i) => i} nameOfRow={(i) => nameOf(lab, i)} selected={sel} onSelect={setSel} empty="No one has this permission." columns={[{ head: "Display name", cell: (i) => lab.accounts.find((a) => a.id === i)?.displayName }, { head: "Email address", cell: (i) => nameOf(lab, i) }]} />
        <ErrorNote error={error} />
        {confirm ? <div className="note warn"><strong>Save these permission changes?</strong><div className="row"><button type="button" className="btn primary" disabled={busy} onClick={() => void act({ type: "mailbox.setDelegates", mailboxId: m.id, right, accountIds: ids }).then((r) => { if (r) onClose(); else setConfirm(false); })}>Confirm</button><button type="button" className="btn" onClick={() => setConfirm(false)}>Cancel</button></div></div>
          : <div className="dialog-foot"><button type="button" className="btn primary" onClick={() => setConfirm(true)}>Save</button></div>}</div>
      {pick && <PickPane title="Add members" submit={`Add`} options={lab.accounts.filter((a) => a.provider === "entra" && a.id !== m.accountId && !ids.includes(a.id)).map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => setPick(false)} onSelect={(x) => { setIds([...ids, ...x]); setPick(false); }} />}
    </Dialog>
  );
}
const Switch = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) => <label className="switch"><input type="checkbox" role="switch" checked={checked} onChange={onChange} />{label}</label>;
function Forwarding({ m, onClose }: { m: Mailbox; onClose: () => void }) {
  const { act, error, busy } = useAct();
  const [v, setV] = useState({ on: !!m.forwarding, to: m.forwarding?.to ?? "", keep: m.forwarding?.keepCopy ?? true });
  return <Dialog title="Manage email forwarding" variant="side" onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "mailbox.setForwarding", mailboxId: m.id, forwarding: v.on ? { to: v.to, keepCopy: v.keep } : null }).then((r) => { if (r) onClose(); }); }}><p>Send mail sent to this mailbox to another address.</p><Switch label="Forward all emails sent to this mailbox" checked={v.on} onChange={() => setV({ ...v, on: !v.on })} />{v.on && <><TextField label="Forwarding address *" name="to" required value={v.to} hint="Internal or external. The product has separate boxes for each." onChange={(e) => setV({ ...v, to: e.target.value })} /><Check label="Deliver message to both forwarding address and mailbox" checked={v.keep} onChange={() => setV({ ...v, keep: !v.keep })} /></>}<ErrorNote error={error} /><div className="dialog-foot"><button className="btn primary" disabled={busy}>Save</button></div></form></Dialog>;
}
function HideFromGal({ m, onClose }: { m: Mailbox; onClose: () => void }) {
  const { act, error } = useAct();
  const [on, setOn] = useState(m.hidden);
  return <Dialog title="Manage hide from GAL" variant="side" onClose={onClose}><div className="form"><Switch label="Hide this mailbox from the global address list (GAL)" checked={on} onChange={() => setOn(!on)} /><ErrorNote error={error} /><div className="dialog-foot"><button type="button" className="btn primary" onClick={() => void act({ type: "mailbox.setHidden", mailboxId: m.id, hidden: on }).then((r) => { if (r) onClose(); })}>Save</button></div></div></Dialog>;
}
function Replies({ m, onClose }: { m: Mailbox; onClose: () => void }) {
  const { act, error } = useAct();
  const [on, setOn] = useState(!!m.autoReply);
  const [text, setText] = useState(m.autoReply);
  return <Dialog title="Manage automatic replies" variant="side" onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "mailbox.setAutoReply", mailboxId: m.id, text: on ? text : "" }).then((r) => { if (r) onClose(); }); }}><Switch label="Turn on automatic replies" checked={on} onChange={() => setOn(!on)} />{on && <Field label="Reply to senders">{(p) => <textarea {...p} required maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>}<ErrorNote error={error} /><div className="dialog-foot"><button className="btn primary">Save</button></div></form></Dialog>;
}

export function ExchangeGroups() {
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const [tab, setTab] = useState("distribution");
  const [q, setQ] = useState("");
  const [add, setAdd] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const rows = lab.groups.filter((g) => g.provider === "entra" && g.kind === (tab === "m365" ? "m365" : "distribution") && g.name.toLowerCase().includes(q.trim().toLowerCase()));
  const open = lab.groups.find((g) => g.id === openId);
  return (
    <Blade title="Groups" crumbs={HOME} commands={<><Cmd icon="plus" label="Add a group" onClick={() => setAdd(true)} /><Cmd icon="download" label="Export" /><Cmd icon="refresh" label="Refresh" onClick={() => setQ("")} /></>}>
      <Guard><Pivot label="Group type" value={tab} onChange={setTab} tabs={[["m365", "Microsoft 365"], ["distribution", "Distribution list"]]} />
        <div className="pills" role="search"><TextField label="Search" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Grid key={tab + q} label="Groups" rows={rows} rowKey={(g) => g.id} empty="No groups found" columns={[{ head: "Group name", cell: (g) => (g.kind === "distribution" ? <button type="button" className="link" onClick={() => setOpenId(g.id)}>{g.name}</button> : <Link to={`/entra/groups/${g.id}`}>{g.name}</Link>) }, { head: "Group email", cell: (g) => g.email ?? "" }, { head: "Members", num: true, cell: (g) => g.memberAccountIds.length }]} />
        <About sources={["MS-EXO-DL"]}><p>The wizard steps and tab names follow Microsoft's written steps. Dynamic distribution lists and mail-enabled security groups are not modelled.</p></About></Guard>
      {add && <AddList onClose={(id) => { setAdd(false); if (id) { setTab("distribution"); setOpenId(id); } }} />}
      {open && <ListPane id={open.id} canEdit={canManageGroup(lab, persona, open).allowed} onClose={() => setOpenId(undefined)} />}
    </Blade>
  );
}
const LIST_STEPS = ["Group type", "Basics", "Owners", "Members", "Settings", "Finish"];
const Steps = ({ names, at }: { names: string[]; at: number }) => <ol className="steps">{names.map((n, i) => <li key={n} aria-current={i === at ? "step" : undefined}>{n}</li>)}</ol>;
function AddList({ onClose }: { onClose: (id?: string) => void }) {
  const lab = useLab((s) => s.lab);
  const { act, error, busy } = useAct();
  const persona = usePersona();
  const me = lab.accounts.find((a) => a.personId === persona && a.provider === "entra");
  const [at, setAt] = useState(0);
  const [v, setV] = useState({ name: "", description: "", local: "", domain: "staff.example.org", members: [] as string[], join: "Closed" });
  const [pick, setPick] = useState(false);
  const create = async () => {
    const r = await act({ type: "group.create", provider: "entra", name: v.name, description: v.description, kind: "distribution", membershipType: "assigned", roleAssignable: false, email: `${v.local}@${v.domain}` });
    if (!r) return;
    for (const accountId of v.members) await act({ type: "group.addMember", groupId: String(r.data), accountId, as: "member" });
    onClose(String(r.data));
  };
  return (
    <Dialog title="Add a group" variant="wide" onClose={() => onClose()}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (at < 5) setAt(at + 1); else void create(); }}><Steps names={LIST_STEPS} at={at} />
        {at === 0 && <><h3>Choose a group type</h3><label className="radio"><input type="radio" name="t" checked readOnly />Distribution. Sends email to all members of the list.</label>{["Microsoft 365 (create it in Entra)", "Mail-enabled security (not in this lab)", "Dynamic distribution (not in this lab)"].map((l) => <label className="radio" key={l}><input type="radio" name="t" disabled />{l}</label>)}</>}
        {at === 1 && <><h3>Set up the basics</h3><TextField label="Name *" name="name" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /><TextField label="Description" name="desc" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></>}
        {at === 2 && <><h3>Assign owners</h3><p>{me?.displayName} is the owner. You can add others later.</p></>}
        {at === 3 && <><h3>Add members</h3><div className="cmds"><Cmd icon="plus" label="Add members" onClick={() => setPick(true)} /></div><ul>{v.members.map((i) => <li key={i}>{lab.accounts.find((a) => a.id === i)?.displayName}</li>)}</ul>{!v.members.length && <p className="muted">No members yet.</p>}</>}
        {at === 4 && <><h3>Edit settings</h3><div className="grid2"><TextField label="Group email address *" name="local" required value={v.local} onChange={(e) => setV({ ...v, local: e.target.value.trim() })} /><SelectField label="Domain" value={v.domain} options={["staff.example.org", "students.example.org"].map((d) => [d, `@ ${d}`])} onChange={(e) => setV({ ...v, domain: e.target.value })} /></div><SelectField label="Joining the group" value={v.join} hint="Not modelled after creation." options={["Open", "Closed", "Owner approval"].map((j) => [j, j])} onChange={(e) => setV({ ...v, join: e.target.value })} /></>}
        {at === 5 && <><h3>Review and finish adding group</h3><dl className="facts"><dt>Name</dt><dd>{v.name}</dd><dt>Email</dt><dd>{v.local}@{v.domain}</dd><dt>Members</dt><dd>{v.members.map((i) => lab.accounts.find((a) => a.id === i)?.displayName).join(", ") || "None"}</dd></dl></>}
        <ErrorNote error={error} /><div className="foot"><button type="button" className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>Back</button><button className="btn primary" disabled={busy}>{at === 5 ? "Create group" : "Next"}</button></div></form>
      {pick && <PickPane title="Add members" submit="Add" initial={v.members} options={lab.accounts.filter((a) => a.provider === "entra").map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => setPick(false)} onSelect={(members) => { setV({ ...v, members }); setPick(false); }} />}
    </Dialog>
  );
}
function ListPane({ id, canEdit, onClose }: { id: string; canEdit: boolean; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const g = lab.groups.find((x) => x.id === id)!;
  const [tab, setTab] = useState("general");
  const [sel, setSel] = useState<string[]>([]);
  const [pick, setPick] = useState(false);
  const { act, error } = useAct();
  const each = async (type: "group.addMember" | "group.removeMember", ids: string[]) => { for (const accountId of ids) if (!(await act({ type, groupId: g.id, accountId, as: "member" }))) return; setSel([]); setPick(false); };
  return (
    <Dialog title={g.name} variant="side" onClose={onClose}><div className="stack"><Pivot label="Group sections" value={tab} onChange={setTab} tabs={[["general", "General"], ["members", "Members"], ["settings", "Settings"]]} />
      {tab === "general" && <dl className="facts"><dt>Email</dt><dd>{g.email}</dd><dt>Description</dt><dd>{g.description || "None"}</dd><dt>Type</dt><dd>Distribution list</dd></dl>}
      {tab === "members" && <><h3>Owners ({g.ownerAccountIds.length})</h3><p>{g.ownerAccountIds.map((i) => lab.accounts.find((a) => a.id === i)?.displayName).join(", ") || "None"}</p><h3>Members ({g.memberAccountIds.length})</h3><div className="cmds"><Cmd icon="plus" label="Add members" disabled={!canEdit} onClick={() => setPick(true)} /><Cmd icon="x" label="Remove" disabled={!sel.length || !canEdit} onClick={() => void each("group.removeMember", sel)} /></div><ErrorNote error={error} /><Grid label="Members" rows={lab.accounts.filter((a) => g.memberAccountIds.includes(a.id))} rowKey={(a) => a.id} nameOfRow={(a) => a.displayName} selected={sel} onSelect={setSel} empty="No members" columns={[{ head: "Name", cell: (a) => <Person name={a.displayName} to={`/entra/users/${a.id}`} /> }]} /></>}
      {tab === "settings" && <p>Delivery management and message approval are in the real product but are not part of this lab.</p>}</div>
      {pick && <PickPane title="Add members" submit="Add" options={lab.accounts.filter((a) => a.provider === "entra" && !g.memberAccountIds.includes(a.id)).map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => setPick(false)} onSelect={(ids) => void each("group.addMember", ids)} />}
    </Dialog>
  );
}

type Trace = { title: string; sender: string; recipient: string; status: "" | MailMessage["status"]; days: number };
const DEFAULTS: Trace[] = [
  { title: "Messages sent from my primary domain in the last day", sender: "staff.example.org", recipient: "", status: "", days: 1 }, { title: "Messages received by my primary domain in the last day", sender: "", recipient: "staff.example.org", status: "", days: 1 },
  { title: "Messages pending delivery to users in my organization", sender: "", recipient: "", status: "Pending", days: 2 }, { title: "All quarantined messages for the last 7 days", sender: "", recipient: "", status: "Quarantined", days: 7 }, { title: "All failed messages for the last 7 days", sender: "", recipient: "", status: "Failed", days: 7 },
];
const STATUS_NAME: Record<MailMessage["status"], string> = { Delivered: "Delivered", Failed: "Failed", Quarantined: "Quarantined", Pending: "Pending", Expanded: "Expanded", FilteredAsSpam: "Filtered as spam" };
export function MessageTrace() {
  const lab = useLab((s) => s.lab);
  const [tab, setTab] = useState("default");
  const [form, setForm] = useState<Trace>();
  const [found, setFound] = useState<{ q: Trace; ids: string[] }>();
  const [open, setOpen] = useState<MailMessage>();
  const { act, error, busy, clear } = useAct();
  const search = async (q: Trace) => { const r = await act({ type: "mailflow.trace", sender: q.sender, recipient: q.recipient, days: q.days, ...(q.status ? { status: q.status } : {}) }, true); if (r) { setFound({ q, ids: r.data as string[] }); setForm(undefined); } };
  const rows = found ? lab.messages.filter((m) => found.ids.includes(m.id)).sort((a, b) => b.time.localeCompare(a.time)) : [];
  return (
    <Blade title={found ? "Message trace search results" : "Message trace"} crumbs={HOME} commands={found ? <><Cmd icon="left" label="Back to Message trace" onClick={() => setFound(undefined)} /><Cmd icon="download" label="Export results" /><Cmd icon="edit" label="Edit message trace" onClick={() => setForm(found.q)} /><Cmd icon="refresh" label="Refresh" onClick={() => void search(found.q)} /></> : <><Cmd icon="plus" label="Start a trace" onClick={() => { clear(); setForm({ title: "", sender: "", recipient: "", status: "", days: 2 }); }} /><Cmd icon="refresh" label="Refresh" onClick={clear} /></>}>
      <Guard>
        {found ? <><p className="found" role="status">{rows.length} {rows.length === 1 ? "item" : "items"}</p><Grid label="Messages" rows={rows} rowKey={(m) => m.id} empty="No messages found. Try a longer time range or fewer filters." columns={[{ head: "Date", cell: (m) => <Time at={m.time} /> }, { head: "Sender", cell: (m) => m.sender }, { head: "Recipient", cell: (m) => m.recipient }, { head: "Subject", cell: (m) => <button type="button" className="link" onClick={() => setOpen(m)}>{m.subject}</button> }, { head: "Status", cell: (m) => STATUS_NAME[m.status] }]} /></>
          : <><p>Trace the flow of email messages through your organization.</p><Pivot label="Queries" value={tab} onChange={setTab} tabs={[["default", "Default queries"], ["custom", "Custom queries"], ["auto", "Autosaved queries"], ["reports", "Downloadable reports"]]} />{!form && <ErrorNote error={error} />}
            {tab === "default" ? <Grid label="Default queries" rows={DEFAULTS} rowKey={(d) => d.title} columns={[{ head: "Query name", cell: (d) => <button type="button" className="link" onClick={() => setForm(d)}>{d.title}</button> }]} /> : <p className="muted">Saved queries and reports are not part of this lab.</p>}</>}
        <About sources={["MS-EXO-TRACE"]}><p>The tabs, default queries, New message trace pane and report types follow Microsoft's published screenshots. Online results cover 10 days in the product, and older messages come as a downloadable report.</p></About>
      </Guard>
      {form && <Dialog title="New message trace" variant="side" onClose={() => { setForm(undefined); clear(); }}><form className="form" onSubmit={(e) => { e.preventDefault(); void search(form); }}>
        <TextField label="Senders" name="senders" value={form.sender} hint="Address, or part of one. Empty means all." onChange={(e) => setForm({ ...form, sender: e.target.value })} /><TextField label="Recipients" name="recipients" value={form.recipient} hint="Address, or part of one. Empty means all." onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
        <SelectField label="Time range" value={form.days} options={[["1", "Last day"], ["2", "Last 2 days"], ["7", "Last 7 days"], ["10", "Last 10 days"]]} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} />
        <h3>Detailed search options</h3><SelectField label="Delivery status" value={form.status} options={[["", "All"], ...Object.entries(STATUS_NAME)]} onChange={(e) => setForm({ ...form, status: e.target.value as "" })} />
        <fieldset><legend>Report type</legend>{["Summary report", "Enhanced summary report", "Extended report"].map((r, i) => <label className="radio" key={r}><input type="radio" name="rep" defaultChecked={i === 0} disabled={i > 0} />{r}{i > 0 && " (not in this lab)"}</label>)}</fieldset>
        <ErrorNote error={error} /><div className="dialog-foot"><button className="btn primary" disabled={busy}>Search</button></div></form></Dialog>}
      {open && <Dialog title={open.subject} variant="side" onClose={() => setOpen(undefined)}><div className="stack"><h3>Message trace details</h3><dl className="facts"><dt>Status</dt><dd><Tag tone={open.status === "Delivered" ? "good" : open.status === "Failed" ? "bad" : "warn"}>{STATUS_NAME[open.status]}</Tag></dd><dt>Sender</dt><dd>{open.sender}</dd><dt>Recipient</dt><dd>{open.recipient}</dd><dt>Received</dt><dd><Time at={open.time} /></dd>{open.attachment && <><dt>Attachment</dt><dd>{open.attachment} <span className="muted">(shown by the lab)</span></dd></>}<dt>From IP</dt><dd className="mono">{open.ip}</dd><dt>Message size</dt><dd>{open.sizeKb} KB</dd><dt>Message ID</dt><dd className="mono">{open.id}</dd></dl><h3>Message events</h3><Grid label="Message events" rows={open.steps} rowKey={(s) => s.time + s.event} columns={[{ head: "Date", cell: (s) => <Time at={s.time} /> }, { head: "Event", cell: (s) => s.event }, { head: "Detail", cell: (s) => s.detail }]} /><EvidenceButton id={open.id} /></div></Dialog>}
    </Blade>
  );
}

const COND = { senderLocation: "The sender is external/internal", recipientLocation: "The recipient is external/internal", subjectContains: "The subject includes any of these words", attachmentExtension: "Any attachment's file extension includes these words" };
const ACTION = { prependSubject: "Prepend the subject of the message with", appendDisclaimer: "Append a disclaimer", reject: "Reject the message and include an explanation", quarantine: "Redirect the message to hosted quarantine" };
const MODE = { enforce: "Enforce", testWithTips: "Test with Policy Tips", test: "Test without Policy Tips" };
const PLACE = { InOrganization: "Inside the organization", NotInOrganization: "Outside the organization" };
const condText = (c: MailRule["conditions"][number]) => `${COND[c.type]}: ${PLACE[c.value as "InOrganization"] ?? c.value}`;
export function MailRules() {
  const lab = useLab((s) => s.lab);
  const [edit, setEdit] = useState<MailRule | "new">();
  const [openId, setOpenId] = useState<string>();
  const { act, error, clear } = useAct();
  const open = lab.mailRules.find((r) => r.id === openId);
  return (
    <Blade title="Rules" crumbs={HOME} commands={<><Cmd icon="plus" label="Add a rule" onClick={() => setEdit("new")} /><Cmd icon="edit" label="Edit" disabled={!open} onClick={() => open && setEdit(open)} /><Cmd icon="copy" label="Duplicate" /><Cmd icon="trash" label="Delete" /><Cmd icon="refresh" label="Refresh" onClick={clear} /></>}>
      <Guard><p>Add, edit, or make other changes to your transport rules. Rules run in the order shown.</p>
        <Grid label="Rules" rows={lab.mailRules} rowKey={(r) => r.id} empty="No rules" columns={[{ head: "Status", cell: (r) => (r.enabled ? "Enabled" : "Disabled") }, { head: "Rule", cell: (r) => <button type="button" className="link" onClick={() => { clear(); setOpenId(r.id); }}>{r.name}</button> }, { head: "Priority", num: true, cell: (r) => lab.mailRules.indexOf(r) }, { head: "Mode", cell: (r) => MODE[r.mode] }]} />
        <About sources={["MS-EXO-RULES"]}><p>The three-step wizard follows Microsoft's written steps, and rules start disabled as documented. The product has many more conditions and actions. Lab rules are checked against sample messages when you close a ticket. They do not change mail already sent.</p></About></Guard>
      {open && !edit && <Dialog title={open.name} variant="side" onClose={() => setOpenId(undefined)}><div className="stack"><h3>Enable or disable rule</h3><Switch label={open.enabled ? "Enabled" : "Disabled"} checked={open.enabled} onChange={() => void act({ type: "mailflow.setRuleEnabled", ruleId: open.id, enabled: !open.enabled })} /><ErrorNote error={error} /><div className="row"><button type="button" className="btn" onClick={() => setEdit(open)}>Edit rule conditions</button></div>
        <h3>Rule description</h3><dl className="facts"><dt>Apply this rule if</dt><dd>{open.conditions.map((c) => <div key={c.type + c.value}>{condText(c)}</div>)}</dd><dt>Do the following</dt><dd>{ACTION[open.action.type]} {open.action.value && `"${open.action.value}"`}</dd><dt>Except if</dt><dd>{open.exceptSenders.length ? `The sender is ${open.exceptSenders.join(", ")}` : "No exceptions"}</dd><dt>Mode</dt><dd>{MODE[open.mode]}</dd></dl></div></Dialog>}
      {edit && <RuleWizard rule={edit === "new" ? undefined : edit} onClose={(id) => { setEdit(undefined); if (id) setOpenId(id); }} />}
    </Blade>
  );
}
function RuleWizard({ rule, onClose }: { rule?: MailRule; onClose: (id?: string) => void }) {
  const { act, error, busy } = useAct();
  const [at, setAt] = useState(0);
  const [r, setR] = useState({ name: rule?.name ?? "", mode: rule?.mode ?? ("enforce" as MailRule["mode"]), conditions: rule?.conditions ?? [{ type: "senderLocation" as const, value: "" }], action: rule?.action ?? { type: "prependSubject" as const, value: "" }, except: rule?.exceptSenders.join(", ") ?? "" });
  const cond = (i: number, c: MailRule["conditions"][number]) => setR({ ...r, conditions: r.conditions.map((x, n) => (n === i ? c : x)) });
  const save = async () => { const x = await act({ type: "mailflow.saveRule", ...(rule ? { ruleId: rule.id } : {}), rule: { name: r.name, mode: r.mode, conditions: r.conditions, action: r.action, exceptSenders: r.except.split(/[\s,]+/).filter(Boolean) } }); if (x) onClose(String(x.data)); };
  return (
    <Dialog title={rule ? "Edit rule" : "New transport rule"} variant="wide" onClose={() => onClose()}><form className="form" onSubmit={(e) => { e.preventDefault(); if (at < 2) setAt(at + 1); else void save(); }}><Steps names={["Set rule conditions", "Set rule settings", "Review and finish"]} at={at} />
      {at === 0 && <><TextField label="Name *" name="name" required minLength={3} maxLength={64} value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
        <fieldset><legend>Apply this rule if *</legend>{r.conditions.map((c, i) => <div className="grid2" key={i}><SelectField label={i ? `And ${i + 1}` : "Condition"} value={c.type} options={Object.entries(COND)} onChange={(e) => cond(i, { type: e.target.value as "senderLocation", value: "" })} />{c.type === "senderLocation" || c.type === "recipientLocation" ? <SelectField label={`Value ${i + 1}`} required value={c.value} options={[["", "Select one"], ...Object.entries(PLACE)]} onChange={(e) => cond(i, { ...c, value: e.target.value })} /> : <TextField label={`Value ${i + 1}`} name={`v${i}`} required value={c.value} hint="Separate with commas." onChange={(e) => cond(i, { ...c, value: e.target.value })} />}</div>)}<div className="row"><button type="button" className="btn small" disabled={r.conditions.length > 3} onClick={() => setR({ ...r, conditions: [...r.conditions, { type: "subjectContains", value: "" }] })}><Icon name="plus" />Add condition</button><button type="button" className="btn small" disabled={r.conditions.length < 2} onClick={() => setR({ ...r, conditions: r.conditions.slice(0, -1) })}>Remove last</button></div></fieldset>
        <fieldset><legend>Do the following *</legend><div className="grid2"><SelectField label="Action" value={r.action.type} options={Object.entries(ACTION)} onChange={(e) => setR({ ...r, action: { type: e.target.value as "reject", value: "" } })} />{r.action.type !== "quarantine" && <TextField label="Text" name="text" required value={r.action.value} onChange={(e) => setR({ ...r, action: { ...r.action, value: e.target.value } })} />}</div></fieldset>
        <TextField label="Except if the sender is" name="except" value={r.except} hint="Addresses, separated by commas. Optional." onChange={(e) => setR({ ...r, except: e.target.value })} /></>}
      {at === 1 && <fieldset><legend>Rule mode</legend>{Object.entries(MODE).map(([k, l]) => <label className="radio" key={k}><input type="radio" name="mode" checked={r.mode === k} onChange={() => setR({ ...r, mode: k as MailRule["mode"] })} />{l}</label>)}</fieldset>}
      {at === 2 && <><dl className="facts"><dt>Rule name</dt><dd>{r.name}</dd><dt>Apply this rule if</dt><dd>{r.conditions.map((c, i) => <div key={i}>{condText(c)}</div>)}</dd><dt>Do the following</dt><dd>{ACTION[r.action.type]} {r.action.value}</dd><dt>Mode</dt><dd>{MODE[r.mode]}</dd></dl>{!rule && <p className="banner"><Icon name="info" /><span>The rule is disabled when it is created. Turn it on from its details pane.</span></p>}</>}
      <ErrorNote error={error} /><div className="foot"><button type="button" className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>Back</button><button className="btn primary" disabled={busy}>{at === 2 ? "Finish" : "Next"}</button></div></form></Dialog>
  );
}
