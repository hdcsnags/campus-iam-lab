/** What the network does with a configuration: links, VLAN placement, addresses, reachability and violations. */
import type { SwitchConfig, SwitchState } from "../contracts";
import { ms } from "../time";
import { dotted, guestVlan, has, iface, lagOf, lines, membership, MGMT, mirrorTo, num, ouiTable, poolFor, PORTS, sameNet, sectionsOf, security, svi, value, vlanIds, voiceState, voiceVlan } from "./model";

type Nic = { mac: string; kind: "pc" | "phone" | "printer" | "router" | "switch"; name: string };
export type BenchDevice = { id: string; name: string; what: string; nics: Nic[]; bpdu?: boolean; dhcpServer?: boolean; fixed?: string; watts?: number };
const mac = (n: number) => `00:00:5e:00:53:${n.toString(16).padStart(2, "0")}`;
const pc = (n: number, name: string): Nic => ({ mac: mac(n), kind: "pc", name });
const phone: Nic = { mac: "80:5e:c0:00:53:20", kind: "phone", name: "Desk phone" };

export const DEVICES: BenchDevice[] = [
  { id: "admin", name: "Your admin PC", what: "The computer you manage the switch from. Always on gi1.", nics: [pc(1, "admin-pc")], fixed: "gi1" },
  { id: "core", name: "Uplink to the district network", what: "The router and everything behind it. Always on gi10.", nics: [{ mac: mac(2), kind: "router", name: "core-rtr" }, pc(3, "print-server"), pc(4, "file-server"), pc(5, "ap-hall"), pc(6, "office-pc")], fixed: "gi10" },
  { id: "pc", name: "Staff PC", what: "An ordinary PC, set to get an address automatically.", nics: [pc(16, "staff-pc")] },
  { id: "visitor", name: "Visitor laptop", what: "Belongs to a guest.", nics: [pc(17, "visitor-laptop")] },
  { id: "phone", name: "Desk phone", what: "An IP phone. Its MAC address starts 80:5E:C0.", nics: [phone], watts: 5.2 },
  { id: "desk", name: "Desk phone with a PC behind it", what: "Two devices on one port.", nics: [phone, pc(18, "desk-pc")], watts: 5.2 },
  { id: "mini", name: "Unmanaged switch with three devices", what: "A cheap switch that knows nothing about VLANs.", nics: [pc(19, "room-tv"), pc(20, "room-pc"), pc(21, "room-tablet")] },
  { id: "spare", name: "Another managed switch", what: "Sends spanning tree messages. The same effect as looping a cable back into this switch.", nics: [{ mac: mac(22), kind: "switch", name: "spare-switch" }], bpdu: true },
  { id: "rogue", name: "Home router", what: "Someone brought it from home. It hands out its own addresses.", nics: [{ mac: mac(23), kind: "router", name: "home-router" }], dhcpServer: true },
  { id: "capture", name: "Wireshark PC", what: "Captures whatever its port sends it.", nics: [pc(24, "capture-pc")] },
];
export const deviceById = (id: string): BenchDevice | undefined => DEVICES.find((d) => d.id === id);
export const plugged = (s: SwitchState): { device: BenchDevice; port: string; address?: string }[] => [
  ...DEVICES.filter((d) => d.fixed).map((device) => ({ device, port: device.fixed! })),
  ...s.bench.flatMap((b) => { const device = deviceById(b.device); return device ? [{ device, port: b.port, address: b.address }] : []; }),
];
export type Link = "Up" | "Down" | "Shutdown" | "Suspended";
export function link(s: SwitchState, port: string): Link {
  if (has(s.running, iface(port), "shutdown")) return "Shutdown";
  if (s.down.some((d) => d.port === port)) return "Suspended";
  return plugged(s).some((p) => p.port === port) ? "Up" : "Down";
}

export type Placed = Nic & { device: string; port: string; vlan?: number; tagged: boolean; why: string; static?: string };
/** Which VLAN each attached MAC address ends up in, and why. */
export function placements(s: SwitchState): Placed[] {
  const c = s.running;
  return plugged(s).flatMap(({ device, port, address }) => {
    if (link(s, port) !== "Up") return [];
    const m = membership(c, port);
    const cfg = iface(lagOf(c, port) ?? port);
    const sec = security(c, port);
    return device.nics.map((n, i): Placed => {
      const base = { ...n, device: device.id, port, tagged: false, ...(address && i === device.nics.length - 1 ? { static: address } : {}) };
      if (mirrorTo(c) === port) return { ...base, why: "This port is a mirror destination and carries only copied traffic." };
      if (sec.on && sec.action === "discard" && i >= sec.max) return { ...base, why: "Port security drops this address because the port is at its maximum." };
      if (has(c, "", "dot1x system-auth-control") && value(c, cfg, "dot1x port-control") === "auto") {
        const g = guestVlan(c);
        return g && has(c, cfg, "dot1x guest-vlan enable") ? { ...base, vlan: g, why: "It has not authenticated, so 802.1X put it in the guest VLAN." } : { ...base, why: "It has not authenticated and the port has no guest VLAN, so 802.1X blocks it." };
      }
      if (value(c, cfg, "dot1x port-control") === "force-unauthorized") return { ...base, why: "The port is set to force unauthorized." };
      const v = voiceVlan(c);
      if (n.kind === "phone" && v !== 1) {
        const byOui = voiceState(c) === "oui-enabled" && has(c, cfg, "voice vlan enable") && ouiTable(c).some(([o]) => n.mac.replace(/:/g, "").startsWith(o));
        if (byOui) return { ...base, vlan: v, tagged: true, why: "The switch recognised the manufacturer and put the phone in the voice VLAN." };
        if (voiceState(c) === "auto-enabled" && m.tagged.includes(v)) return { ...base, vlan: v, tagged: true, why: "The switch told the phone its voice VLAN over LLDP-MED." };
      }
      return m.untagged === undefined ? { ...base, why: "Untagged frames have no VLAN on this port." } : { ...base, vlan: m.untagged, why: m.mode === "access" ? `The port is an access port in VLAN ${m.untagged}.` : `Untagged frames land in the native VLAN, ${m.untagged}.` };
    });
  });
}
export const vlanUp = (s: SwitchState, vlan: number): boolean => PORTS.some((p) => { if (link(s, p) !== "Up") return false; const m = membership(s.running, p); return m.untagged === vlan || m.tagged.includes(vlan); }) || placements(s).some((p) => p.vlan === vlan);

const wild = (ip: string, spec: string): boolean => {
  if (spec === "any") return true;
  const [net, w] = spec.split(" ");
  const size = num(w!) + 1;
  return Math.floor(num(ip) / size) === Math.floor(num(net!) / size);
};
export type Packet = { proto: "icmp" | "udp" | "tcp"; src: string; dst: string; port?: number };
const ADDR = "(any|[\\d.]+ [\\d.]+)";
const ACE = new RegExp(`^(permit|deny) (ip|udp|tcp|icmp) ${ADDR}(?: (any|\\d+))? ${ADDR}(?: (any|\\d+))?$`);
export const parseAce = (l: string) => { const m = ACE.exec(l); return m ? { action: m[1]!, proto: m[2]!, src: m[3]!, dst: m[5]!, port: m[6] } : undefined; };
export function aclPermits(c: SwitchConfig, name: string, p: Packet): boolean {
  for (const l of lines(c, `acl ${name}`)) {
    const a = parseAce(l);
    if (a && (a.proto === "ip" || a.proto === p.proto) && wild(p.src, a.src) && wild(p.dst, a.dst) && (!a.port || a.port === "any" || Number(a.port) === p.port)) return a.action === "permit";
  }
  return false;
}
const inbound = (c: SwitchConfig, vlan: number, p: Packet): boolean => { const acl = value(c, `interface vlan ${vlan}`, "service-acl input"); return !acl || aclPermits(c, acl, p); };

export type Lease = { ip?: string; mask?: string; router?: string; from: "static" | "router" | "switch" | "rogue" | "none"; why: string };
export function leaseOf(s: SwitchState, p: Placed): Lease {
  const c = s.running;
  if (p.vlan === undefined) return { from: "none", why: p.why };
  if (p.device === "admin") return { ip: MGMT.admin, mask: MGMT.mask, router: MGMT.router, from: "static", why: "Set by hand." };
  if (p.device === "core") return { ip: p.kind === "router" ? MGMT.router : `192.0.2.${100 + Number(p.mac.slice(-1))}`, mask: MGMT.mask, router: MGMT.router, from: "static", why: "Set by hand." };
  if (p.static) { const own = svi(c, p.vlan); return { ip: p.static, mask: "255.255.255.0", router: own?.ip, from: "static", why: "Set by hand." }; }
  const snoop = has(c, "", "ip dhcp snooping") && has(c, "", `ip dhcp snooping vlan ${p.vlan}`);
  const all = placements(s);
  const rogue = all.find((x) => x.device === "rogue" && x.vlan === p.vlan && x.mac !== p.mac);
  if (rogue && !(snoop && !has(c, iface(rogue.port), "ip dhcp snooping trust"))) return { ip: `203.0.113.${50 + Number.parseInt(p.mac.slice(-2), 16) % 40}`, mask: "255.255.255.0", router: "203.0.113.1", from: "rogue", why: "The home router answered first with its own address range." };
  const order = all.filter((x) => x.vlan === p.vlan && x.device !== "admin" && x.device !== "core" && !x.static).findIndex((x) => x.mac === p.mac);
  const pool = poolFor(c, p.vlan);
  if (pool) {
    if (!inbound(c, p.vlan, { proto: "udp", src: "0.0.0.0", dst: "255.255.255.255", port: 67 })) return { from: "none", why: "The access list drops the request for an address." };
    return { ip: dotted(num(pool.low) + Math.max(0, order)), mask: pool.mask, router: pool.router, from: "switch", why: `The switch's own DHCP server answered from pool ${pool.name}.` };
  }
  const up = membership(c, "gi10");
  if (p.vlan === 1 && link(s, "gi10") === "Up" && up.untagged === 1) return snoop && !has(c, "interface gi10", "ip dhcp snooping trust") ? { from: "none", why: "DHCP snooping dropped the router's reply, because the uplink is not trusted." } : { ip: `192.0.2.${120 + Math.max(0, order)}`, mask: MGMT.mask, router: MGMT.router, from: "router", why: "The district router answered." };
  return { from: "none", why: `Nothing in VLAN ${p.vlan} hands out addresses.` };
}

export type Reach = { ok: boolean; why: string };
/** Ping from one attached device. Explains the first thing that stops it. */
export function ping(s: SwitchState, deviceId: string, target: string): Reach {
  const c = s.running;
  const all = placements(s);
  const from = all.filter((p) => p.device === deviceId).at(-1);
  if (!from) return { ok: false, why: "The device has no link. Check that it is plugged in and the port is up." };
  if (from.vlan === undefined) return { ok: false, why: from.why };
  const me = leaseOf(s, from);
  if (!me.ip) return { ok: false, why: `The device has no address. ${me.why}` };
  if (me.from === "rogue") return { ok: false, why: "The device is using an address from the home router, so it is on the wrong network." };
  const gate = vlanIds(c).find((v) => svi(c, v)?.ip === target);
  const far = all.find((p) => p.mac !== from.mac && leaseOf(s, p).ip === target);
  const vlanOfTarget = gate ?? far?.vlan ?? (target === MGMT.internet ? 0 : undefined);
  if (vlanOfTarget === undefined) return { ok: false, why: `Nothing on this network answers as ${target}.` };
  const packet: Packet = { proto: "icmp", src: me.ip, dst: target };
  if (vlanOfTarget === from.vlan) {
    if (gate && !inbound(c, from.vlan, packet)) return { ok: false, why: "The access list on this VLAN denies it." };
    if (far && has(c, iface(from.port), "switchport protected-port") && has(c, iface(far.port), "switchport protected-port") && far.port !== from.port) return { ok: false, why: "Both ports are protected, so they cannot reach each other." };
    return { ok: true, why: `Both are in VLAN ${from.vlan}, so the switch forwards the frame directly.` };
  }
  if (from.vlan === 1 && target === MGMT.internet) return { ok: true, why: "The district router forwards it." };
  const own = svi(c, from.vlan);
  if (!own) return { ok: false, why: `VLAN ${from.vlan} has no gateway. The switch has no address in it.` };
  if (has(c, "", "no ip routing")) return { ok: false, why: "IPv4 routing is off on the switch." };
  if (!sameNet(me.ip, own.ip, own.mask)) return { ok: false, why: `The device's address is not in the same network as its gateway, ${own.ip}.` };
  if (me.router !== own.ip && from.vlan !== 1) return { ok: false, why: "The device's default gateway is not the switch." };
  if (!inbound(c, from.vlan, packet)) return { ok: false, why: `Access list ${value(c, `interface vlan ${from.vlan}`, "service-acl input")} on VLAN ${from.vlan} denies it.` };
  if (vlanOfTarget !== 0 && !svi(c, vlanOfTarget)) return { ok: false, why: `The switch has no address in VLAN ${vlanOfTarget}, so it cannot route there.` };
  if (target === MGMT.internet && !svi(c, 1)?.dhcp && !lines(c).some((l) => l.startsWith("ip route 0.0.0.0 /0 "))) return { ok: false, why: "The switch has no default route, so it does not know the way out." };
  return { ok: true, why: `The switch routed it from VLAN ${from.vlan}${vlanOfTarget ? ` to VLAN ${vlanOfTarget}` : " to the district router"}.` };
}

/** Can the admin PC still manage the switch? Undefined means yes. */
export function lockout(s: SwitchState): string | undefined {
  const c = s.running;
  const at = svi(c, 1);
  const me = placements(s).find((p) => p.device === "admin");
  if (!me) return "The port your admin PC uses is down.";
  if (me.vlan !== 1) return `Your admin PC is no longer in the management VLAN. ${me.why}`;
  if (!at || !sameNet(at.ip, MGMT.admin, at.mask)) return "The switch no longer has an address your PC can reach.";
  const cls = value(c, "", "management access-class");
  if (cls && cls !== "") {
    const rule = lines(c, `mal ${cls}`).find((l) => { const m = /^(?:permit|deny)(?: ip-source (\S+) mask (\S+))?$/.exec(l); return m && (!m[1] || sameNet(m[1], MGMT.admin, m[2]!)); });
    if (!rule?.startsWith("permit")) return `Management access list ${cls} does not allow your PC.`;
  }
  if (has(c, "", "no ip http server") && has(c, "", "no ip http secure-server") && !has(c, "", "ip ssh server")) return "Web and SSH management are all switched off.";
  return undefined;
}

export const fact = (s: SwitchState, f: string): SwitchState => (s.facts.includes(f) ? s : { ...s, facts: [...s.facts, f].slice(-400) });
export const note = (s: SwitchState, now: string, level: string, text: string): SwitchState => ({ ...s, log: [...s.log, { time: now, level, text }].slice(-250) });

/** Run after every change: shut ports that break a rule, bring back the ones whose timer ended, notice a lockout. */
export function settle(input: SwitchState, now: string): SwitchState {
  let s = input;
  const c = s.running;
  const every = Number(value(c, "", "errdisable recovery interval") ?? 300);
  for (const d of s.down) {
    if (!has(c, "", `errdisable recovery cause ${d.cause}`) || ms(now) - ms(d.at) < every * 1000) continue;
    s = fact(note({ ...s, down: s.down.filter((x) => x !== d) }, now, "Informational", `%LINK-I-Up:  ${d.port}`), `recovered:${d.port}`);
  }
  for (const { device, port } of plugged(s)) {
    if (link(s, port) !== "Up") continue;
    const sec = security(c, port);
    const shut = (cause: string, text: string) => { s = fact(note({ ...s, down: [...s.down, { port, cause, at: now }] }, now, "Warning", text), `violation:${cause}:${port}`); };
    if (sec.on && device.nics.length > sec.max) {
      if (sec.action === "discard-shutdown") shut("port-security", `%LINK-W-PORT_SUSPENDED: Port ${port} suspended by port-security`);
      else s = fact(s, `violation:port-security:${port}`);
    } else if (device.bpdu && has(c, iface(lagOf(c, port) ?? port), "spanning-tree bpduguard enable")) shut("stp-bpdu-guard", `%LINK-W-PORT_SUSPENDED: Port ${port} suspended by stp-bpdu-guard`);
  }
  const why = lockout(s);
  if (why && !s.locked) s = fact({ ...s, locked: true, session: { mode: "exec" } }, "lockout");
  return s;
}
/** Power lost or reload: everything unsaved is gone. */
export function reboot(s: SwitchState, now: string): SwitchState {
  const fw = s.firmware.swapped ? { active: s.firmware.inactive, inactive: s.firmware.active, swapped: false } : s.firmware;
  const up: SwitchState = { ...s, running: structuredClone(s.startup), session: { mode: "exec" }, down: [], locked: false, bootedAt: now, firmware: fw, log: [] };
  return settle(fact(note(note(up, now, "Notice", "%INIT-I-InitCompleted: Initialization task is completed"), now, "Informational", "%LINK-I-Up:  gi1, gi10"), "rebooted"), now);
}
export const poeUsed = (s: SwitchState): number => plugged(s).filter((p) => link(s, p.port) === "Up" && value(s.running, iface(p.port), "power inline never") === undefined).reduce((t, p) => t + (p.device.watts ?? 0), 0);
export const aclNames = (c: SwitchConfig): string[] => sectionsOf(c, "acl ").map((k) => k.slice(4));
