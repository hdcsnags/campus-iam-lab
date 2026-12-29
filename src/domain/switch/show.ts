/** Text the switch prints. Layouts follow the output recorded from a real CBS350 in the source guide; the rest is close but simplified. */
import type { SwitchState } from "../contracts";
import { ms } from "../time";
import { aclNames, leaseOf, link, parseAce, placements, plugged, poeUsed, vlanUp } from "./bench";
import { portName } from "./grammar";
import { compactPorts, compactVlans, guestVlan, has, iface, lagOf, LAGS, lines, membership, mirrorTo, ouiTable, PORTS, prefixOf, printConfig, sectionsOf, security, SERIES, svi, value, vlanIds, vlanName, voiceState, voiceVlan } from "./model";

const yes = (b: boolean, a = "Enabled", z = "Disabled") => (b ? a : z);
const table = (heads: string[], rows: string[][]): string => {
  const w = heads.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const row = (r: string[]) => r.map((x, i) => x.padEnd(w[i]!)).join("  ").trimEnd();
  return [row(heads), w.map((n) => "-".repeat(n)).join("  "), ...rows.map(row)].join("\n");
};
export const DSCP_QUEUE = "2 1 1 1 1 1 1 1 1 3 3 3 3 3 3 3 7 4 4 4 4 4 4 4 7 5 5 5 5 5 5 5 8 6 6 6 6 6 6 6 7 8 8 8 8 8 8 8 7 7 7 7 7 7 7 7 7 7 7 7 7 7 7 7".split(" ").map(Number);
export const qosMode = (s: SwitchState): "Disable" | "Basic" | "Advanced" => (has(s.running, "", "no qos") ? "Disable" : has(s.running, "", "qos advanced") ? "Advanced" : "Basic");
export const uptime = (s: SwitchState, now: string): string => { const m = Math.max(0, Math.round((ms(now) - ms(s.bootedAt)) / 60000)); return `${String(Math.floor(m / 1440)).padStart(2, "0")},${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`; };
const portNo = (p: string) => (p.startsWith("po") ? p.replace("po", "Po") : p);
export const localTime = (s: SwitchState, now: string): string => { const [zone, off] = (value(s.running, "", "clock timezone") ?? "UTC 0").split(" "); return `${new Date(ms(now) + Number(off) * 3600000).toISOString().slice(0, 19).replace("T", " ")} ${zone}`; };

export const vlanTable = (s: SwitchState): { id: number; name: string; tagged: string[]; untagged: string[]; by: string }[] => {
  const c = s.running;
  const used = new Set(PORTS.map((p) => lagOf(c, p)).filter(Boolean));
  const all = [...PORTS.filter((p) => !lagOf(c, p)), ...LAGS.filter((l) => used.has(l))];
  const voice = placements(s).filter((p) => p.tagged);
  return vlanIds(c).map((id) => ({
    id, name: vlanName(c, id), by: id === 1 ? "D" : "S",
    tagged: all.filter((p) => membership(c, p).tagged.includes(id) || voice.some((v) => v.port === p && v.vlan === id)), untagged: all.filter((p) => membership(c, p).untagged === id),
  }));
};
export type Route = { code: string; net: string; via: string };
export const routes = (s: SwitchState): Route[] => {
  const c = s.running;
  const direct = vlanIds(c).flatMap((v) => { const a = svi(c, v); return a && vlanUp(s, v) ? [{ code: "C", net: `${a.ip.split(".").slice(0, 3).join(".")}.0/${prefixOf(a.mask)}`, via: `directly connected, vlan ${v}` }] : []; });
  const fixed = lines(c).filter((l) => l.startsWith("ip route ")).map((l) => { const [, , net, p, via] = l.split(" "); return { code: "S", net: `${net}${p}`, via: `[1/4] via ${via}, vlan 1` }; });
  return [...(svi(c, 1)?.dhcp ? [{ code: "D", net: "0.0.0.0/0", via: "[1/8] via 192.0.2.254, vlan 1" }] : []), ...fixed, ...direct];
};
export type Neighbour = { port: string; device: string; portId: string; system: string; caps: string; ttl: number };
export const neighbours = (s: SwitchState): Neighbour[] => (has(s.running, "", "no lldp run") ? [] : plugged(s).filter((p) => link(s, p.port) === "Up" && !has(s.running, iface(p.port), "no lldp receive")).flatMap((p) => p.device.nics.slice(0, 1).filter((n) => n.kind !== "printer" && p.device.id !== "mini" && p.device.id !== "rogue").map((n) => ({ port: p.port, device: n.mac, portId: n.kind === "router" ? "ge0/3" : n.mac, system: n.name, caps: n.kind === "phone" ? "B,T" : n.kind === "router" ? "B,R" : n.kind === "switch" ? "B" : "O", ttl: 120 }))));
export const bindings = (s: SwitchState) => placements(s).flatMap((p) => { const l = leaseOf(s, p); return l.from === "switch" ? [{ ip: l.ip!, mac: p.mac, name: p.name, port: p.port, vlan: p.vlan! }] : []; });

type Fn = (s: SwitchState, now: string, arg: string) => string;
export const SHOW: { syntax: string; help: string; run: Fn }[] = [
  { syntax: "version", help: "Firmware versions", run: (s) => `Active-image: flash://system/images/image1.bin\n  Version: ${s.firmware.active}\n${s.firmware.active === "3.2.1.1" ? "  Date: 13-Feb-2023\n" : ""}Inactive-image: flash://system/images/_image1.bin\n  Version: ${s.firmware.inactive}` },
  { syntax: "bootvar", help: "Image used at the next start", run: (s) => `Active-image: ${s.firmware.active}\nInactive-image: ${s.firmware.inactive}${s.firmware.swapped ? "\n  Inactive after reboot: Active" : ""}` },
  { syntax: "system", help: "Model, name and uptime", run: (s, now) => `System Description:                       ${SERIES} 8-Port Gigabit PoE Smart Switch\nSystem Up Time (days,hour:min:sec):       ${uptime(s, now)}\nSystem Name:                              ${value(s.running, "", "hostname") ?? "switch"}\nSystem MAC Address:                       00:00:5e:00:53:f0\n\nSource  Status\nFan     OK` },
  { syntax: "interfaces status", help: "Link, speed and duplex", run: (s) => table(["Port", "Type", "Duplex", "Speed", "Neg", "State"], [...PORTS].map((p) => { const up = link(s, p) === "Up"; const type = p === "gi9" || p === "gi10" ? "1G-Combo-C" : "1G-Copper"; return [p, type, up ? "Full" : "--", up ? "1000" : "--", up ? "Enabled" : "--", { Up: "Up", Down: "Down", Shutdown: "Down (admin)", Suspended: "Down (suspended)" }[link(s, p)]]; })) },
  { syntax: "interfaces switchport <port>", help: "VLAN settings of one port", run: (s, _n, p) => { const c = s.running; const m = membership(c, p); return [`Name: ${portNo(p)}`, "Switchport: enable", `Administrative Mode: ${m.mode}`, `Operational Mode: ${p.startsWith("po") || link(s, p) === "Up" ? m.mode : "down"}`, `Access Mode VLAN: ${value(c, iface(p), "switchport access vlan") ?? 1}`, `Trunking Native Mode VLAN: ${value(c, iface(p), "switchport trunk native vlan") ?? 1}`, `Trunking VLANs: ${value(c, iface(p), "switchport trunk allowed vlan") ?? "1-4094"}`].join("\n"); } },
  { syntax: "interfaces access-lists", help: "Where access lists apply", run: (s) => table(["Interface", "ACLs"], vlanIds(s.running).flatMap((v) => { const a = value(s.running, `interface vlan ${v}`, "service-acl input"); return a ? [[`vlan ${v}`, `Ingress: ${a}`]] : []; })) },
  { syntax: "mac address-table", help: "Learned MAC addresses", run: (s) => `Aging time is 300 sec\n\n${table(["Vlan", "Mac Address", "Port", "Type"], placements(s).filter((p) => p.vlan !== undefined).map((p) => [String(p.vlan), p.mac, portNo(lagOf(s.running, p.port) ?? p.port), security(s.running, p.port).on ? "secure" : "dynamic"]))}` },
  { syntax: "running-config interface <port>", help: "One port's configuration", run: (s, _n, p) => printConfig(s.running, s.firmware.active, iface(p)) },
  { syntax: "running-config", help: "Configuration in use now", run: (s) => printConfig(s.running, s.firmware.active) },
  { syntax: "startup-config", help: "Configuration used at the next start", run: (s) => printConfig(s.startup, s.firmware.active) },
  { syntax: "logging", help: "Event log", run: (s) => ["Logging is enabled.", "Buffer Logging: Level Informational", "", ...[...s.log].reverse().slice(0, 40).map((l) => `${l.time.slice(0, 19).replace("T", " ")} :${l.text}`)].join("\n") },
  { syntax: "clock", help: "Time and time zone", run: (s, now) => `${localTime(s, now)}\nTime source is SNTP` },
  { syntax: "vlan", help: "VLANs and their ports", run: (s) => `Created by: D-Default, S-Static, G-GVRP, R-Radius Assigned VLAN, V-Voice VLAN\n\n${table(["Vlan", "Name", "Tagged Ports", "UnTagged Ports", "Created by"], vlanTable(s).map((v) => [String(v.id), v.name, compactPorts(v.tagged), compactPorts(v.untagged), v.by]))}` },
  { syntax: "voice vlan type oui", help: "Telephony OUI settings", run: (s) => [`Administrate Voice VLAN state is ${voiceState(s.running)}`, `The Operational Voice VLAN-ID is ${voiceVlan(s.running)}`, "CoS: 6", "Remark: No", "", "OUI table", table(["MAC Address - Prefix", "Description"], ouiTable(s.running).map(([o, d]) => [o.match(/../g)!.join(":"), d]))].join("\n") },
  { syntax: "voice vlan", help: "Voice VLAN state", run: (s) => `Administrate Voice VLAN state is ${voiceState(s.running)}\nOperational Voice VLAN state is ${voiceState(s.running)}\nBest Local Voice VLAN-ID is ${voiceVlan(s.running)}\nBest Local VPT is 5 (default)\nBest Local DSCP is 46 (default)` },
  { syntax: "qos map dscp-queue", help: "Queue for each DSCP value", run: () => ["Dscp-queue map:", "     d1 : d2 0  1  2  3  4  5  6  7  8  9", "     -------------------------------------", ...Array.from({ length: 7 }, (_, r) => `      ${r} :   ${DSCP_QUEUE.slice(r * 10, r * 10 + 10).map((q) => `0${q}`).join(" ")}`)].join("\n") },
  { syntax: "qos interface <port>", help: "Trust on one port", run: (s, _n, p) => `Ethernet ${p}\nDefault CoS: 0\nTrust mode: ${has(s.running, iface(p), "no qos trust") ? "disable" : "enable"}` },
  { syntax: "qos", help: "QoS mode and trust", run: (s) => (qosMode(s) === "Disable" ? "Qos: disable" : `Qos: ${qosMode(s)} mode\nBasic trust: ${value(s.running, "", "qos trust") ?? "dscp"}`) },
  { syntax: "ports security", help: "Port security settings", run: (s) => table(["Port", "status", "Learning", "Action", "Maximum", "Trap", "Frequency"], PORTS.map((p) => { const x = security(s.running, p); return [p, yes(x.on), x.mode === "max-addresses" ? "Max-Addresses" : x.mode, x.action, String(x.max), yes(!!x.trap), x.trap ?? "-"]; })) },
  { syntax: "errdisable recovery", help: "Automatic recovery", run: (s) => `Timer interval: ${value(s.running, "", "errdisable recovery interval") ?? 300} Seconds\n\n${table(["Reason", "Automatic Recovery"], ["port-security", "stp-bpdu-guard"].map((r) => [r, yes(has(s.running, "", `errdisable recovery cause ${r}`), "Enable", "Disable")]))}` },
  { syntax: "errdisable interfaces", help: "Suspended ports", run: (s) => table(["Interface", "Reason"], s.down.map((d) => [d.port, d.cause])) },
  { syntax: "dot1x interface <port>", help: "802.1X on one port", run: (s, _n, p) => { const c = s.running, i = iface(p), g = guestVlan(c); return [`Authentication is ${yes(has(c, "", "dot1x system-auth-control"), "enabled", "disabled")}`, "Authenticating Servers: Radius", ...(g ? [`Guest VLAN: VLAN ${g}, timeout: immediately`] : []), "", p, ` Authenticator is ${yes(value(c, i, "dot1x port-control") === "auto", "enabled", "disabled")}`, ` Host mode: ${value(c, i, "dot1x host-mode") ?? "multi-host"}`, ` Authentication methods: ${(value(c, i, "dot1x authentication") ?? "802.1x").replace(" ", "+")}`, ` Port Administrated Status: ${value(c, i, "dot1x port-control") ?? "force-authorized"}`, ` Guest VLAN: ${yes(has(c, i, "dot1x guest-vlan enable"), "enabled", "disabled")}`, ` Reauthentication is ${yes(has(c, i, "dot1x reauthentication"), "enabled", "disabled")}`, ` Reauthentication period: ${value(c, i, "dot1x timeout reauth-period") ?? 3600} sec`, " Number of Authorized Hosts: 0"].join("\n"); } },
  { syntax: "radius server configuration", help: "Built-in RADIUS server", run: (s) => `Radius Server Status: ${yes(has(s.running, "", "radius server enable"))}\nAuthentication UDP port: 1812 (default)` },
  { syntax: "radius server group", help: "RADIUS groups", run: (s) => sectionsOf(s.running, "rgroup ").map((k) => { const g = k.slice(7); return `Group ${g}\n  VLAN: ${value(s.running, k, "vlan id") ?? "-"}\n  Privilege Level: 1 (default)\n  Group Users: ${lines(s.running).filter((l) => l.includes(` group ${g} `)).map((l) => l.split(" ")[4]).join(", ")}`; }).join("\n") || "No groups" },
  { syntax: "ip dhcp snooping", help: "DHCP snooping", run: (s) => `DHCP snooping is ${yes(has(s.running, "", "ip dhcp snooping"))}\nDHCP snooping is configured on following VLANs: ${lines(s.running).filter((l) => l.startsWith("ip dhcp snooping vlan ")).map((l) => l.slice(22)).join(",")}\n\n${table(["Interface", "Trusted"], PORTS.filter((p) => has(s.running, iface(p), "ip dhcp snooping trust")).map((p) => [p, "Yes"]))}` },
  { syntax: "ip arp inspection", help: "ARP inspection", run: (s) => `IP ARP inspection is ${yes(has(s.running, "", "ip arp inspection"))}\nIP ARP inspection is configured on following VLANs: ${lines(s.running).filter((l) => l.startsWith("ip arp inspection vlan ")).map((l) => l.slice(23)).join(",")}\n\n${table(["Interface", "Trusted"], PORTS.filter((p) => has(s.running, iface(p), "ip arp inspection trust")).map((p) => [p, "Yes"]))}` },
  { syntax: "ip dhcp binding", help: "Addresses handed out", run: (s) => { const b = bindings(s); return `The number of used (all types) entries is ${b.length}\n\n${table(["IP address", "MAC address", "Host", "Type", "State"], b.map((x) => [x.ip, x.mac, x.name, "Automatic", "Allocated"]))}`; } },
  { syntax: "ip dhcp pool network <word>", help: "One address pool", run: (s, _n, name) => { const k = `pool ${name}`, a = value(s.running, k, "address"); if (!s.running[k]) return "Pool does not exist"; const m = /^low (\S+) high (\S+) (\S+)$/.exec(a ?? ""); const [d, h] = (value(s.running, k, "lease") ?? "1 0").split(" "); return `${table(["Name", "Address range", "Mask", "Lease"], [[name, m ? `${m[1]}-${m[2]}` : "not set", m?.[3] ?? "", `${d}d:${h}h:0m`]])}\nDefault router: ${value(s.running, k, "default-router") ?? ""}\nDNS server: ${value(s.running, k, "dns-server") ?? ""}`; } },
  { syntax: "ip dhcp", help: "DHCP server state", run: (s) => `DHCP server is ${yes(has(s.running, "", "ip dhcp server"), "enabled", "disabled")}.` },
  { syntax: "ip interface", help: "Switch addresses", run: (s) => table(["IP Address", "I/F", "I/F Status", "Type"], vlanIds(s.running).flatMap((v) => { const a = svi(s.running, v); return a ? [[`${a.ip}/${prefixOf(a.mask)}`, `vlan ${v}`, vlanUp(s, v) ? "UP/UP" : "UP/DOWN", a.dhcp ? "DHCP" : "Static"]] : []; })) },
  { syntax: "ip route", help: "Routing table", run: (s) => [`IP Forwarding: ${yes(!has(s.running, "", "no ip routing"), "enabled", "disabled")}`, "Codes: C - connected, S - static, D - DHCP", "", ...routes(s).map((r) => `${r.code}   ${r.net} ${r.code === "C" ? `is ${r.via}` : r.via}`)].join("\n") },
  { syntax: "ip ssh", help: "SSH server", run: (s) => `SSH server ${yes(has(s.running, "", "ip ssh server"), "enabled", "disabled")}. Port: 22\nSSH Password Authentication ${yes(has(s.running, "", "ip ssh password-auth"), "is enabled", "is disabled")}.` },
  { syntax: "ip https", help: "HTTPS server", run: (s) => `HTTPS server ${yes(!has(s.running, "", "no ip http secure-server"), "enabled", "disabled")}. Port: 443\nHTTP server ${yes(!has(s.running, "", "no ip http server"), "enabled", "disabled")}. Port: 80\nCertificate 1 is active. Self-signed.` },
  { syntax: "ip igmp snooping interface <vlan>", help: "IGMP snooping in a VLAN", run: (s, _n, v) => { const c = s.running, q = has(c, "", `ip igmp snooping vlan ${v} querier`); return `IGMP Snooping is globally ${yes(has(c, "", "ip igmp snooping"), "enabled", "disabled")}\nIGMP Snooping Querier is globally ${yes(!has(c, "", "no ip igmp snooping querier"), "enabled", "disabled")}\n\nVLAN ${v}\n  IGMP Snooping is ${yes(has(c, "", `ip igmp snooping vlan ${v}`), "enabled", "disabled")}\n  Automatic learning of Multicast router ports is enabled\n  IGMP Snooping Querier is ${yes(q, "enabled", "disabled")}\n  IGMP Snooping Querier operation state: is ${q && has(c, "", "ip igmp snooping") && vlanUp(s, Number(v)) ? "running" : "not running"}\n  IGMP Snooping Querier version: 2`; } },
  { syntax: "ip igmp snooping groups", help: "Who listens to what", run: () => table(["Vlan", "Group Address", "Source Address", "Include Ports"], []) },
  { syntax: "access-lists", help: "Access lists", run: (s) => aclNames(s.running).map((n) => [`Extended IP access list ${n}`, ...lines(s.running, `acl ${n}`).map((l, i) => { const a = parseAce(l); return `    ${l.replace(/^permit/, "permit ").replace(/^deny/, "deny   ")}${a ? ` ace-priority ${(i + 1) * 20}` : ""}`; })].join("\n")).join("\n") || "No access lists" },
  { syntax: "management access-list", help: "Management access lists", run: (s) => sectionsOf(s.running, "mal ").map((k) => [k.slice(4), "-".repeat(k.length - 4), ...lines(s.running, k)].join("\n")).join("\n\n") || "No management access lists" },
  { syntax: "management access-class", help: "The management list in force", run: (s) => { const v = value(s.running, "", "management access-class"); return v ? `Management access-class is enabled, using access-list ${v}` : "Management access-class is disabled"; } },
  { syntax: "storm-control interface <port>", help: "Storm control on one port", run: (s, _n, p) => [p, ...["broadcast", "multicast"].flatMap((k) => { const v = value(s.running, iface(p), `storm-control ${k} level`); return v ? [`  ${k[0]!.toUpperCase()}${k.slice(1)}`, `    Rate: ${v}%`, "    Action: Drop"] : []; })].join("\n") },
  { syntax: "spanning-tree", help: "Spanning tree state", run: (s) => { const pr = value(s.running, "", "spanning-tree priority") ?? "32768"; const g = [...PORTS.filter((p) => !lagOf(s.running, p)), ...LAGS.filter((l) => PORTS.some((p) => lagOf(s.running, p) === l))]; return `Spanning tree enabled mode: RSTP\n\n  Root ID    Priority:   ${pr}\n             Address:    00:00:5e:00:53:f0\n             This switch is the root\n\nInterfaces\n${table(["Name", "State", "Prio.Nbr", "Cost", "Sts", "Role", "PortFast"], g.map((p) => { const up = p.startsWith("po") ? false : link(s, p) === "Up"; const nbr = p.startsWith("po") ? 1000 + Number(p.slice(2)) : Number(p.slice(2)); return [portNo(p), "enabled", `128.${nbr}`, up ? "20000" : "2000000", up ? "Frw" : "Dsbl", up ? "Desg" : "Dsbl", up ? "Yes" : "No"]; }))}`; } },
  { syntax: "monitor session 1", help: "Port mirroring", run: (s) => `Session 1\n  Destination: ${mirrorTo(s.running) ?? "none"}\n  Sources: ${lines(s.running).filter((l) => l.startsWith("monitor session 1 source")).map((l) => l.slice(35)).join(", ") || "none"}` },
  { syntax: "lldp neighbors", help: "What is on the other end", run: (s) => `Capability codes: B - Bridge, R - Router, W - Wlan Access Point, T - Telephone, O - Other\n\n${table(["Port", "Device ID", "Port ID", "System Name", "Capabilities", "TTL"], neighbours(s).map((n) => [n.port, n.device, n.portId, n.system, n.caps, String(n.ttl)]))}` },
  { syntax: "lldp local <port>", help: "What this switch announces", run: (s, _n, p) => `Device ID: 00:00:5e:00:53:f0\nPort ID: ${p}\nCapabilities: Bridge, Router\nSystem Name: ${value(s.running, "", "hostname") ?? "switch"}\nManagement address: ${svi(s.running, 1)?.ip ?? "none"}\n802.1 PVID: ${membership(s.running, p).untagged ?? "none"}` },
  { syntax: "lldp med configuration", help: "What phones are told", run: (s) => `LLDP MED network-policy voice: ${voiceState(s.running) === "auto-enabled" ? "auto" : "manual"}` },
  { syntax: "cdp neighbors", help: "Cisco neighbours", run: (s) => `Capability Codes: R - Router, S - Switch, H - Host, P - VoIP Phone\n\n${table(["Device ID", "Local Interface", "Capability", "Platform"], has(s.running, "", "no cdp run") ? [] : [["core-rtr", "gi10", "R S", "Lab router"]])}` },
  { syntax: "macro auto ports", help: "Smartport roles", run: (s) => `Smartport is Disabled\nAdministrative Globally Auto Smartport is disabled\n\n${table(["Interface", "Auto Smartport", "Smartport Type"], PORTS.map((p) => [p, yes(!has(s.running, iface(p), "no macro auto smartport"), "enabled", "disabled"), value(s.running, iface(p), "macro auto smartport type") ?? "default"]))}` },
  { syntax: "power inline <port>", help: "Power on one port", run: (s, _n, p) => `${powerTable(s, [p])}\n\nPort standard:             802.3AT\nAdmin power limit (for port power-limit mode): 30.0 watts\nTime range:                ${value(s.running, iface(p), "power inline auto time-range") ?? ""}` },
  { syntax: "power inline", help: "Power over Ethernet", run: (s) => `Port limit mode: Enabled\nNominal Power: 120 W   Consumed Power: ${poeUsed(s).toFixed(1)} W\n\n${powerTable(s, PORTS.slice(0, 8))}` },
  { syntax: "time-range", help: "Schedules", run: (s) => sectionsOf(s.running, "time-range ").map((k) => [k, ...lines(s.running, k)].join("\n")).join("\n\n") || "No time ranges" },
  { syntax: "cable-diagnostics tdr interface <port>", help: "Last cable test", run: (s, _n, p) => (plugged(s).some((x) => x.port === p) ? `Cable on port ${p} is good. Length about ${3 + Number(p.slice(2)) * 2} meters` : `Cable on port ${p} is not connected`) },
];
function powerTable(s: SwitchState, ports: string[]): string {
  return table(["Interface", "Admin", "Oper", "Power (W)", "Class", "Device", "Priority"], ports.map((p) => {
    const w = plugged(s).find((x) => x.port === p)?.device.watts;
    const on = !!w && link(s, p) === "Up" && !has(s.running, iface(p), "power inline never");
    return [p, has(s.running, iface(p), "power inline never") ? "Never" : "Auto", on ? "On" : "Off", on ? `${w}` : "0.0", on ? "2" : "0", "", value(s.running, iface(p), "power inline priority") ?? "low"];
  }));
}

/** Abbreviations work as long as the longest matching command is unique. */
export function show(s: SwitchState, typed: string[], now: string): { text: string; id?: string } {
  if (!typed.length) return { text: "% Incomplete command" };
  let near = false;
  const hits = SHOW.flatMap((x) => {
    const t = x.syntax.split(" ");
    let arg = "", exact = 0;
    const words = t.at(-1) === "<port>" && typed.length === t.length + 1 ? [...typed.slice(0, -2), typed.slice(-2).join("")] : typed;
    for (const [i, part] of t.entries()) {
      const w = words[i];
      if (w === undefined) { near ||= i > 0; return []; }
      if (part === "<port>") { const p = portName(w); if (!p) return []; arg = p; }
      else if (part === "<vlan>") { if (!/^\d+$/.test(w)) return []; arg = w; }
      else if (part === "<word>") arg = w;
      else if (!part.startsWith(w.toLowerCase())) return [];
      else if (part === w.toLowerCase()) exact += 1;
    }
    return words.length === t.length ? [{ x, arg, exact }] : [];
  }).sort((a, b) => b.exact - a.exact);
  const hit = hits[0];
  if (!hit) return { text: near ? "% Incomplete command" : "% Unrecognized command. The lab has the show commands listed by: show ?" };
  if (hits[1]?.exact === hit.exact) return { text: "% Ambiguous command" };
  return { text: hit.x.run(s, now, hit.arg), id: `show ${hit.x.syntax.replace(/<\w+>/, hit.arg)}` };
}
export const vlanList = (s: SwitchState): string => compactVlans(vlanIds(s.running));
