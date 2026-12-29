/** Runs CLI lines against the simulated switch. The web pages use the same function, so both interfaces agree. */
import type { SwitchConfig, SwitchState } from "../contracts";
import { fact, leaseOf, note, placements, reboot, settle } from "./bench";
import { keyOf, nextWords, parseLine, portName, type Mode } from "./grammar";
import { compactPorts, expandVlans, iface, lines, MGMT, sectionsOf, svi, value, vlanIds, voiceVlan } from "./model";
import { SHOW, show } from "./show";

export type Ran = { state: SwitchState; output: string[]; changed: string[]; errors: string[] };
type Ctx = { mode: Mode; sections: string[] };

/** Session text such as "port:interface gi3|interface gi4" keeps the stored shape simple. */
export const context = (session: string): Ctx | undefined => {
  if (session === "exec") return undefined;
  const at = session.indexOf(":");
  return at < 0 ? { mode: "config", sections: [""] } : { mode: session.slice(0, at) as Mode, sections: session.slice(at + 1).split("|") };
};
const PROMPTS: Record<Mode, string> = { config: "config", port: "config-if", vlanif: "config-if", vlandb: "config-vlan", acl: "config-ip-al", mal: "config-macl", pool: "config-dhcp", rgroup: "config-radser-group", timerange: "config-time-range", line: "config-line" };
export function promptOf(s: SwitchState): string {
  const host = value(s.running, "", "hostname") ?? "switch";
  const c = context(s.session.mode);
  return `${host}${c ? `(${PROMPTS[c.mode]}${c.sections.length > 1 ? "-range" : ""})` : ""}#`;
}

/** Commands behind each Smartport role. */
export const SMARTPORT: Record<string, { label: string; lines: (voice: number) => string[] }> = {
  ip_phone_desktop: { label: "IP Phone + Desktop", lines: (v) => ["storm-control broadcast level 10", "storm-control multicast level 10", "port security max 10", "port security mode max-addresses", "port security discard trap 60", "spanning-tree portfast", "spanning-tree bpduguard enable", "switchport mode trunk", `switchport trunk allowed vlan ${v === 1 ? "1" : `1,${v}`}`] },
  desktop: { label: "Desktop", lines: () => ["storm-control broadcast level 10", "port security max 1", "port security mode max-addresses", "port security discard trap 60", "spanning-tree portfast", "spanning-tree bpduguard enable"] },
  printer: { label: "Printer", lines: () => ["port security max 1", "port security mode max-addresses", "port security discard trap 60", "spanning-tree portfast", "spanning-tree bpduguard enable"] },
};

const put = (c: SwitchConfig, section: string, body: string[]): SwitchConfig => {
  const next = { ...c, [section]: body };
  if (!body.length && !/^(acl|mal|pool|rgroup|time-range) /.test(section)) delete next[section];
  return next;
};
class Refused extends Error {}
const refuse = (text: string): never => { throw new Refused(text); };

/** Checks that need the whole configuration, worded as the switch words them where the guide recorded it. */
function guard(c: SwitchConfig, section: string, line: string, no: boolean) {
  const vlan = /^(?:switchport (?:access|trunk native) vlan|voice vlan id|vlan id|ip (?:dhcp snooping|arp inspection|igmp snooping) vlan) (\d+)/.exec(line)?.[1];
  if (!no && vlan && !vlanIds(c).includes(Number(vlan))) refuse(`VLAN ${vlan} does not exist. Create it first.`);
  if (!no && /^switchport trunk allowed vlan \d/.test(line)) { const gone = expandVlans(line.split(" ")[4]!).filter((v) => !vlanIds(c).includes(v)); if (gone.length) refuse(`VLAN ${gone.join(", ")} does not exist. Create it first.`); }
  if (!no && line === "voice vlan state oui-enabled" && voiceVlan(c) === 1) refuse("Voice VLAN OUI cannot be enabled on Default VLAN");
  if (!no && line === "ip dhcp server" && sectionsOf(c, "interface vlan ").some((s) => value(c, s, "ip address") === "dhcp")) refuse("To enable the DHCP server, remove DHCP clients on all interfaces");
  if (!no && line === "ip address dhcp" && lines(c).includes("ip dhcp server")) refuse("A DHCP client cannot be used while the DHCP server is enabled");
  if (!no && /^ip address \d/.test(line)) {
    const mine = line.split(" ")[2]!;
    if (sectionsOf(c, "interface vlan ").some((s) => s !== section && svi(c, Number(s.slice(15)))?.ip === mine)) refuse("This address is already used on another interface");
  }
  const p = /^spanning-tree priority (\d+)$/.exec(line)?.[1];
  if (!no && p && (Number(p) % 4096 || Number(p) > 61440)) refuse("Priority must be a multiple of 4096, from 0 to 61440");
  if (!no && /^storm-control \w+ level/.test(line) && (Number(line.split(" ")[3]) < 1 || Number(line.split(" ")[3]) > 100)) refuse("The level must be from 1 to 100");
  const acl = /^service-acl input (.+)$/.exec(line)?.[1];
  if (!no && acl && !c[`acl ${acl}`]) refuse(`Access list ${acl} does not exist`);
  const cls = /^management access-class (.+)$/.exec(line)?.[1];
  if (!no && cls && !c[`mal ${cls}`]) refuse(`Management access list ${cls} does not exist`);
  const tr = /^power inline auto time-range (.+)$/.exec(line)?.[1];
  if (!no && tr && !c[`time-range ${tr}`]) refuse(`Time range ${tr} does not exist`);
  if (/^interface po/.test(section) && /^(port security|dot1x|power|channel-group)/.test(line)) refuse("This command is for physical ports");
}

function write(c: SwitchConfig, ctx: Ctx, section: string, words: string[], no: boolean): SwitchConfig {
  const p = parseLine(ctx.mode, words, no);
  if (!p.ok) return refuse(p.error);
  const { rule, line } = p.match;
  guard(c, section, line, no);
  const body = lines(c, section);
  if (rule.syntax[0] === "vlan" && ctx.mode === "vlandb") {
    const want = expandVlans(line.slice(5)).filter((v) => v !== 1);
    if (!want.length) return refuse("The default VLAN cannot be created or removed");
    const now = vlanIds(c).filter((v) => v !== 1 && !(no && want.includes(v)));
    let next = put(c, section, [...new Set([...now, ...(no ? [] : want)])].sort((a, b) => a - b).map((v) => `vlan ${v}`));
    if (no) for (const v of want) next = put(next, `interface vlan ${v}`, []);
    return next;
  }
  if (rule.key.startsWith("macro auto smartport") && rule.syntax.length > 3) {
    const old = value(c, section, "macro auto smartport type");
    const drop = old ? SMARTPORT[old]?.lines(voiceVlan(c)).map((l) => keyOf("port", l)) ?? [] : [];
    const kept = body.filter((l) => !l.startsWith("macro ") && !drop.includes(keyOf("port", l)));
    if (no) return put(c, section, kept);
    const type = line.split(" ")[4] ?? "";
    const role = SMARTPORT[type];
    if (!role) return refuse("Unknown Smartport type");
    const add = role.lines(voiceVlan(c));
    const keys = add.map((l) => keyOf("port", l));
    return put(c, section, [...kept.filter((l) => !keys.includes(keyOf("port", l))), ...add, `macro description ${type}`, `macro auto smartport type ${type}`]);
  }
  const mine = (l: string) => keyOf(ctx.mode, l) === rule.key;
  if (no && rule.onByDefault) return put(c, section, [...body.filter((l) => !mine(l)), `no ${line}`]);
  if (no) return put(c, section, body.filter((l) => !mine(l) || (rule.multi && l !== line && !l.startsWith(`${line} `))));
  if (!no && rule.noOnly) return refuse("% Incomplete command");
  if (rule.multi) {
    // A second entry for the same RADIUS host or user replaces the first.
    const id = /^(radius-server host \S+|radius server user username \S+|voice vlan oui-table add \S+|monitor session \d+ source interface \S+)/.exec(line)?.[1];
    return put(c, section, [...body.filter((l) => l !== line && !(id && `${l} `.startsWith(`${id} `))), line]);
  }
  const rest = body.filter((l) => !mine(l));
  return put(c, section, rule.isDefault || rule.onByDefault ? rest : [...rest, line]);
}

function enter(c: SwitchConfig, words: string[], no: boolean): { config: SwitchConfig; session?: string } | undefined {
  const p = parseLine("config", words, no);
  if (!p.ok || !p.match.rule.enters) return undefined;
  const { rule, line } = p.match;
  const name = line.split(" ").at(-1)!;
  const named: Partial<Record<Mode, string>> = { acl: "acl", mal: "mal", pool: "pool", rgroup: "rgroup", timerange: "time-range" };
  const to = p.match.rule.enters!;
  const kind = named[to];
  if (kind) {
    const key = `${kind} ${name}`;
    if (no) {
      if (!c[key]) return refuse(`${name} does not exist`);
      if (kind === "acl" && Object.values(c).some((b) => b.includes(`service-acl input ${name}`))) return refuse("This access list is bound to an interface. Remove the binding first.");
      if (kind === "mal" && value(c, "", "management access-class") === name) return refuse("This access list is active. Remove the access class first.");
      const next = { ...c }; delete next[key];
      return { config: next };
    }
    return { config: { ...c, [key]: lines(c, key) }, session: `${rule.enters}:${key}` };
  }
  if (no) return refuse("% Unrecognized command");
  if (rule.enters === "vlandb") return { config: c, session: "vlandb:vlan database" };
  if (rule.enters === "line") return { config: c, session: `line:line ${name}` };
  if (rule.enters === "vlanif") { if (!vlanIds(c).includes(Number(name))) return refuse(`VLAN ${name} does not exist. Create it first.`); return { config: c, session: `vlanif:interface vlan ${name}` }; }
  return { config: c, session: `port:${name.split(",").map(iface).join("|")}` };
}

const EXEC: [string, string][] = [["boot", "Choose the firmware for the next start"], ["configure", "Enter configuration mode"], ["copy", "Copy a configuration"], ["exit", "End the session"], ["ping", "Send echo requests from the switch"], ["reload", "Restart the switch"], ["set", "Reactivate a suspended port"], ["show", "Look at the state of the switch"], ["terminal", "Terminal settings"], ["test", "Run a cable test"]];
const EXEC_LINES = ["boot system inactive-image", "configure terminal", "copy running-config startup-config", "reload", "set interface active", "terminal datadump", "test cable-diagnostics tdr interface", "write memory", "exit"];
const short = (typed: string[], full: string): boolean => { const f = full.split(" "); return typed.length <= f.length && typed.every((w, i) => f[i]!.startsWith(w.toLowerCase())); };

function exec(s: SwitchState, words: string[], now: string, out: string[], confirmed: boolean): SwitchState {
  const [a = "", ...rest] = words;
  const w = a.toLowerCase();
  if ("show".startsWith(w) && w.length >= 2) {
    const r = show(s, rest, now);
    out.push(r.text);
    return r.id ? fact(s, r.id) : s;
  }
  if (w.length >= 4 && "configure".startsWith(w) && (rest.length === 0 || short(rest, "terminal"))) return { ...s, session: { mode: "config" } };
  if (w.length >= 2 && ((rest.length >= 1 && short(words, "copy running-config startup-config") && rest.length === 2) || short(words, "write memory"))) {
    if (!confirmed) { out.push("Overwrite file [startup-config].... (Y/N)[N] ?"); return { ...s, session: { ...s.session, confirm: words.join(" ") } }; }
    out.push("Copy succeeded");
    return fact(note({ ...s, startup: structuredClone(s.running) }, now, "Informational", "%COPY-I-FILECPY: Files Copy - source URL running-config destination URL flash://system/configuration/startup-config"), "saved");
  }
  if (w.length >= 3 && "reload".startsWith(w) && !rest.length) {
    if (!confirmed) { out.push(JSON.stringify(s.running) === JSON.stringify(s.startup) ? "This command will reset the whole system and disconnect your current session. Do you want to continue ? (Y/N)[N]" : "You haven't saved your changes. Are you sure you want to continue ? (Y/N)[N]"); return { ...s, session: { ...s.session, confirm: "reload" } }; }
    out.push("Shutting down ...", "The switch restarted from its startup configuration.");
    return reboot(s, now);
  }
  if (short(words.slice(0, 3), "set interface active") && words.length >= 4) {
    const port = portName(words.slice(3).join(""));
    if (!port) return refuse("% Invalid interface");
    if (!s.down.some((d) => d.port === port)) return refuse(`Port ${port} is not suspended`);
    const up = settle(note({ ...s, down: s.down.filter((d) => d.port !== port) }, now, "Informational", `%LINK-I-Up:  ${port}`), now);
    if (up.down.some((d) => d.port === port)) { out.push(`Port ${port} was suspended again. Remove the cause first.`); return up; }
    return fact(up, `recovered:${port}`);
  }
  if (short(words.slice(0, 4), "test cable-diagnostics tdr interface") && words.length >= 5) {
    const port = portName(words.slice(4).join("")) ?? refuse("% Invalid interface");
    const r = show(s, ["cable-diagnostics", "tdr", "interface", port], now);
    out.push(r.text);
    return fact(s, `cable:${port}`);
  }
  if (short(words, "boot system inactive-image") && words.length === 3) {
    if (s.firmware.active === s.firmware.inactive) return refuse("Both images hold the same version");
    out.push("The inactive image will be used after the next restart.");
    return fact({ ...s, firmware: { ...s.firmware, swapped: true } }, "swapped");
  }
  if (w === "ping" && rest.length === 1) {
    const ok = pingFromSwitch(s, rest[0]!);
    out.push(`Pinging ${rest[0]} with 18 bytes of data:`, ok ? `18 bytes from ${rest[0]}: icmp_seq=1. time=0 ms\n4 packets transmitted, 4 packets received, 0% packet loss` : "PING: no reply from the target\n4 packets transmitted, 0 packets received, 100% packet loss");
    return fact(s, `switch-ping:${rest[0]}:${ok ? "ok" : "fail"}`);
  }
  if (short(words, "terminal datadump")) return s;
  if (w === "exit") { out.push("This is the last level. In the lab the session stays open."); return s; }
  return refuse(EXEC_LINES.some((l) => short(words, l)) ? "% Incomplete command" : "% Unrecognized command");
}
export const pingFromSwitch = (s: SwitchState, ip: string): boolean => [MGMT.router as string, MGMT.internet].includes(ip) || vlanIds(s.running).some((v) => svi(s.running, v)?.ip === ip) || placements(s).some((p) => p.vlan !== undefined && svi(s.running, p.vlan) && leaseOf(s, p).ip === ip);

/** Lines the switch asks about before it obeys. */
const ASKS = /^(no )?voice vlan id\b/;
export function runLine(s: SwitchState, raw: string, now: string, opts: { yes?: boolean } = {}): Ran {
  const out: string[] = [], changed: string[] = [], errors: string[] = [];
  const text = raw.trim().replace(/\s+/g, " ");
  const done = (state: SwitchState): Ran => ({ state, output: out, changed, errors });
  if (s.session.confirm && !text.startsWith("!")) {
    const held = s.session.confirm;
    const open = { ...s, session: { mode: s.session.mode } };
    if (/^y/i.test(text)) return runLine(open, held, now, { yes: true });
    out.push("Cancelled.");
    // Anything other than an answer is still a command, so a pasted block is not lost.
    if (/^n?$/i.test(text)) return done(open);
    const next = runLine(open, text, now, opts);
    return { ...next, output: [...out, ...next.output] };
  }
  if (!text || text.startsWith("!")) return done(s);
  if (/^y(es)?$/i.test(text)) return done(s);
  if (text.endsWith("?")) { out.push(help(s, text.slice(0, -1))); return done(fact(s, "help")); }
  const ctx = context(s.session.mode);
  let words = text.split(" ");
  try {
    if (!ctx) return done(exec(s, words, now, out, opts.yes ?? false));
    const first = words[0]!.toLowerCase();
    if (first === "end") return done({ ...s, session: { mode: "exec" } });
    if (first === "exit") return done({ ...s, session: { mode: ctx.mode === "config" ? "exec" : "config" } });
    if (first === "do") {
      const r = exec(s, words.slice(1), now, out, opts.yes ?? false);
      return done(r.bootedAt !== s.bootedAt ? r : { ...r, session: r.session.confirm ? { mode: s.session.mode, confirm: text } : s.session });
    }
    if (first === "show") return refuse("% Unrecognized command. In configuration mode put do in front: do show ...");
    const no = first === "no";
    if (no) words = words.slice(1);
    if (!words.length) return refuse("% Incomplete command");
    const full = words.join(" ").toLowerCase();
    if (ASKS.test(full) && ctx.mode === "config" && !opts.yes) {
      out.push("Changing the voice VLAN changes the LLDP-MED voice policy and may drop calls in progress. Continue? (Y/N)[N]");
      return done({ ...s, session: { mode: s.session.mode, confirm: text } });
    }
    // From inside a section, a global command such as "interface gi6" moves straight there.
    const local = ctx.mode !== "config" && parseLine(ctx.mode, words, no).ok;
    const moved = local ? undefined : enter(s.running, words, no);
    if (moved) { if (Object.keys(moved.config).length !== Object.keys(s.running).length) changed.push(text); return done(settle({ ...s, running: moved.config, session: { mode: moved.session ?? (ctx.mode === "config" ? s.session.mode : "config") } }, now)); }
    const target: Ctx = local || ctx.mode === "config" || !parseLine("config", words, no).ok ? ctx : { mode: "config", sections: [""] };
    let c = s.running;
    for (const section of target.sections) c = write(c, target, section, words, no);
    if (JSON.stringify(c) !== JSON.stringify(s.running)) changed.push(target.sections[0] ? `${target.sections.length > 1 ? compactPorts(target.sections.map((x) => x.slice(10))) : target.sections[0]}: ${text}` : text);
    return done(settle({ ...s, running: c, session: { mode: target === ctx ? s.session.mode : "config" } }, now));
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    errors.push(e.message); out.push(e.message);
    return done(s);
  }
}

export function help(s: SwitchState, typed: string): string {
  const ctx = context(s.session.mode);
  const open = typed === "" || typed.endsWith(" ");
  let words = typed.trim().split(" ").filter(Boolean);
  const stub = open ? "" : words.pop() ?? "";
  let list: [string, string][];
  const viaDo = !!ctx && words[0]?.toLowerCase() === "do";
  if (viaDo) words = words.slice(1);
  if (!ctx || viaDo) {
    if (!words.length) list = EXEC.filter(([w]) => w.startsWith(stub.toLowerCase()));
    else if ("show".startsWith(words[0]!.toLowerCase())) {
      const seen = new Map<string, string>();
      for (const x of SHOW) { const t = x.syntax.split(" "); if (short(words.slice(1), t.slice(0, words.length - 1).join(" ")) && words.length - 1 <= t.length) { const n = t[words.length - 1] ?? "<cr>"; if (n.startsWith(stub.toLowerCase()) || n.startsWith("<")) seen.set(n, seen.has(n) ? seen.get(n)! : x.help); } }
      list = [...seen].sort(([a], [b]) => a.localeCompare(b));
    } else list = EXEC_LINES.filter((l) => short(words, l)).map((l) => [l.split(" ")[words.length] ?? "<cr>", ""]);
  } else {
    if (words[0]?.toLowerCase() === "no") words = words.slice(1);
    list = nextWords(ctx.mode, words, stub);
    if (!words.length) list.push(...([["do", "Run a show command"], ["no", "Remove a setting"], ["exit", "Up one level"], ["end", "Back to privileged mode"]] as [string, string][]).filter(([w]) => w.startsWith(stub.toLowerCase())));
  }
  return list.length ? list.map(([w, h]) => `  ${w.padEnd(26)} ${h}`.trimEnd()).join("\n") : "% Unrecognized command";
}
/** Tab: completes the last word when only one word fits. */
export function complete(s: SwitchState, typed: string): string {
  if (!typed || typed.endsWith(" ")) return typed;
  const options = help(s, typed).split("\n").map((l) => l.trim().split(/\s{2,}|\s/)[0]!).filter((w) => /^[a-z]/.test(w));
  return options.length === 1 ? `${typed.slice(0, typed.lastIndexOf(" ") + 1)}${options[0]} ` : typed;
}

export function runText(s: SwitchState, text: string, now: string): Ran & { transcript: string } {
  let state = s;
  const parts: string[] = [], changed: string[] = [], errors: string[] = [];
  for (const line of text.split("\n")) {
    if (state.locked) { parts.push("Connection lost. The switch no longer answers this computer."); break; }
    const prompt = state.session.confirm ? "" : promptOf(state);
    const r = runLine(state, line, now);
    if (prompt || line.trim()) parts.push(`${prompt}${line.trimEnd()}`);
    parts.push(...r.output);
    changed.push(...r.changed); errors.push(...r.errors);
    state = r.state;
  }
  return { state, output: [], transcript: parts.join("\n"), changed, errors };
}
