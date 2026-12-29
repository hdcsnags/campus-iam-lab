/**
 * The simulated CBS350. A configuration is what the real one is: lines of text grouped by section.
 * The web pages and the CLI both write these lines, so neither can drift from the other.
 */
import type { SwitchConfig, SwitchState } from "../contracts";

export const PORTS = Array.from({ length: 10 }, (_, i) => `gi${i + 1}`);
export const LAGS = ["po1", "po2"];
export const FIRMWARE = { old: "3.2.1.1", lab: "3.9.9.1-lab" } as const;
export const MGMT = { address: "192.0.2.67", mask: "255.255.255.0", router: "192.0.2.254", admin: "192.0.2.50", internet: "198.51.100.80" } as const;
export const SERIES = "CBS350-8FP-E-2G";
export const DEFAULT_OUI: [string, string][] = [["00036b", "Cisco_phone"], ["00096e", "Avaya"], ["000fe2", "H3C_Aolynk"], ["0060b9", "Philips_and_NEC_AG_phone"], ["00d01e", "Pingtel_phone"], ["00e075", "Polycom/Veritel_phone"], ["00e0bb", "3Com_phone"], ["0001e3", "Siemens_AG_phone"]];

/** Section keys: "" global, "vlan database", "interface gi5", "interface vlan 10", "acl NAME", "mal NAME", "pool NAME", "line ssh", "time-range NAME", "rgroup NAME". */
export const lines = (c: SwitchConfig, section = ""): string[] => c[section] ?? [];
export const has = (c: SwitchConfig, section: string, line: string): boolean => lines(c, section).includes(line);
/** Rest of the first line that starts with the prefix. */
export const value = (c: SwitchConfig, section: string, prefix: string): string | undefined => lines(c, section).find((l) => l === prefix || l.startsWith(`${prefix} `))?.slice(prefix.length).trim();
export const sectionsOf = (c: SwitchConfig, prefix: string): string[] => Object.keys(c).filter((k) => k.startsWith(prefix)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
export const iface = (port: string): string => `interface ${port}`;

export const expandVlans = (list: string): number[] => [...new Set(list.split(",").flatMap((p) => {
  const [a, b] = p.split("-").map(Number);
  return b === undefined ? [a!] : Array.from({ length: Math.max(0, Math.min(b, 4094) - a! + 1) }, (_, i) => a! + i);
}))].sort((a, b) => a - b);
export function compactVlans(ids: number[]): string {
  const out: string[] = [];
  const s = [...ids].sort((a, b) => a - b);
  for (let i = 0; i < s.length; i += 1) {
    let j = i;
    while (s[j + 1] === s[j]! + 1) j += 1;
    out.push(j - i > 1 ? `${s[i]}-${s[j]}` : s.slice(i, j + 1).join(","));
    i = j;
  }
  return out.join(",");
}
export const compactPorts = (ports: string[]): string => {
  const gi = ports.filter((p) => p.startsWith("gi")).map((p) => Number(p.slice(2)));
  return [...(gi.length ? [`gi${compactVlans(gi).replace(/,/g, ",gi")}`] : []), ...ports.filter((p) => p.startsWith("po")).map((p) => p.replace("po", "Po"))].join(",");
};

export const vlanIds = (c: SwitchConfig): number[] => [1, ...lines(c, "vlan database").map((l) => Number(l.slice(5)))].sort((a, b) => a - b);
export const vlanName = (c: SwitchConfig, id: number): string => value(c, `interface vlan ${id}`, "name") ?? (id === 1 ? "1" : "");
export const lagOf = (c: SwitchConfig, port: string): string | undefined => { const g = value(c, iface(port), "channel-group"); return g ? `po${g.split(" ")[0]}` : undefined; };
export const mirrorTo = (c: SwitchConfig): string | undefined => value(c, "", "monitor session 1 destination interface");

export type Membership = { mode: "access" | "trunk"; untagged?: number; tagged: number[] };
export function membership(c: SwitchConfig, port: string): Membership {
  if (mirrorTo(c) === port) return { mode: "access", tagged: [] };
  const s = iface(lagOf(c, port) ?? port);
  const all = vlanIds(c);
  if (value(c, s, "switchport mode") !== "trunk") return { mode: "access", untagged: Number(value(c, s, "switchport access vlan") ?? 1), tagged: [] };
  const allowed = value(c, s, "switchport trunk allowed vlan");
  const ok = allowed === undefined || allowed === "all" ? all : expandVlans(allowed).filter((v) => all.includes(v));
  const native = Number(value(c, s, "switchport trunk native vlan") ?? 1);
  return { mode: "trunk", untagged: ok.includes(native) ? native : undefined, tagged: ok.filter((v) => v !== native) };
}

export type Security = { on: boolean; max: number; action: "discard" | "forward" | "discard-shutdown"; mode: string; trap?: string };
export function security(c: SwitchConfig, port: string): Security {
  const main = value(c, iface(port), "port security");
  const row = lines(c, iface(port)).find((l) => /^port security( (discard|forward|discard-shutdown).*)?$/.test(l));
  const word = row?.split(" ")[2];
  return {
    on: main !== undefined && row !== undefined, max: Number(value(c, iface(port), "port security max") ?? 1), mode: value(c, iface(port), "port security mode") ?? "lock",
    action: word === "forward" || word === "discard-shutdown" ? word : "discard", trap: row?.split("trap ")[1],
  };
}

export const num = (ip: string): number => ip.split(".").reduce((t, o) => t * 256 + Number(o), 0);
export const dotted = (n: number): string => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
export const sameNet = (a: string, b: string, mask: string): boolean => { const size = 2 ** 32 - num(mask); return Math.floor(num(a) / size) === Math.floor(num(b) / size); };
export const prefixOf = (mask: string): number => 32 - Math.log2(2 ** 32 - num(mask));

/** Address of the switch in a VLAN. "ip address dhcp" on VLAN 1 always gets the same lease. */
export function svi(c: SwitchConfig, vlan: number): { ip: string; mask: string; dhcp: boolean } | undefined {
  const v = value(c, `interface vlan ${vlan}`, "ip address");
  if (!v) return undefined;
  if (v === "dhcp") return vlan === 1 ? { ip: MGMT.address, mask: MGMT.mask, dhcp: true } : undefined;
  const [ip, mask] = v.split(" ");
  return { ip: ip!, mask: mask!, dhcp: false };
}
export const poolFor = (c: SwitchConfig, vlan: number) => {
  const own = svi(c, vlan);
  if (!own || !has(c, "", "ip dhcp server")) return undefined;
  return sectionsOf(c, "pool ").flatMap((key) => {
    const m = /^low (\S+) high (\S+) (\S+)$/.exec(value(c, key, "address") ?? "");
    return m && sameNet(m[1]!, own.ip, m[3]!) ? [{ name: key.slice(5), low: m[1]!, high: m[2]!, mask: m[3]!, router: value(c, key, "default-router"), dns: value(c, key, "dns-server"), lease: value(c, key, "lease") ?? "1 0" }] : [];
  })[0];
};
export const voiceVlan = (c: SwitchConfig): number => Number(value(c, "", "voice vlan id") ?? 1);
export const voiceState = (c: SwitchConfig): string => value(c, "", "voice vlan state") ?? "disabled";
export const ouiTable = (c: SwitchConfig): [string, string][] => [...DEFAULT_OUI, ...lines(c).filter((l) => l.startsWith("voice vlan oui-table add ")).map((l): [string, string] => { const [o, ...d] = l.slice(25).split(" "); return [o!, d.join(" ")]; })];
export const guestVlan = (c: SwitchConfig): number | undefined => vlanIds(c).find((v) => has(c, `interface vlan ${v}`, "dot1x guest-vlan"));

export const GLOBAL_BASE = ["ip ssh server"];
export const factoryConfig = (): SwitchConfig => ({ "": [...GLOBAL_BASE], "interface vlan 1": ["ip address dhcp"] });
export const freshSwitch = (now: string, bootedAt: string, config: SwitchConfig = factoryConfig()): SwitchState => ({
  running: config, startup: structuredClone(config), session: { mode: "exec" }, bench: [], down: [], facts: [],
  firmware: { active: FIRMWARE.old, inactive: FIRMWARE.old, swapped: false }, bootedAt, locked: false,
  log: [{ time: bootedAt, level: "Notice", text: "%SYSLOG-N-LOGGING: Logging started." }, { time: bootedAt, level: "Informational", text: "%LINK-I-Up:  gi1" }, { time: bootedAt, level: "Informational", text: "%LINK-I-Up:  gi10" }, { time: now, level: "Informational", text: "%AAA-I-CONNECT: New https connection for user admin, source 192.0.2.50 ACCEPTED" }],
});

const HEADS: [RegExp, string][] = [[/^interface gi(\d+)$/, "interface GigabitEthernet$1"], [/^interface po(\d+)$/, "interface Port-Channel$1"], [/^acl (.+)$/, "ip access-list extended $1"], [/^mal (.+)$/, "management access-list $1"], [/^pool (.+)$/, "ip dhcp pool network $1"], [/^rgroup (.+)$/, "radius server group $1"]];
const RANK = ["vlan database", "acl", "mal", "pool", "rgroup", "time-range", "line", "interface vlan", "interface gi", "interface po"];
export function printConfig(c: SwitchConfig, firmware: string, only?: string): string {
  const block = (k: string) => {
    const body = k === "vlan database" ? [`vlan ${compactVlans(vlanIds(c).filter((v) => v !== 1))}`] : lines(c, k);
    return [HEADS.reduce((t, [re, to]) => t.replace(re, to), k), ...body.map((l) => ` ${l}`)].join("\n");
  };
  if (only !== undefined) return lines(c, only).length ? block(only) : "Empty configuration";
  const rank = (k: string) => RANK.findIndex((r) => k.startsWith(r));
  const keys = Object.keys(c).filter((k) => k && (lines(c, k).length > 0 || /^(acl|mal|pool|rgroup|time-range)/.test(k))).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }));
  return ["config-file-header", value(c, "", "hostname") ?? "switch", `v${firmware}`, "CLI v1.0", "@", "!", ...keys.flatMap((k) => [block(k), "!"]), ...lines(c)].join("\n");
}
