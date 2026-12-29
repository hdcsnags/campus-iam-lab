/** Command grammar for the subset of the CBS350 CLI the lab teaches. Every configuration line, abbreviation and help list comes from this table. */
export type Mode = "config" | "port" | "vlanif" | "vlandb" | "acl" | "mal" | "pool" | "rgroup" | "timerange" | "line";
export type Rule = {
  mode: Mode; syntax: string[]; help: string;
  /** Lines with the same key replace each other. */
  key: string;
  /** Several lines with this key may exist. */
  multi?: boolean;
  /** Factory value: storing it removes the line, as the real running configuration does. */
  isDefault?: boolean;
  /** On by default, so "no" is what gets stored. */
  onByDefault?: boolean;
  /** Exists only for "no". */
  noOnly?: boolean;
  /** Opens this mode instead of storing a line. */
  enters?: Mode;
};
const r = (mode: Mode, syntax: string, help: string, x: Partial<Rule> = {}): Rule => {
  const t = syntax.split(" ");
  const cut = t.findIndex((w) => w.startsWith("<"));
  return { mode, syntax: t, help, key: (cut < 0 ? t : t.slice(0, cut)).join(" "), ...x };
};
const N = { noOnly: true };
const D = { isDefault: true }, M = { multi: true }, ON = { onByDefault: true };

export const RULES: Rule[] = [
  r("config", "hostname <word>", "Name the switch"),
  r("config", "vlan database", "Create and delete VLANs", { enters: "vlandb" }),
  r("config", "interface range <ports>", "Configure several ports", { enters: "port" }),
  r("config", "interface vlan <vlan>", "Configure a VLAN interface", { enters: "vlanif" }),
  r("config", "interface <port>", "Configure a port", { enters: "port" }),
  r("config", "voice vlan id <vlan>", "Set the voice VLAN"),
  r("config", "voice vlan state oui-enabled", "Recognise phones by manufacturer", { key: "voice vlan state" }),
  r("config", "voice vlan state auto-enabled", "Tell phones their VLAN over LLDP-MED", { key: "voice vlan state" }),
  r("config", "voice vlan state disabled", "Voice VLAN off", { key: "voice vlan state", ...D }),
  r("config", "voice vlan oui-table add <oui> <text>", "Add a phone manufacturer", { key: "voice vlan oui-table", ...M }),
  r("config", "qos basic", "QoS basic mode", { key: "qos", ...ON }),
  r("config", "qos advanced", "QoS advanced mode", { key: "qos" }),
  r("config", "qos trust dscp", "Trust DSCP", { key: "qos trust", ...D }),
  r("config", "qos trust cos", "Trust CoS/802.1p", { key: "qos trust" }),
  r("config", "qos trust cos-dscp", "Trust CoS/802.1p-DSCP", { key: "qos trust" }),
  r("config", "dot1x system-auth-control", "Turn on 802.1X"),
  r("config", "errdisable recovery cause port-security", "Recover ports shut by port security", { key: "errdisable recovery cause", ...M }),
  r("config", "errdisable recovery cause stp-bpdu-guard", "Recover ports shut by BPDU guard", { key: "errdisable recovery cause", ...M }),
  r("config", "errdisable recovery interval <num>", "Seconds before a port recovers"),
  r("config", "radius-server host <ip> key <word> priority <num> usage <word>", "Add a RADIUS server", { ...M }),
  r("config", "radius-server host <ip> key <word>", "Add a RADIUS server", { ...M }),
  r("config", "radius-server host <ip>", "Add a RADIUS server", { ...M }),
  r("config", "radius server enable", "Built-in RADIUS server"),
  r("config", "radius server nas secret key <word> default", "Default key for RADIUS clients", { key: "radius server nas secret" }),
  r("config", "radius server nas secret default", "Remove the default key", { key: "radius server nas secret", ...N }),
  r("config", "radius server group <word>", "Configure a RADIUS group", { enters: "rgroup" }),
  r("config", "radius server user username <word> group <word> password <word>", "Add a RADIUS user", M),
  r("config", "radius server user username <word>", "A RADIUS user", { ...M, ...N }),
  r("config", "ip dhcp snooping vlan <vlan>", "Snoop DHCP in a VLAN", M),
  r("config", "ip dhcp snooping", "Turn on DHCP snooping"),
  r("config", "ip dhcp server", "Turn on the DHCP server"),
  r("config", "ip dhcp pool network <word>", "Configure an address pool", { enters: "pool" }),
  r("config", "ip dhcp excluded-address <ip> <ip>", "Addresses never handed out", M),
  r("config", "ip arp inspection vlan <vlan>", "Inspect ARP in a VLAN", M),
  r("config", "ip arp inspection", "Turn on ARP inspection"),
  r("config", "ip source-guard", "Turn on IP source guard"),
  r("config", "ip route <ip> <prefix> <ip>", "Add a static route", M),
  r("config", "ip routing", "Route between VLANs", ON),
  r("config", "ip access-list extended <word>", "Configure an access list", { enters: "acl" }),
  r("config", "ip ssh server", "Turn on SSH"),
  r("config", "ip ssh password-auth", "Let SSH itself check passwords"),
  r("config", "ip http server", "Web management over HTTP", ON),
  r("config", "ip http secure-server", "Web management over HTTPS", ON),
  r("config", "ip igmp snooping vlan <vlan> querier", "Ask who still wants each stream", { key: "ip igmp snooping querier-vlan", ...M }),
  r("config", "ip igmp snooping vlan <vlan>", "Snoop IGMP in a VLAN", M),
  r("config", "ip igmp snooping querier", "Allow queriers", ON),
  r("config", "ip igmp snooping", "Turn on IGMP snooping"),
  r("config", "bridge multicast filtering", "Filter multicast"),
  r("config", "spanning-tree priority <num>", "Bridge priority, in steps of 4096"),
  r("config", "spanning-tree loopback-guard", "Shut looped ports"),
  r("config", "monitor session <num> destination interface <port>", "Where mirrored traffic goes", { key: "monitor destination" }),
  r("config", "monitor session <num> destination", "Remove the mirror destination", { key: "monitor destination", ...N }),
  r("config", "monitor session <num> source interface <port> both", "Port to mirror", { key: "monitor source", ...M }),
  r("config", "monitor session <num> source interface <port> rx", "Mirror received traffic", { key: "monitor source", ...M }),
  r("config", "monitor session <num> source interface <port> tx", "Mirror sent traffic", { key: "monitor source", ...M }),
  r("config", "monitor session <num> source interface <port>", "Port to mirror", { key: "monitor source", ...M }),
  r("config", "passwords aging <num>", "Days before a password expires"),
  r("config", "clock timezone <word> <offset>", "Time zone"),
  r("config", "logging host <ip>", "Send logs to a server", M),
  r("config", "management access-list <word>", "Configure a management access list", { enters: "mal" }),
  r("config", "management access-class <word>", "Enforce a management access list"),
  r("config", "snmp-server group <word> v3 priv read <word>", "SNMPv3 group", M),
  r("config", "time-range <word>", "Configure a time range", { enters: "timerange" }),
  r("config", "line ssh", "SSH session settings", { enters: "line" }), r("config", "line console", "Console session settings", { enters: "line" }),
  r("config", "lldp run", "Turn on LLDP", ON), r("config", "cdp run", "Turn on CDP", ON),

  r("port", "description <text>", "Label the port"),
  r("port", "shutdown", "Turn the port off"),
  r("port", "switchport mode access", "One untagged VLAN", { key: "switchport mode", ...D }),
  r("port", "switchport mode trunk", "Several VLANs", { key: "switchport mode" }),
  r("port", "switchport access vlan <vlan>", "VLAN of an access port"),
  r("port", "switchport trunk native vlan <vlan>", "Untagged VLAN of a trunk"),
  r("port", "switchport trunk allowed vlan <vlans>", "VLANs a trunk carries"),
  r("port", "switchport protected-port", "Isolate from other protected ports"),
  r("port", "voice vlan enable", "Join the voice VLAN when a phone is seen"),
  r("port", "qos trust", "Trust markings on this port", ON),
  r("port", "port security max <num>", "Most addresses allowed"),
  r("port", "port security mode max-addresses", "Limited dynamic lock", { key: "port security mode" }),
  r("port", "port security mode secure permanent", "Keep addresses across reboots", { key: "port security mode" }),
  r("port", "port security mode secure delete-on-reset", "Forget addresses on reboot", { key: "port security mode" }),
  r("port", "port security mode lock", "Classic lock", { key: "port security mode", ...D }),
  r("port", "port security discard-shutdown trap <num>", "Shut the port on a violation", { key: "port security" }),
  r("port", "port security discard-shutdown", "Shut the port on a violation", { key: "port security" }),
  r("port", "port security discard trap <num>", "Drop extra devices", { key: "port security" }),
  r("port", "port security discard", "Drop extra devices", { key: "port security" }),
  r("port", "port security forward", "Let extra devices through", { key: "port security" }),
  r("port", "port security", "Turn on port security"),
  r("port", "spanning-tree portfast auto", "Edge port, detected", { key: "spanning-tree portfast", ...D }),
  r("port", "spanning-tree portfast", "Edge port"),
  r("port", "spanning-tree bpduguard enable", "Shut if a switch is attached", { key: "spanning-tree bpduguard" }),
  r("port", "spanning-tree bpduguard disable", "BPDU guard off", { key: "spanning-tree bpduguard", ...D }),
  r("port", "storm-control broadcast level <num>", "Broadcast limit, percent"),
  r("port", "storm-control multicast level <num>", "Multicast limit, percent"),
  r("port", "ip dhcp snooping trust", "Accept DHCP replies here"), r("port", "ip arp inspection trust", "Do not check ARP here"), r("port", "ip source-guard", "Check source addresses here"),
  r("port", "dot1x port-control auto", "Require authentication", { key: "dot1x port-control" }),
  r("port", "dot1x port-control force-authorized", "Always open", { key: "dot1x port-control", ...D }),
  r("port", "dot1x port-control force-unauthorized", "Always closed", { key: "dot1x port-control" }),
  r("port", "dot1x host-mode multi-sessions", "Authenticate each device", { key: "dot1x host-mode" }),
  r("port", "dot1x host-mode multi-host", "One login opens the port", { key: "dot1x host-mode", ...D }),
  r("port", "dot1x host-mode single-host", "One device only", { key: "dot1x host-mode" }),
  r("port", "dot1x authentication 802.1x mac", "802.1X, then MAC address", { key: "dot1x authentication" }),
  r("port", "dot1x authentication mac", "MAC address only", { key: "dot1x authentication" }),
  r("port", "dot1x authentication 802.1x", "802.1X only", { key: "dot1x authentication", ...D }),
  r("port", "dot1x guest-vlan enable", "Use the guest VLAN", { key: "dot1x guest-vlan" }),
  r("port", "dot1x reauthentication", "Check again periodically"),
  r("port", "dot1x timeout reauth-period <num>", "Seconds between checks"),
  r("port", "dot1x radius-attributes vlan", "Let RADIUS choose the VLAN"),
  r("port", "channel-group <num> mode auto", "Join a LAG with LACP", { key: "channel-group" }), r("port", "channel-group <num> mode on", "Join a static LAG", { key: "channel-group" }),
  r("port", "power inline auto time-range <word>", "Power on a schedule", { key: "power inline auto" }), r("port", "power inline auto", "Supply power", D), r("port", "power inline never", "Never supply power", { key: "power inline auto" }),
  r("port", "power inline priority critical", "Keep power longest", { key: "power inline priority" }), r("port", "power inline priority high", "Keep power longer", { key: "power inline priority" }), r("port", "power inline priority low", "First to lose power", { key: "power inline priority", ...D }),
  r("port", "macro auto smartport type <word>", "Apply a ready-made role"),
  r("port", "macro auto smartport", "Allow Auto Smartport", ON),
  r("port", "lldp transmit", "Send LLDP", ON), r("port", "lldp receive", "Listen for LLDP", ON), r("port", "cdp enable", "CDP on this port", ON),

  r("vlanif", "name <word>", "Name the VLAN"),
  r("vlanif", "ip address dhcp", "Get an address from DHCP", { key: "ip address" }),
  r("vlanif", "ip address <ip> <mask>", "Set a static address"),
  r("vlanif", "ip address", "Remove the address", N),
  r("vlanif", "dot1x guest-vlan", "Make this the guest VLAN"),
  r("vlanif", "service-acl input <word>", "Apply an access list to arriving traffic"),
  r("vlandb", "vlan <vlans>", "Create VLANs", M),
  r("acl", "permit udp <addr> <aport> <addr> <aport>", "Allow UDP", { key: "ace", ...M }), r("acl", "permit tcp <addr> <aport> <addr> <aport>", "Allow TCP", { key: "ace", ...M }), r("acl", "permit icmp <addr> <addr>", "Allow ping", { key: "ace", ...M }), r("acl", "permit ip <addr> <addr>", "Allow any protocol", { key: "ace", ...M }),
  r("acl", "deny udp <addr> <aport> <addr> <aport>", "Block UDP", { key: "ace", ...M }), r("acl", "deny tcp <addr> <aport> <addr> <aport>", "Block TCP", { key: "ace", ...M }), r("acl", "deny icmp <addr> <addr>", "Block ping", { key: "ace", ...M }), r("acl", "deny ip <addr> <addr>", "Block any protocol", { key: "ace", ...M }),
  r("mal", "permit ip-source <ip> mask <mask>", "Allow a network", { key: "rule", ...M }), r("mal", "deny ip-source <ip> mask <mask>", "Block a network", { key: "rule", ...M }), r("mal", "permit", "Allow everyone", { key: "rule", ...M }), r("mal", "deny", "Block everyone", { key: "rule", ...M }),
  r("pool", "address low <ip> high <ip> <mask>", "Addresses to hand out", { key: "address" }), r("pool", "default-router <ip>", "Gateway to hand out"), r("pool", "dns-server <ip>", "DNS server to hand out"), r("pool", "lease <num> <num>", "Lease length, days and hours"),
  r("rgroup", "vlan id <vlan>", "VLAN for this group"),
  r("timerange", "periodic list <time> to <time> <text>", "Weekly hours", M),
  r("line", "exec-timeout <num>", "Minutes before an idle session ends"),
];

const IP = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const vlanOk = (s: string) => /^\d{1,4}$/.test(s) && Number(s) >= 1 && Number(s) <= 4094;
const isMask = (s: string) => IP.test(s) && /^1+0*$/.test(s.split(".").map((o) => Number(o).toString(2).padStart(8, "0")).join(""));
/** Accepts gi5, GE5, GigabitEthernet5, g5, po1, Port-channel1. */
export function portName(s: string): string | undefined {
  const m = /^(g|gi|ge|gig|gigabitethernet|po|port-channel)(\d+)$/i.exec(s);
  if (!m) return undefined;
  const n = Number(m[2]);
  return /^p/i.test(m[1]!) ? (n >= 1 && n <= 8 ? `po${n}` : undefined) : n >= 1 && n <= 10 ? `gi${n}` : undefined;
}
export function portRange(s: string): string[] | undefined {
  const out: string[] = [];
  for (const part of s.split(",")) {
    const m = /^([a-z-]+?)(\d+)-(?:[a-z]+)?(\d+)$/i.exec(part);
    const names = m ? Array.from({ length: Math.max(0, Number(m[3]) - Number(m[2]) + 1) }, (_, i) => portName(`${m[1]}${Number(m[2]) + i}`)) : [portName(part)];
    if (!names.length || names.includes(undefined)) return undefined;
    out.push(...(names as string[]));
  }
  return out;
}
export const HELP: Record<string, string> = { word: "WORD", text: "TEXT", ip: "A.B.C.D", mask: "A.B.C.D  subnet mask", vlan: "<1-4094>", vlans: "VLAN list, such as 10,20", num: "NUMBER", port: "gi1-gi10 or Port-channel", ports: "Range, such as gi3-4", addr: "any, or address and wildcard mask", aport: "any, or a port number", oui: "Six hex digits", prefix: "/0-/32", offset: "Hours from UTC", time: "HH:MM" };

/** Reads one parameter. Returns its stored form and how many words it used. */
function param(type: string, words: string[]): [string, number] | undefined {
  const w = words[0];
  if (!w) return undefined;
  const one = (ok: boolean, v = w): [string, number] | undefined => (ok ? [v, 1] : undefined);
  switch (type) {
    case "text": return [words.join(" ").replace(/^"(.*)"$/, "$1").slice(0, 160), words.length];
    case "word": return one(/^[\w./:@-]{1,60}$/.test(w));
    case "ip": return one(IP.test(w));
    case "mask": return one(isMask(w));
    case "vlan": return one(vlanOk(w), String(Number(w)));
    case "vlans": return one(w === "all" || w.split(",").every((p) => p.split("-").every(vlanOk) && p.split("-").length <= 2));
    case "num": return one(/^\d{1,8}$/.test(w), String(Number(w)));
    case "port": { const p = portName(words.length > 1 && /^(gi|gigabitethernet|port-channel)$/i.test(w) ? w + words[1] : w); return p ? [p, portName(w) ? 1 : 2] : undefined; }
    case "ports": { const p = portRange(w); return p ? [p.join(","), 1] : undefined; }
    case "addr": return w === "any" ? ["any", 1] : IP.test(w) && IP.test(words[1] ?? "") ? [`${w} ${words[1]}`, 2] : undefined;
    case "aport": return one(w === "any" || (/^\d{1,5}$/.test(w) && Number(w) <= 65535));
    case "oui": { const o = w.replace(/[:.-]/g, "").toLowerCase(); return /^[0-9a-f]{6}$/.test(o) ? [o, 1] : undefined; }
    case "prefix": return one(/^\/([12]?\d|3[0-2])$/.test(w));
    case "offset": return one(/^[+-]?\d{1,2}$/.test(w));
    case "time": return one(/^([01]?\d|2[0-3]):[0-5]\d$/.test(w));
    default: return undefined;
  }
}
export type Match = { rule: Rule; line: string; exact: number; partial?: boolean };
export type Parsed = { ok: true; match: Match } | { ok: false; error: string };

function tryRule(rule: Rule, words: string[], partial: boolean): Match | undefined | "param" {
  const out: string[] = [];
  let i = 0, exact = 0, seen = 0;
  for (const t of rule.syntax) {
    if (i >= words.length) break;
    seen += 1;
    if (t.startsWith("<")) {
      const p = param(t.slice(1, -1), words.slice(i));
      if (!p) return "param";
      out.push(p[0]); i += p[1];
    } else {
      const w = words[i]!.toLowerCase();
      if (!t.startsWith(w)) return undefined;
      if (t === w) exact += 1;
      out.push(t); i += 1;
    }
  }
  if (i < words.length) return undefined;
  if (seen < rule.syntax.length && !partial) return undefined;
  return { rule, line: out.join(" "), exact, partial: seen < rule.syntax.length };
}
/** Find the command for some words. With `negated`, trailing parameters may be left out. */
export function parseLine(mode: Mode, words: string[], negated = false): Parsed {
  const rules = RULES.filter((x) => x.mode === mode);
  const found = rules.map((x) => tryRule(x, words, false));
  let hits = found.filter((m): m is Match => typeof m === "object");
  if (!hits.length && negated) hits = rules.map((x) => tryRule(x, words, true)).filter((m): m is Match => typeof m === "object");
  if (!hits.length) {
    if (rules.some((x) => typeof tryRule(x, words, true) === "object")) return { ok: false, error: "% Incomplete command" };
    return { ok: false, error: found.includes("param") ? "% Wrong number of parameters or invalid range, size or characters entered" : "% Unrecognized command" };
  }
  const top = Math.max(...hits.map((h) => h.exact));
  const best = hits.filter((h) => h.exact === top);
  const words1 = new Set(best.map((h) => h.rule.syntax.filter((t) => !t.startsWith("<")).join(" ")));
  if (best.length > 1 && words1.size > 1 && !negated) return { ok: false, error: "% Ambiguous command" };
  return { ok: true, match: best[0]! };
}
/** What may come next after these words, for "?" and Tab. */
export function nextWords(mode: Mode, words: string[], stub: string): [string, string][] {
  const out = new Map<string, string>();
  for (const x of RULES.filter((q) => q.mode === mode)) {
    const m = words.length ? tryRule(x, words, true) : ({ partial: true } as Match);
    if (typeof m !== "object" || !m) continue;
    let used = 0;
    for (let i = 0; used < x.syntax.length && i < words.length; used += 1) i += x.syntax[used]!.startsWith("<") ? param(x.syntax[used]!.slice(1, -1), words.slice(i))?.[1] ?? 1 : 1;
    const t = x.syntax[used];
    if (!t) out.set("<cr>", x.help);
    else if (t.startsWith("<")) out.set(HELP[t.slice(1, -1)] ?? "WORD", x.help);
    else if (t.startsWith(stub.toLowerCase())) out.set(t, used === x.syntax.length - 1 ? x.help : out.get(t) ?? x.help);
  }
  return [...out].sort(([a], [b]) => a.localeCompare(b));
}
export const keyOf = (mode: Mode, line: string): string | undefined => { const p = parseLine(mode, line.replace(/^no /, "").split(" "), line.startsWith("no ")); return p.ok ? p.match.rule.key : undefined; };
