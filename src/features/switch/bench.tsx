/** The physical side of the lab: what is plugged in where, and what each device can reach. */
import { useState } from "react";
import { useLab } from "../../app/store";
import { DEVICES, leaseOf, link, placements, plugged, type BenchDevice, type Reach } from "../../domain/switch/bench";
import { MGMT, PORTS } from "../../domain/switch/model";
import { Blade, LabBox, useAct } from "../../ui/console";
import { ErrorNote, SelectField, Tag, TextField } from "../../ui/kit";
import { FrontPanel } from "./web";
import { PowerCycle } from "./frame";
import { ge } from "./pages";

export function Bench() {
  return (
    <Blade title="Bench" subtitle="The switch on the table in front of you. Plug things in and see what the network does.">
      <LabBox title="Front panel"><FrontPanel /><div className="row"><PowerCycle /><span className="muted">Restarts it from the last saved configuration.</span></div></LabBox>
      <LabBox title="Devices"><div className="cards">{DEVICES.map((d) => <Device key={d.id} d={d} />)}</div></LabBox>
    </Blade>
  );
}

const FROM = { static: "set by hand", router: "from the district router", switch: "from the switch", rogue: "from the home router. Wrong network", none: "" };
function Device({ d }: { d: BenchDevice }) {
  const sw = useLab((s) => s.lab.switch);
  const { act, error } = useAct();
  const here = plugged(sw).find((p) => p.device.id === d.id);
  const [port, setPort] = useState("");
  const [address, setAddress] = useState("");
  const [target, setTarget] = useState("");
  const [result, setResult] = useState<Reach & { target: string }>();
  const free = PORTS.filter((p) => !plugged(sw).some((x) => x.port === p));
  const state = here && link(sw, here.port);
  const nics = placements(sw).filter((p) => p.device === d.id);
  const known = [...new Set([...(d.fixed ? [] : ["10.10.10.1", "10.10.30.1"]), MGMT.address, MGMT.router, MGMT.internet])];
  return (
    <section className="card" aria-label={d.name}>
      <div className="card-head"><h3>{d.name}</h3>{here ? <Tag tone={state === "Up" ? "good" : "bad"}>{ge(here.port)} {state}</Tag> : <Tag tone="idle">Unplugged</Tag>}</div>
      <p className="muted">{d.what}</p>
      {here && state === "Suspended" && <p>The switch shut this port. Unplug the device, then reactivate the port under Port Management, Error Recovery Settings.</p>}
      {nics.map((n) => { const l = leaseOf(sw, n); return <p key={n.mac}><strong>{n.name}</strong> <span className="mono">{n.mac}</span><br />{n.vlan === undefined ? "No VLAN. " : `VLAN ${n.vlan}. `}{n.why}<br />{l.ip ? `Address ${l.ip}, ${FROM[l.from]}.` : n.vlan === undefined ? "" : `No address. ${l.why}`}</p>; })}
      {!d.fixed && (here
        ? <div className="row"><button type="button" className="btn small" onClick={() => { setResult(undefined); void act({ type: "switch.plug", device: d.id, port: null }); }}>Unplug<span className="sr"> {d.name}</span></button></div>
        : <form className="form" onSubmit={(e) => { e.preventDefault(); void act({ type: "switch.plug", device: d.id, port: port || free[0]!, ...(address.trim() ? { address: address.trim() } : {}) }); }}>
          <SelectField label="Port" value={port || free[0]} options={free.map((p) => [p, ge(p)] as const)} onChange={(e) => setPort(e.target.value)} />
          {["pc", "visitor"].includes(d.id) && <TextField label="Address" name="address" value={address} hint="Leave empty to use DHCP" onChange={(e) => setAddress(e.target.value)} />}
          <div className="row"><button className="btn small">Plug in<span className="sr"> {d.name}</span></button></div>
        </form>)}
      {here && ["admin", "pc", "visitor", "desk"].includes(d.id) && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); const t = target.trim(); void act({ type: "switch.test", device: d.id, target: t }, true).then((r) => setResult(r ? { ...(r.data as Reach), target: t } : undefined)); }}>
          <TextField label="Ping" name="target" value={target} list={`t-${d.id}`} required hint="An address, such as 198.51.100.80 on the internet" onChange={(e) => setTarget(e.target.value)} />
          <datalist id={`t-${d.id}`}>{known.map((k) => <option key={k} value={k} />)}</datalist>
          <div className="row"><button className="btn small">Ping<span className="sr"> from {d.name}</span></button></div>
          {result && <p role="status"><Tag tone={result.ok ? "good" : "bad"}>{result.ok ? "Reply" : "No reply"}</Tag> {result.target}. {result.why}</p>}
        </form>
      )}
      <ErrorNote error={error} />
    </section>
  );
}
