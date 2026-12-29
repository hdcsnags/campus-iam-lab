/** Renders the web pages described in pages.ts, plus the few that need their own layout. */
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useLab } from "../../app/store";
import { switchPage } from "../../curriculum/switchMenu";
import type { SwitchState } from "../../domain/contracts";
import { link, plugged, poeUsed } from "../../domain/switch/bench";
import { FIRMWARE, MGMT, PORTS, SERIES } from "../../domain/switch/model";
import { show, uptime } from "../../domain/switch/show";
import { Blade, Grid, LabBox, useAct, useOff } from "../../ui/console";
import { Check, Dialog, ErrorNote, SelectField, TextField } from "../../ui/kit";
import { NotFound } from "../settings";
import { formLines, ge, PAGES, type Field, type Form, type Row, type Table, type Values } from "./pages";
import { Bench } from "./bench";
import { Terminal } from "./terminal";
import { useSession } from "./session";
import { useUnsaved } from "./frame";

function useApply() {
  const a = useAct();
  const set = useSession((s) => s.set);
  const apply = async (lines: string[], exec = false) => {
    const ok = await a.act({ type: "switch.web", lines, ...(exec ? { exec } : {}) });
    if (ok) set({ last: lines });
    return !!ok;
  };
  return { ...a, apply };
}

function Fields({ fields, values, onChange, lab }: { fields: Field[]; values: Values; onChange: (v: Values) => void; lab: SwitchState }) {
  return fields.filter((f) => !f.when || f.when[1] === values[f.when[0]]).map((f) => {
    const set = (v: string) => onChange({ ...values, [f.name]: v });
    if (f.kind === "check") return <div key={f.name}><Check label={f.label} checked={!!values[f.name]} onChange={(e) => set(e.target.checked ? "on" : "")} />{f.hint && <small className="muted">{f.hint}</small>}</div>;
    if (f.kind === "select") return <SelectField key={f.name} label={f.label} hint={f.hint} value={values[f.name] ?? ""} options={typeof f.options === "function" ? f.options(lab) : f.options ?? []} onChange={(e) => set(e.target.value)} />;
    return <TextField key={f.name} name={f.name} label={f.label} hint={f.hint} value={values[f.name] ?? ""} maxLength={80} onChange={(e) => set(e.target.value)} />;
  });
}

function ApplyForm({ form, itemKey = "", onDone, onCancel }: { form: Form; itemKey?: string; onDone?: () => void; onCancel?: () => void }) {
  const sw = useLab((s) => s.lab.switch);
  const notify = useLab((s) => s.notify);
  const { apply, error, busy } = useApply();
  const [before] = useState(() => form.read(sw, itemKey));
  const [v, setV] = useState(before);
  const submit = async () => {
    const lines = formLines(form, before, v, itemKey);
    if (!lines.length) { notify("ok", "Nothing was changed on this page."); return; }
    if (await apply(lines)) onDone?.();
  };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {form.title && <h2>{form.title}</h2>}
      <Fields fields={form.fields} values={v} onChange={setV} lab={sw} />
      <ErrorNote error={error} />
      <div className="dialog-foot"><button className="btn primary" disabled={busy}>Apply</button><button type="button" className="btn" onClick={() => (onCancel ? onCancel() : setV(before))}>{onCancel ? "Close" : "Cancel"}</button></div>
    </form>
  );
}

function TableView({ table, name }: { table: Table; name: string }) {
  const sw = useLab((s) => s.lab.switch);
  const now = useLab((s) => s.lab.now);
  const { apply, error } = useApply();
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<"add" | "edit">();
  const rows = table.rows(sw, now);
  const chosen = rows.find((r) => r.key === sel[0]);
  const pick = !!(table.edit || table.remove || table.act) && rows.length > 0;
  const title = table.title ?? name;
  const nameOf = (r: Row) => r.name ?? r.cells[0] ?? r.key;
  return (
    <section className="sw-table">
      <h2>{title}</h2>
      <Grid label={title} rows={rows} rowKey={(r) => r.key} empty={table.empty} columns={table.heads.map((head, i) => ({ head, cell: (r: Row) => r.cells[i] }))} pageSize={70}
        {...(pick ? { selected: chosen ? [chosen.key] : [], onSelect: setSel, single: true, nameOfRow: nameOf } : {})} />
      <ErrorNote error={error} />
      <div className="row">
        {table.add && <button type="button" className="btn" onClick={() => setOpen("add")}>Add...</button>}
        {table.edit && <button type="button" className="btn" disabled={!chosen} onClick={() => setOpen("edit")}>{table.edit.button ?? "Edit"}...</button>}
        {table.remove && <button type="button" className="btn" disabled={!chosen} onClick={() => void apply(table.remove!(chosen!.key)).then((ok) => ok && setSel([]))}>Delete</button>}
        {table.act && <button type="button" className="btn" disabled={!chosen} onClick={() => void apply(table.act!.exec(chosen!.key), true)}>{table.act.button}</button>}
      </div>
      {open === "add" && <Dialog title={`Add: ${title}`} onClose={() => setOpen(undefined)}><ApplyForm form={table.add!} onDone={() => setOpen(undefined)} onCancel={() => setOpen(undefined)} /></Dialog>}
      {open === "edit" && chosen && <Dialog title={`${table.edit!.button ?? "Edit"}: ${nameOf(chosen)}`} onClose={() => setOpen(undefined)}><ApplyForm form={table.edit!} itemKey={chosen.key} onDone={() => setOpen(undefined)} onCancel={() => setOpen(undefined)} /></Dialog>}
    </section>
  );
}

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="facts">{rows.map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

function Same() {
  const last = useSession((s) => s.last);
  if (!last.length) return null;
  return <LabBox title="The same change in the terminal"><pre className="cli">{last.join("\n")}</pre></LabBox>;
}

export function SwitchPage() {
  const { page: id = "getting-started" } = useParams();
  const sw = useLab((s) => s.lab.switch);
  const now = useLab((s) => s.lab.now);
  if (id === "bench") return <Bench />;
  if (id === "terminal") return <Terminal />;
  const meta = switchPage(id);
  const own = SPECIAL[id];
  const spec = PAGES[id];
  if (!meta || (!own && !spec)) return <NotFound />;
  return (
    <Blade title={meta.title} narrow={!spec?.tables && id !== "system-summary"}>
      {spec?.warn && <div className="note warn">{spec.warn}</div>}
      {own?.()}
      {spec?.facts && <Facts rows={spec.facts(sw, now)} />}
      {spec?.forms?.map((f, i) => <ApplyForm key={`${id}-${i}-${JSON.stringify(f.read(sw, ""))}`} form={f} />)}
      {spec?.tables?.map((t, i) => <TableView key={`${id}-${i}`} table={t} name={meta.title} />)}
      {spec?.note && <p className="muted">{spec.note}</p>}
      <Same />
    </Blade>
  );
}

const SPECIAL: Record<string, () => ReactNode> = {
  "getting-started": () => <Started />, "system-summary": () => <Summary />, "file-operations": () => <Files />, firmware: () => <Firmware />, reboot: () => <Reboot />, "copper-test": () => <Copper />, ping: () => <PingPage />,
};

function Started() {
  const groups: [string, [string, string][]][] = [
    ["Initial Setup", [["ipv4-interface", "Change Device IP Address"], ["vlan-settings", "Create VLAN"], ["port-settings", "Configure Port Settings"]]],
    ["Device Status", [["system-summary", "System Summary"], ["interface-stats", "Port Statistics"], ["ram-log", "View Log"]]],
    ["Quick Access", [["file-operations", "Backup Device Configuration"], ["firmware", "Upgrade Device Software"], ["ipv4-acl", "Create IP-Based ACL"], ["qos-properties", "Configure QoS"], ["span", "Configure SPAN"]]],
  ];
  return <div className="cards">{groups.map(([t, ls]) => <section key={t} className="card"><h2>{t}</h2><ul className="plain">{ls.map(([to, l]) => <li key={to}><Link to={`/switch/${to}`}>{l}</Link></li>)}</ul></section>)}</div>;
}

export function FrontPanel() {
  const sw = useLab((s) => s.lab.switch);
  return (
    <ul className="panel" aria-label="Front panel">{PORTS.map((p) => {
      const state = link(sw, p), on = plugged(sw).find((x) => x.port === p);
      return <li key={p} className={state.toLowerCase()}><span className="led" aria-hidden="true" /><strong>{ge(p)}</strong><span>{state}</span><small>{on?.device.name ?? "Empty"}</small></li>;
    })}</ul>
  );
}

function Summary() {
  const sw = useLab((s) => s.lab.switch);
  const now = useLab((s) => s.lab.now);
  return <><FrontPanel /><Facts rows={[["System Description", `${SERIES} 8-Port Gigabit PoE Managed Switch`], ["Host Name", sw.running[""]?.find((l) => l.startsWith("hostname "))?.slice(9) ?? "switch"], ["System Uptime", uptime(sw, now)], ["Base MAC Address", "00:00:5e:00:53:f0"], ["Firmware Version (Active Image)", sw.firmware.active], ["Firmware Version (Non-active)", sw.firmware.inactive], ["PoE Power Consumption", `${poeUsed(sw).toFixed(1)} W of 120 W`]]} /></>;
}

function Files() {
  const unsaved = useUnsaved();
  const { apply, act, error } = useApply();
  const [op, setOp] = useState("dup");
  const [src, setSrc] = useState("Running Configuration");
  const go = async () => { if (op === "dup") await apply(["copy running-config startup-config"], true); else await act({ type: "switch.file", op: "backup" }); };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      {unsaved && <div className="note warn">The running configuration has changes that are not in the startup configuration. A restart would lose them.</div>}
      <SelectField label="Operation Type" value={op} options={[["bak", "Backup File"], ["dup", "Duplicate"]]} onChange={(e) => setOp(e.target.value)} hint="The real page also has Update File, which loads a configuration from your computer." />
      <SelectField label="Source File Type" value={src} options={[["Running Configuration", "Running Configuration"]]} onChange={(e) => setSrc(e.target.value)} />
      {op === "dup" ? <SelectField label="Destination File Type" options={[["s", "Startup Configuration"]]} /> : <SelectField label="Copy Method" options={[["h", "HTTP/HTTPS"]]} />}
      <ErrorNote error={error} />
      <div className="dialog-foot"><button className="btn primary">Apply</button></div>
    </form>
  );
}

function Firmware() {
  const fw = useLab((s) => s.lab.switch.firmware);
  const { apply, act, error } = useApply();
  const [op, setOp] = useState("up");
  const [file, setFile] = useState("");
  const go = async () => { if (op === "swap") await apply(["boot system inactive-image"], true); else await act({ type: "switch.file", op: "firmware" }); };
  return (
    <>
      <Facts rows={[["Active Firmware Version", fw.active], ["Inactive Firmware Version", fw.inactive], ["Active after reboot", fw.swapped ? fw.inactive : fw.active]]} />
      <form className="form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <SelectField label="Operation Type" value={op} options={[["up", "Update Firmware"], ["swap", "Swap Image"]]} onChange={(e) => setOp(e.target.value)} />
        {op === "up" && <><SelectField label="Copy Method" options={[["h", "HTTP/HTTPS"]]} /><SelectField label="File Name" value={file} options={[["", "Choose a file"], ["f", `image_lab_${FIRMWARE.lab}.bin`]]} onChange={(e) => setFile(e.target.value)} hint="A made-up file. On a real switch, download the image from the vendor and read its release notes first." /></>}
        <ErrorNote error={error} />
        <div className="dialog-foot"><button className="btn primary" disabled={op === "up" && !file}>Apply</button></div>
      </form>
    </>
  );
}

function Reboot() {
  const unsaved = useUnsaved();
  const off = useOff();
  const { apply, error } = useApply();
  const [ask, setAsk] = useState(false);
  return (
    <>
      {unsaved && <div className="note warn">You have unsaved changes. A reboot discards them.</div>}
      <form className="form" onSubmit={(e) => { e.preventDefault(); setAsk(true); }}>
        <SelectField label="Reboot" options={[["now", "Immediate"]]} hint="The real page can also schedule a reboot." />
        <Check label="Restore to Factory Defaults" checked={false} onChange={() => off("Restoring factory defaults")} />
        <ErrorNote error={error} />
        <div className="dialog-foot"><button className="btn primary">Reboot</button></div>
      </form>
      {ask && <Dialog title="Reboot the switch?" onClose={() => setAsk(false)}><p>Everything connected through it, and every phone it powers, goes down until it is back.</p><div className="dialog-foot"><button type="button" className="btn" onClick={() => setAsk(false)}>Cancel</button><button type="button" className="btn primary" onClick={() => void apply(["reload"], true).then(() => setAsk(false))}>OK</button></div></Dialog>}
    </>
  );
}

function Copper() {
  const sw = useLab((s) => s.lab.switch);
  const now = useLab((s) => s.lab.now);
  const { apply, error } = useApply();
  const [port, setPort] = useState("gi5");
  const [done, setDone] = useState("");
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void apply([`test cable-diagnostics tdr interface ${port}`], true).then((ok) => setDone(ok ? port : "")); }}>
      <SelectField label="Interface" value={port} options={PORTS.map((p) => [p, ge(p)] as const)} onChange={(e) => setPort(e.target.value)} hint="The test takes the port down for a moment." />
      <ErrorNote error={error} />
      <div className="dialog-foot"><button className="btn primary">Copper Test</button></div>
      {done && <><h2>Test Results</h2><pre className="cli">{show(sw, ["cable-diagnostics", "tdr", "interface", done], now).text}</pre></>}
    </form>
  );
}

function PingPage() {
  const facts = useLab((s) => s.lab.switch.facts);
  const { apply, error } = useApply();
  const [ip, setIp] = useState<string>("");
  const [done, setDone] = useState("");
  const ok = facts.findLast((f) => f.startsWith(`switch-ping:${done}:`))?.endsWith(":ok");
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void apply([`ping ${ip.trim()}`], true).then((x) => setDone(x ? ip.trim() : "")); }}>
      <TextField label="Destination IP Address/Name" name="ip" value={ip} required hint={`For example ${MGMT.router}, the router`} onChange={(e) => setIp(e.target.value)} />
      <ErrorNote error={error} />
      <div className="dialog-foot"><button className="btn primary">Activate Ping</button></div>
      {done && <Facts rows={[["Target", done], ["Number of Sent Packets", "4"], ["Number of Received Packets", ok ? "4" : "0"], ["Packets Lost", ok ? "0%" : "100%"]]} />}
    </form>
  );
}
