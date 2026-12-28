import { useState } from "react";
import { useLab } from "../app/store";
import type { CaPolicy, LabState } from "../domain/contracts";
import type { CaResult } from "../domain/entra/conditionalAccess";
import { APPS } from "../domain/entra/handlers";
import type { LabError } from "../domain/errors";
import { About, AccountField, ActionButton, ActionForm, Check, country, DataTable, Dialog, ErrorNote, Field, findLogin, Gate, Page, Section, SelectField, str, Tabs, Tag, TextField, useResolveLogin, useTab } from "../ui/kit";
import { nameOf } from "../ui/records";

const STATES = [["reportOnly", "Report-only"], ["on", "On"], ["off", "Off"]] as const;
const STATE_TONE = { on: "good", reportOnly: "warn", off: "idle" } as const;
const stateName = (s: CaPolicy["state"]) => STATES.find(([k]) => k === s)![1];
const BLANK: Omit<CaPolicy, "id"> = { name: "", state: "reportOnly", includeAllUsers: false, includeAccountIds: [], includeGroupIds: [], excludeAccountIds: [], excludeGroupIds: [], apps: [], includeLocationIds: [], excludeLocationIds: [], device: "any", grant: "requireMfa" };
const who = (lab: LabState, p: CaPolicy) => (p.includeAllUsers ? "All users" : [...p.includeGroupIds, ...p.includeAccountIds].map((i) => nameOf(lab, i)).join(", "));
const without = (lab: LabState, p: CaPolicy) => [...p.excludeGroupIds, ...p.excludeAccountIds].map((i) => nameOf(lab, i)).join(", ") || "None";

export function ConditionalAccess() {
  const lab = useLab((s) => s.lab);
  const tab = useTab("policies");
  const [edit, setEdit] = useState<CaPolicy | "new">();
  return (
    <Page title="Conditional Access" area="entra" intro="Policies that decide what a sign-in must satisfy. All matching policies apply together.">
      <Gate provider="entra" permission="ca:read">
        <Tabs tabs={[["policies", "Policies"], ["whatif", "What If"], ["locations", "Named locations"]]} />
        {tab === "policies" && (
          <Section title="Policies" actions={<button className="btn small primary" onClick={() => setEdit("new")}>New policy</button>}>
            <DataTable caption={`${lab.caPolicies.length} policies`} rows={lab.caPolicies} rowKey={(p) => p.id} empty="No policies yet. Sign-ins are allowed without extra requirements." columns={[
              { head: "Policy", cell: (p) => <button className="link" onClick={() => setEdit(p)}>{p.name}</button> }, { head: "State", cell: (p) => <Tag tone={STATE_TONE[p.state]}>{stateName(p.state)}</Tag> }, { head: "Users", cell: (p) => who(lab, p) }, { head: "Excluded", cell: (p) => without(lab, p) },
              { head: "Apps", cell: (p) => p.apps.join(", ") || "All apps" }, { head: "Result", cell: (p) => (p.grant === "block" ? "Block" : "Require MFA") },
              { head: "Action", cell: (p) => <ActionButton small label="Change state" title={`Change state of ${p.name}`} submit="Save state" build={(d) => ({ type: "ca.setState", policyId: p.id, state: str(d, "state") as CaPolicy["state"] })}><SelectField label="State" name="state" defaultValue={p.state} options={STATES} hint="Report-only evaluates sign-ins without enforcing the result." /></ActionButton> }]} />
          </Section>
        )}
        {tab === "whatif" && <WhatIf />}
        {tab === "locations" && (
          <Section title="Named locations" actions={<ActionButton small label="New location" title="New named location" submit="Save location" build={(d) => ({ type: "ca.saveLocation", location: { name: str(d, "name"), type: str(d, "type") as "country" | "cidr", values: str(d, "values").split(/[\s,]+/).filter(Boolean).map((v) => v.toUpperCase()) } })}>
            <TextField label="Name" name="name" required /><SelectField label="Defined by" name="type" options={[["cidr", "IP ranges"], ["country", "Countries"]]} /><TextField label="Values" name="values" required hint="IP ranges such as 192.0.2.0/24, or two-letter country codes such as CA. Separate values with commas." /></ActionButton>}>
            <DataTable caption="Locations policies can use" rows={lab.namedLocations} rowKey={(l) => l.id} columns={[{ head: "Name", cell: (l) => l.name }, { head: "Defined by", cell: (l) => (l.type === "cidr" ? "IP ranges" : "Countries") }, { head: "Values", cell: (l) => (l.type === "cidr" ? <span className="mono">{l.values.join(", ").toLowerCase()}</span> : l.values.map(country).join(", ")) }]} />
          </Section>
        )}
        <About sources={["MS-CA", "MS-CA-RO", "MS-WHATIF", "MS-BREAK"]}><p>The lab models users, groups, apps, location, device compliance, block and require MFA. It leaves out authentication strengths, session controls, risk conditions, device filters, client types and combined grant controls. What If evaluates the policies only, so it says nothing about whether a password was right.</p></About>
      </Gate>
      {edit && <PolicyEditor policy={edit === "new" ? undefined : edit} onClose={() => setEdit(undefined)} />}
    </Page>
  );
}

function PolicyEditor({ policy, onClose }: { policy?: CaPolicy; onClose: () => void }) {
  const lab = useLab((s) => s.lab);
  const run = useLab((s) => s.run);
  const [error, setError] = useState<LabError>();
  const [p, setP] = useState<Omit<CaPolicy, "id">>(() => { if (!policy) return BLANK; const { id: _id, ...rest } = policy; return rest; });
  type Lists = "includeGroupIds" | "excludeGroupIds" | "apps" | "includeLocationIds" | "excludeLocationIds" | "includeAccountIds" | "excludeAccountIds";
  const flip = (k: Lists, v: string) => setP({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] });
  const groups = lab.groups.filter((g) => g.provider === "entra");
  const picks = (k: Lists, options: { id: string; name: string }[], label: string) => <div className="field"><span className="label">{label}</span><div className="scroll-list" role="group" aria-label={label}>{options.map((o) => <Check key={o.id} label={o.name} checked={p[k].includes(o.id)} onChange={() => flip(k, o.id)} />)}</div></div>;
  const people = (k: "includeAccountIds" | "excludeAccountIds", label: string) => <PeoplePicker label={label} ids={p[k]} onChange={(ids) => setP({ ...p, [k]: ids })} />;
  const save = async () => {
    const r = await run({ type: "ca.savePolicy", ...(policy ? { policyId: policy.id } : {}), policy: p });
    if (r.ok) onClose(); else setError(r.error);
  };
  return (
    <Dialog title={policy ? `Edit ${policy.name}` : "New policy"} onClose={onClose} variant="wide">
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TextField label="Name" name="name" value={p.name} required onChange={(e) => setP({ ...p, name: e.target.value })} />
        <fieldset><legend>Include</legend><Check label="All users" checked={p.includeAllUsers} onChange={() => setP({ ...p, includeAllUsers: !p.includeAllUsers, includeGroupIds: [], includeAccountIds: [] })} />{!p.includeAllUsers && <div className="grid2">{picks("includeGroupIds", groups, "Included groups")}{people("includeAccountIds", "Included user")}</div>}</fieldset>
        <fieldset><legend>Exclude</legend><p className="muted">An exclusion always wins. Keep emergency access accounts here.</p><div className="grid2">{picks("excludeGroupIds", groups, "Excluded groups")}{people("excludeAccountIds", "Excluded user")}</div></fieldset>
        <fieldset><legend>Apps and conditions</legend><div className="grid2">{picks("apps", APPS.map((a) => ({ id: a, name: a })), "Apps (none selected means all apps)")}{picks("includeLocationIds", lab.namedLocations, "Only from these locations (none means any)")}{picks("excludeLocationIds", lab.namedLocations, "Except from these locations")}
          <SelectField label="Device" value={p.device} options={[["any", "Any device"], ["notCompliant", "Only noncompliant devices"]]} onChange={(e) => setP({ ...p, device: e.target.value as CaPolicy["device"] })} /></div></fieldset>
        <div className="grid2"><SelectField label="Result" value={p.grant} options={[["requireMfa", "Require MFA"], ["block", "Block access"]]} onChange={(e) => setP({ ...p, grant: e.target.value as CaPolicy["grant"] })} /><SelectField label="State" value={p.state} options={STATES} onChange={(e) => setP({ ...p, state: e.target.value as CaPolicy["state"] })} hint="Start with report-only, then test." /></div>
        <ErrorNote error={error} />
        <div className="dialog-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Save policy</button></div>
      </form>
    </Dialog>
  );
}

function PeoplePicker({ label, ids, onChange }: { label: string; ids: string[]; onChange: (ids: string[]) => void }) {
  const lab = useLab((s) => s.lab);
  const [login, setLogin] = useState("");
  const found = findLogin(lab.accounts, "entra", login);
  return (
    <div className="stack">
      <Field label={label} hint="Type a full login, then add it.">{(p) => <input {...p} value={login} onChange={(e) => setLogin(e.target.value)} />}</Field>
      <div className="row"><button type="button" className="btn small" disabled={!found || ids.includes(found.id)} onClick={() => { onChange([...ids, found!.id]); setLogin(""); }}>Add user</button></div>
      {ids.map((i) => <div className="row" key={i}><span>{nameOf(lab, i)}</span><button type="button" className="link" onClick={() => onChange(ids.filter((x) => x !== i))}>Remove<span className="sr"> {nameOf(lab, i)}</span></button></div>)}
    </div>
  );
}

const OUTCOME = { granted: ["good", "Access granted"], mfaRequired: ["warn", "MFA required"], blocked: ["bad", "Access blocked"] } as const;
const MATCH = { applies: ["warn", "Applies"], excluded: ["idle", "Excluded"], notApplicable: ["idle", "Does not apply"] } as const;

function WhatIf() {
  const resolve = useResolveLogin("entra");
  const [result, setResult] = useState<CaResult>();
  return (
    <div className="split">
      <Section title="Describe a sign-in">
        <ActionForm submit="Evaluate" quiet onDone={(d) => setResult(d as CaResult)} build={(d) => ({ type: "ca.whatIf", accountId: resolve(str(d, "login")), app: str(d, "app"), ip: str(d, "ip"), country: str(d, "country"), deviceCompliant: d.get("compliant") === "on" })}>
          <AccountField provider="entra" label="User" name="login" /><SelectField label="App" name="app" options={APPS.map((a) => [a, a])} />
          <div className="grid2"><TextField label="IP address" name="ip" defaultValue="203.0.113.10" required /><SelectField label="Country" name="country" options={["CA", "US", "NL", "PT", "SG"].map((c) => [c, country(c)])} /></div>
          <Check name="compliant" defaultChecked label="The device is compliant" />
        </ActionForm>
      </Section>
      <Section title="Result">
        <div aria-live="polite" className="stack">
          {!result ? <p className="muted">Nobody signs in during a test. Fill in the form and evaluate it.</p> : (
            <><p><Tag tone={OUTCOME[result.outcome][0]}>{OUTCOME[result.outcome][1]}</Tag></p>{result.reportOnlyOutcome !== result.outcome && <p>If the report-only policies were on: {OUTCOME[result.reportOnlyOutcome][1].toLowerCase()}.</p>}
              {result.policies.length === 0 && <p>There are no policies to evaluate.</p>}
              <ul className="actions-list">{result.policies.map((p) => <li key={p.policyId}><div><h3>{p.name}</h3><p>{p.reason} State: {stateName(p.state).toLowerCase()}.</p></div><Tag tone={MATCH[p.match][0]}>{MATCH[p.match][1]}</Tag></li>)}</ul></>
          )}
        </div>
      </Section>
    </div>
  );
}
