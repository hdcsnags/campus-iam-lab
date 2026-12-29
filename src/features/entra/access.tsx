import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../../app/store";
import type { CaPolicy, NamedLocation } from "../../domain/contracts";
import type { CaResult } from "../../domain/entra/conditionalAccess";
import { APPS } from "../../domain/entra/handlers";
import { Blade, Cmd, Grid, Pivot, useAct, type SideGroup } from "../../ui/console";
import { About, Check, country, Dialog, ErrorNote, Gate, SelectField, Tag, TextField, useTab } from "../../ui/kit";
import { nameOf } from "../../ui/records";
import { PickPane } from "./users";

const STATES = [["reportOnly", "Report-only"], ["on", "On"], ["off", "Off"]] as const;
const stateName = (s: CaPolicy["state"]) => STATES.find(([k]) => k === s)![1];
type Draft = Omit<CaPolicy, "id">;
const BLANK: Draft = { name: "", state: "reportOnly", includeAllUsers: false, includeAccountIds: [], includeGroupIds: [], excludeAccountIds: [], excludeGroupIds: [], apps: [], includeLocationIds: [], excludeLocationIds: [], device: "any", grant: "requireMfa" };
const crumbs: [string, string][] = [["Home", "/entra"], ["Conditional Access | Policies", "/entra/conditional-access"]];
const side = (cur: string): SideGroup[] => [
  { items: [{ label: "Overview", icon: "info" }, { label: "Policies", icon: "list", to: "/entra/conditional-access", current: cur === "policies" }, { label: "Insights and reporting", icon: "chart" }, { label: "Diagnose and solve problems", icon: "help" }] },
  { title: "Manage", items: [{ label: "Named locations", icon: "globe", to: "/entra/conditional-access?tab=locations", current: cur === "locations" }, { label: "Custom controls (Preview)", icon: "gear" }, { label: "Terms of use", icon: "copy" }, { label: "VPN connectivity", icon: "lock" }, { label: "Authentication contexts", icon: "key" }, { label: "Authentication strengths", icon: "shield" }, { label: "Classic policies", icon: "list" }] },
  { title: "Monitoring", items: [{ label: "Sign-in logs", icon: "clock", to: "/entra/sign-ins" }, { label: "Audit logs", icon: "list", to: "/entra/audit" }] },
];

export function ConditionalAccess() {
  const tab = useTab("policies");
  return tab === "whatif" ? <WhatIf /> : tab === "locations" ? <Locations /> : <Policies />;
}
function Policies() {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const [q, setQ] = useState("");
  const rows = lab.caPolicies.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Blade title="Conditional Access" section="Policies" subtitle="Microsoft Entra ID" crumbs={[["Home", "/entra"]]} side={side("policies")} commands={<><Cmd icon="plus" label="New policy" onClick={() => void go("/entra/conditional-access/new")} /><Cmd icon="plus" label="New policy from template" /><Cmd icon="copy" label="Upload policy file" /><Cmd icon="user" label="What if" onClick={() => void go("/entra/conditional-access?tab=whatif")} /><Cmd icon="refresh" label="Refresh" onClick={() => setQ("")} /><Cmd icon="columns" label="Preview features" /><Cmd icon="help" label="Got feedback?" /></>}>
      <Gate provider="entra" permission="ca:read">
        <div className="cards"><section className="card"><h2>All policies</h2><p><span className="big">{lab.caPolicies.length}</span> Total</p></section><section className="card"><h2>Microsoft-managed policies</h2><p><span className="big">0</span> out of {lab.caPolicies.length}</p></section></div>
        <div className="pills" role="search"><TextField label="Search" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <p className="found">{rows.length} out of {lab.caPolicies.length} policies found</p>
        <Grid label="Policies" rows={rows} rowKey={(p) => p.id} empty="No policies" columns={[{ head: "Policy name", cell: (p) => <Link to={`/entra/conditional-access/${p.id}`}>{p.name}</Link> }, { head: "State", cell: (p) => stateName(p.state) }, { head: "Users", cell: (p) => (p.includeAllUsers ? "All users" : [...p.includeGroupIds, ...p.includeAccountIds].map((i) => nameOf(lab, i)).join(", ")) }]} />
        <About sources={["MS-CA", "MS-CA-RO", "MS-BREAK"]}><p>The menu and commands match Microsoft's published screenshots. The product shows creation and modified dates where the lab shows Users.</p></About>
      </Gate>
    </Blade>
  );
}

type Part = "users" | "apps" | "network" | "conditions" | "grant" | "session";
export function PolicyPage() {
  const { id } = useParams();
  const lab = useLab((s) => s.lab);
  const saved = lab.caPolicies.find((p) => p.id === id);
  if (id && !saved) return <Blade title="Policy not found" crumbs={crumbs}><p>No policy has this ID in the current workspace.</p></Blade>;
  return <PolicyForm key={id ?? "new"} saved={saved} />;
}
function PolicyForm({ saved }: { saved?: CaPolicy }) {
  const lab = useLab((s) => s.lab);
  const go = useNavigate();
  const { act, error, busy } = useAct();
  const [p, setP] = useState<Draft>(() => { if (!saved) return BLANK; const { id: _id, ...d } = saved; return d; });
  const [part, setPart] = useState<Part>("users");
  const [side2, setSide2] = useState<"include" | "exclude">("include");
  const [some, setSome] = useState({ users: !!saved && !saved.includeAllUsers, apps: !!saved && saved.apps.length > 0, allApps: !!saved && !saved.apps.length });
  const [grantPane, setGrantPane] = useState(false);
  const [granted, setGranted] = useState(!!saved);
  const [people, setPeople] = useState(false);
  const set = (c: Partial<Draft>) => setP({ ...p, ...c });
  const groups = lab.groups.filter((g) => g.provider === "entra" && g.kind !== "distribution");
  const inc = p.includeGroupIds.length + p.includeAccountIds.length;
  const exc = p.excludeGroupIds.length + p.excludeAccountIds.length;
  const usersText = `${p.includeAllUsers ? "All users" : `${inc} users and groups`} ${p.includeAllUsers ? "included" : "selected"}${exc ? " and specific users excluded" : ""}`;
  const net = p.includeLocationIds.length || p.excludeLocationIds.length;
  const left = (k: Part, title: string, text: string) => <button type="button" className="ca-pick" aria-pressed={part === k} onClick={() => { setPart(k); setSide2("include"); if (k === "grant") setGrantPane(true); }}><strong>{title}</strong><span>{text}</span></button>;
  const missing = !p.includeAllUsers && inc === 0 ? "Choose users under Users." : !p.apps.length && !some.allApps ? "Choose resources under Target resources." : !granted ? "Choose a control under Grant." : "";
  const chosen = side2 === "include" ? [...p.includeGroupIds, ...p.includeAccountIds] : [...p.excludeGroupIds, ...p.excludeAccountIds];
  const flip = (k: "apps" | "includeLocationIds" | "excludeLocationIds", v: string) => set({ [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] });
  const radio = (name: string, label: string, checked: boolean, onChange: () => void): ReactNode => <label className="radio"><input type="radio" name={name} checked={checked} onChange={onChange} />{label}</label>;
  const tabs = <Pivot label="Include or exclude" value={side2} onChange={(v) => setSide2(v as "include")} tabs={[["include", "Include"], ["exclude", "Exclude"]]} />;
  const save = async () => { const r = await act({ type: "ca.savePolicy", ...(saved ? { policyId: saved.id } : {}), policy: p }); if (r) void go("/entra/conditional-access"); };
  return (
    <Blade title={saved?.name ?? "New"} subtitle="Conditional Access policy" crumbs={crumbs}>
      <Gate provider="entra" permission="ca:read">
        <p>Control access based on Conditional Access policy to bring signals together, to make decisions, and enforce organizational policies.</p>
        <form className="blade-body" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="ca">
            <div className="ca-left"><TextField label="Name *" name="name" required value={p.name} onChange={(e) => set({ name: e.target.value })} /><h2>Assignments</h2>{left("users", "Users", usersText)}{left("apps", "Target resources", p.apps.length ? `${p.apps.length} ${p.apps.length === 1 ? "resource" : "resources"} included` : some.allApps ? "All resources included" : "No target resources selected")}{left("network", "Network", net ? `${p.includeLocationIds.length ? "Selected" : "Any"} network or location${p.excludeLocationIds.length ? ` and ${p.excludeLocationIds.length} excluded` : ""}` : "Not configured")}{left("conditions", "Conditions", p.device === "any" ? "0 conditions selected" : "1 condition selected")}
              <h2>Access controls</h2>{left("grant", "Grant", !granted ? "0 controls selected" : p.grant === "block" ? "Block access" : "1 control selected")}{left("session", "Session", "0 controls selected")}</div>
            <div className="stack" aria-live="off">
              {part === "users" && <>{tabs}{side2 === "include" ? <fieldset><legend className="sr">Include users</legend>{radio("inc", "None", !p.includeAllUsers && !some.users, () => { setSome({ ...some, users: false }); set({ includeAllUsers: false, includeGroupIds: [], includeAccountIds: [] }); })}{radio("inc", "All users", p.includeAllUsers, () => { setSome({ ...some, users: false }); set({ includeAllUsers: true, includeGroupIds: [], includeAccountIds: [] }); })}{radio("inc", "Select users and groups", some.users, () => { setSome({ ...some, users: true }); set({ includeAllUsers: false }); })}</fieldset> : <p>Select the users and groups to exempt from the policy.</p>}
                {(side2 === "exclude" || some.users) && <><h3>Users and groups</h3><button type="button" className="link" onClick={() => setPeople(true)}>{chosen.length ? `${chosen.length} selected` : "0 users and groups selected"}</button><ul>{chosen.map((c) => <li key={c}>{nameOf(lab, c)}</li>)}</ul></>}</>}
              {part === "apps" && <><p>Select what this policy applies to: <strong>Resources (formerly cloud apps)</strong></p><fieldset><legend>Include</legend>{radio("apps", "None", !some.apps && !some.allApps, () => { setSome({ ...some, apps: false, allApps: false }); set({ apps: [] }); })}{radio("apps", "All resources (formerly 'All cloud apps')", some.allApps, () => { setSome({ ...some, apps: false, allApps: true }); set({ apps: [] }); })}{radio("apps", "Select resources", some.apps, () => setSome({ ...some, apps: true, allApps: false }))}{some.apps && APPS.map((a) => <Check key={a} label={a} checked={p.apps.includes(a)} onChange={() => flip("apps", a)} />)}</fieldset></>}
              {part === "network" && <>{tabs}<p>{side2 === "include" ? "With nothing ticked, any network or location is included." : "Locations to leave out of the policy."}</p>{lab.namedLocations.map((l) => { const k = side2 === "include" ? "includeLocationIds" : "excludeLocationIds"; return <Check key={l.id} label={l.name} checked={p[k].includes(l.id)} onChange={() => flip(k, l.id)} />; })}</>}
              {part === "conditions" && <><p>Control access based on signals from conditions such as risk, device platform, client apps or device state.</p><SelectField label="Filter for devices" value={p.device} options={[["any", "Not configured"], ["notCompliant", "Include devices where isCompliant is not True"]]} hint="The product uses a rule builder here. Other conditions are not modelled." onChange={(e) => set({ device: e.target.value as "any" })} /></>}
              {part === "grant" && <><p>Control access enforcement to block or grant access.</p><button type="button" className="btn" onClick={() => setGrantPane(true)}>Open Grant</button></>}
              {part === "session" && <p>Session controls are in the real product but are not part of this lab.</p>}
            </div>
          </div>
          <ErrorNote error={error} />{missing && p.name && <p className="muted">{missing}</p>}
          <div className="foot"><div><p id="enable">Enable policy</p><div className="toggle" role="group" aria-labelledby="enable">{STATES.map(([k, l]) => <button type="button" key={k} aria-pressed={p.state === k} onClick={() => set({ state: k })}>{l}</button>)}</div></div><button className="btn primary" disabled={busy || missing !== ""}>{saved ? "Save" : "Create"}</button></div>
        </form>
        <About sources={["MS-CA", "MS-CA-RO"]}><p>The two-column page, the Include and Exclude tabs, the Report-only, On and Off switch and Create match Microsoft's published screenshots. Authentication strengths, session controls, risk and combined controls are not modelled. The lab lists apps as tick boxes, where the product opens a search pane.</p></About>
      </Gate>
      {people && <PickPane title={side2 === "include" ? "Select users and groups" : "Select excluded users and groups"} initial={chosen} options={[...groups.map((g) => ({ id: g.id, name: g.name, sub: "Group" })), ...lab.accounts.filter((a) => a.provider === "entra").map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))]} onClose={() => setPeople(false)}
        onSelect={(ids) => { const g = ids.filter((i) => groups.some((x) => x.id === i)); const a = ids.filter((i) => !g.includes(i)); set(side2 === "include" ? { includeGroupIds: g, includeAccountIds: a } : { excludeGroupIds: g, excludeAccountIds: a }); setPeople(false); }} />}
      {grantPane && <GrantPane initial={p.grant} onClose={() => setGrantPane(false)} onSelect={(grant) => { set({ grant }); setGranted(true); setGrantPane(false); }} />}
    </Blade>
  );
}
function GrantPane({ initial, onClose, onSelect }: { initial: CaPolicy["grant"]; onClose: () => void; onSelect: (g: CaPolicy["grant"]) => void }) {
  const [block, setBlock] = useState(initial === "block");
  const [mfa, setMfa] = useState(false);
  return (
    <Dialog title="Grant" variant="side" onClose={onClose}><div className="stack"><p>Control access enforcement to block or grant access.</p>
      <label className="radio"><input type="radio" name="g" checked={block} onChange={() => setBlock(true)} />Block access</label><label className="radio"><input type="radio" name="g" checked={!block} onChange={() => setBlock(false)} />Grant access</label>
      {!block && <><Check label="Require multifactor authentication" checked={mfa} onChange={() => setMfa(!mfa)} />{["Require authentication strength", "Require device to be marked as compliant", "Require Microsoft Entra hybrid joined device"].map((l) => <Check key={l} label={`${l} (not in this lab)`} disabled />)}</>}
      <div className="dialog-foot"><button type="button" className="btn primary" disabled={!block && !mfa} onClick={() => onSelect(block ? "block" : "requireMfa")}>Select</button></div></div></Dialog>
  );
}

const OUTCOME = { granted: ["good", "Access granted"], mfaRequired: ["warn", "Multifactor authentication required"], blocked: ["bad", "Access blocked"] } as const;
function WhatIf() {
  const lab = useLab((s) => s.lab);
  const { act, error, busy, clear } = useAct();
  const [v, setV] = useState({ who: "", app: "", ip: "203.0.113.10", country: "CA", compliant: true });
  const [pick, setPick] = useState(false);
  const [result, setResult] = useState<CaResult>();
  const [t, setT] = useState("apply");
  const person = lab.accounts.find((a) => a.id === v.who);
  const rows = result?.policies.filter((p) => (p.match === "applies") === (t === "apply")) ?? [];
  return (
    <Blade title="What if" subtitle="Policies" crumbs={crumbs} narrow>
      <Gate provider="entra" permission="ca:read">
        <p>Test the impact of Conditional Access on a user or service principal when signing in under certain conditions.</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "ca.whatIf", accountId: v.who || "none", app: v.app || APPS[0]!, ip: v.ip, country: v.country, deviceCompliant: v.compliant }, true).then((r) => { if (r) setResult(r.data as CaResult); }); }}>
          <h2>Identity</h2><div className="field"><span className="label">User *</span><button type="button" className="link" onClick={() => setPick(true)}>{person ? `${person.displayName} (Edit user)` : "Select user"}</button></div>
          <h2>Target resource</h2><SelectField label="Cloud apps *" value={v.app} required options={[["", "Select cloud apps"], ...APPS.map((a) => [a, a] as const)]} onChange={(e) => setV({ ...v, app: e.target.value })} />
          <h2>Sign-in conditions</h2><TextField label="IP address" name="ip" value={v.ip} required onChange={(e) => setV({ ...v, ip: e.target.value })} /><SelectField label="Country" value={v.country} options={["CA", "US", "NL", "PT", "SG"].map((c) => [c, country(c)])} onChange={(e) => setV({ ...v, country: e.target.value })} />
          <Check label="Filter for devices: isCompliant is True" checked={v.compliant} onChange={() => setV({ ...v, compliant: !v.compliant })} />
          <ErrorNote error={error} /><div className="foot"><button className="btn primary" disabled={busy || !person}>What if</button><button type="button" className="btn" onClick={() => { setResult(undefined); clear(); setV({ ...v, who: "", app: "" }); }}>Reset</button></div>
        </form>
        {result && <section className="stack" aria-label="Evaluation result"><h2>Evaluation result</h2><Pivot label="Result" value={t} onChange={setT} tabs={[["apply", "Policies that will apply"], ["not", "Policies that will not apply"]]} /><Grid label="Evaluated policies" rows={rows} rowKey={(p) => p.policyId} empty="No policies" columns={[{ head: "Policy name", cell: (p) => p.name }, { head: "State", cell: (p) => stateName(p.state) }, { head: "Reason", cell: (p) => p.reason }]} />
          <p role="status">Overall: <Tag tone={OUTCOME[result.outcome][0]}>{OUTCOME[result.outcome][1]}</Tag></p>{result.reportOnlyOutcome !== result.outcome && <p>If the report-only policies were on: {OUTCOME[result.reportOnlyOutcome][1].toLowerCase()}.</p>}</section>}
        <About sources={["MS-WHATIF"]}><p>The form follows Microsoft's published screenshot, with fewer conditions. The Overall line is a lab addition: the product lists the policies and leaves you to combine them.</p></About>
      </Gate>
      {pick && <PickPane title="Select user" limit={1} options={lab.accounts.filter((a) => a.provider === "entra").map((a) => ({ id: a.id, name: a.displayName, sub: a.login }))} onClose={() => setPick(false)} onSelect={(ids) => { setV({ ...v, who: ids[0] ?? "" }); setPick(false); }} />}
    </Blade>
  );
}

function Locations() {
  const lab = useLab((s) => s.lab);
  const [add, setAdd] = useState<NamedLocation["type"]>();
  const [q, setQ] = useState("");
  const rows = lab.namedLocations.filter((l) => l.name.toLowerCase().includes(q.trim().toLowerCase()));
  const uses = (id: string) => lab.caPolicies.filter((p) => [...p.includeLocationIds, ...p.excludeLocationIds].includes(id)).length;
  return (
    <Blade title="Conditional Access" section="Named locations" subtitle="Microsoft Entra ID" crumbs={[["Home", "/entra"]]} side={side("locations")} commands={<><Cmd icon="plus" label="Countries location" onClick={() => setAdd("country")} /><Cmd icon="plus" label="IP ranges location" onClick={() => setAdd("cidr")} /><Cmd icon="gear" label="Configure multifactor authentication trusted IPs" /><Cmd icon="refresh" label="Refresh" onClick={() => setQ("")} /></>}>
      <Gate provider="entra" permission="ca:read"><p>Named locations are used by Microsoft Entra security reports to reduce false positives and by Conditional Access policies.</p>
        <div className="pills" role="search"><TextField label="Search by name" name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div><p className="found">{rows.length} named locations found</p>
        <Grid label="Named locations" rows={rows} rowKey={(l) => l.id} columns={[{ head: "Name", cell: (l) => l.name }, { head: "Location type", cell: (l) => (l.type === "cidr" ? "IP ranges" : "Countries (IP)") }, { head: "Values", cell: (l) => (l.type === "cidr" ? l.values.join(", ").toLowerCase() : l.values.map(country).join(", ")) }, { head: "Conditional Access policies", cell: (l) => (uses(l.id) ? `Configured in ${uses(l.id)}` : "Not configured in any policy yet") }]} />
        <About sources={["MS-CA"]}><p>Commands and columns match Microsoft's published screenshot. The Values column is added so you can check your work.</p></About></Gate>
      {add && <AddLocation type={add} onClose={() => setAdd(undefined)} />}
    </Blade>
  );
}
function AddLocation({ type, onClose }: { type: NamedLocation["type"]; onClose: () => void }) {
  const { act, error, busy } = useAct();
  return <Dialog title={type === "cidr" ? "New location (IP ranges)" : "New location (Countries)"} variant="side" onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void act({ type: "ca.saveLocation", location: { name: String(d.get("name")), type, values: String(d.get("values")).split(/[\s,]+/).filter(Boolean).map((v) => v.toUpperCase()) } }).then((r) => { if (r) onClose(); }); }}><TextField label="Name *" name="name" required /><TextField label={type === "cidr" ? "IP ranges" : "Countries"} name="values" required hint={type === "cidr" ? "For example 192.0.2.0/24. Separate ranges with commas." : "Two-letter codes such as CA. The product shows a list to tick."} /><ErrorNote error={error} /><div className="dialog-foot"><button className="btn primary" disabled={busy}>Create</button></div></form></Dialog>;
}
