import { describe, expect, it } from "vitest";
import { SWITCH_SCENARIOS } from "../../src/curriculum/switchScenarios";
import handbook from "../../src/curriculum/switchHandbook.json";
import { switchPage } from "../../src/curriculum/switchMenu";
import { formLines, PAGES, type Values } from "../../src/features/switch/pages";
import { Lab } from "../helpers";

type Did = (l: Lab) => void;
const plug = (device: string, port: string | null, address?: string): Did => (l) => { l.ok("sam", { type: "switch.plug", device, port, ...(address ? { address } : {}) }); };
const ping = (device: string, target: string): Did => (l) => { l.ok("sam", { type: "switch.test", device, target }); };
const file = (op: "backup" | "firmware"): Did => (l) => { l.ok("sam", { type: "switch.file", op }); };
const exec = (...lines: string[]): Did => (l) => { l.ok("sam", { type: "switch.web", lines, exec: true }); };
const save = exec("copy running-config startup-config");

/** Fill in one web form the way the page does and apply it. */
const web = (page: string, kind: "form" | "add" | "edit", changes: Values, key = "", index = 0): Did => (l) => {
  const spec = PAGES[page]!;
  const form = kind === "form" ? spec.forms![index]! : spec.tables![index]![kind]!;
  for (const k of Object.keys(changes)) expect(form.fields.map((f) => f.name), `${page} ${k}`).toContain(k);
  const before = form.read(l.state.switch, key);
  const lines = formLines(form, before, { ...before, ...changes }, key);
  expect(lines.length, `${page} ${key}`).toBeGreaterThan(0);
  l.ok("sam", { type: "switch.web", lines });
};
const edit = (page: string, key: string, changes: Values, index = 0) => web(page, "edit", changes, key, index);
const add = (page: string, changes: Values, index = 0) => web(page, "add", changes, "", index);
const form = (page: string, changes: Values, index = 0) => web(page, "form", changes, "", index);

const ANSWERS: Record<string, Record<string, string>> = {
  N01: { uplink: "GE10", firmware: "3.2.1.1" }, N03: { why: "SVI" }, N05: { mode: "Basic", queue: "8" }, N08: { port: "gi7" }, N11: { end: "It is denied" }, N13: { neighbour: "core-rtr" }, N14: { missing: "querier" }, N15: { rollback: "Swap Image" },
};
/** Things done by hand, before or after the commands of an objective. */
const HANDS: Record<string, { before?: Did[]; after?: Did[] }> = {
  "N01 backup": { after: [file("backup")] }, "N02 proof": { before: [plug("mini", "gi4")] }, "N03 ping": { after: [plug("pc", null), plug("pc", "gi5", "10.10.10.50"), ping("pc", "10.10.10.1")] },
  "N06 trip": { before: [plug("desk", null), plug("mini", "gi7")] }, "N06 recover": { before: [plug("mini", null)] }, "N07 proof": { before: [plug("pc", null), plug("pc", "gi5")] }, "N09 capture": { after: [plug("capture", "gi2")] },
  "N11 test": { after: [ping("visitor", "198.51.100.80"), ping("visitor", "10.10.10.1")] }, "N12 out": { after: [ping("pc", "198.51.100.80")] }, "N13 proof": { before: [plug("desk", "gi6")] }, "N15 backup": { after: [file("backup")] }, "N15 upload": { after: [file("firmware")] },
};
/** The same tickets worked in the web interface. */
const WEB: Record<string, Did[]> = {
  N01: [file("backup"), save],
  N02: [...([["10", "Data"], ["20", "Voice"], ["30", "Guest"], ["99", "Mgmt"]] as const).map(([id, name]) => add("vlan-settings", { id, name })), edit("port-vlan-membership", "gi5", { access: "10" }), edit("vlan-interface-settings", "gi8", { mode: "trunk" }), edit("port-vlan-membership", "gi8", { native: "99", all: "list", list: "10,20,30" }), edit("port-vlan-membership", "gi4", { access: "30" }), edit("stp-interface-settings", "gi4", { edge: "on", bpdu: "on" }), plug("mini", "gi4"), save],
  N03: [add("ipv4-interface", { vlan: "10", ip: "10.10.10.1" }), plug("pc", null), plug("pc", "gi5", "10.10.10.50"), ping("pc", "10.10.10.1")],
  N04: [form("voice-properties", { id: "20" }), form("voice-properties", { mode: "oui-enabled" }, 1), add("telephony-oui", { oui: "80:5E:C0", desc: "Yealink_phone" }), edit("vlan-interface-settings", "gi6", { mode: "trunk" }), edit("port-vlan-membership", "gi6", { native: "10", all: "list", list: "20" }), edit("telephony-oui-interface", "gi6", { on: "on" })],
  N05: [edit("qos-interface", "gi5", { on: "" })],
  N06: [edit("port-security", "gi7", { lock: "on", mode: "max-addresses", max: "2", action: "discard-shutdown", trap: "on", freq: "60" }), plug("desk", null), plug("mini", "gi7"), plug("mini", null), exec("set interface active gi7")],
  N07: [add("radius-client", { ip: "192.0.2.10", key: "LabRadiusKey123", use: "dot1.x" }), form("dot1x-properties", { on: "on", guest: "on", vlan: "30" }), edit("host-session", "gi5", { mode: "multi-sessions" }), edit("port-authentication", "gi5", { ctl: "auto", guest: "on", dot1x: "on", mac: "on" }), plug("pc", null), plug("pc", "gi5")],
  N08: [form("dhcp-snooping", { on: "on" }), add("snooping-vlans", { vlan: "10" }), edit("snooping-trust", "gi8", { on: "on" }), form("arp-inspection", { on: "on" }), edit("arp-interfaces", "gi8", { on: "on" }), add("arp-vlans", { vlan: "10" }), form("ip-source-guard", { on: "on" }), edit("source-guard-interfaces", "gi7", { on: "on" }), edit("stp-interface-settings", "gi7", { edge: "on", bpdu: "on" }), edit("storm-control", "gi7", { b: "10", m: "10" })],
  N09: [form("stp-status", { prio: "4096" }), edit("lag-management", "po1", { lacp: "on", gi3: "on", gi4: "on" }), edit("vlan-interface-settings", "po1", { mode: "trunk" }), add("span", { port: "gi2" }), add("span-sources", { port: "gi5", kind: "both" }), plug("capture", "gi2")],
  N10: [form("tcp-udp-services", { http: "" }), form("idle-session", { ssh: "10", console: "10" }), add("remote-log", { ip: "192.0.2.20" }), form("system-time", { zone: "EST", off: "-5" }), add("mgmt-access", { name: "LAB-MGMT" }), add("mgmt-rules", { name: "LAB-MGMT", ip: "192.0.2.0" }), add("mgmt-rules", { name: "LAB-MGMT", act: "deny" }), form("mgmt-access", { cls: "LAB-MGMT" })],
  N11: [add("ipv4-acl", { name: "GUEST-IN" }), add("ipv4-ace", { acl: "GUEST-IN", proto: "udp", port: "67" }), add("ipv4-ace", { acl: "GUEST-IN", act: "deny", src: "10.10.30.0", dst: "10.10.10.0" }), add("ipv4-ace", { acl: "GUEST-IN", act: "deny", src: "10.10.30.0", dst: "192.0.2.0" }), add("ipv4-ace", { acl: "GUEST-IN" }), add("acl-binding", { vlan: "30", acl: "GUEST-IN" }), ping("visitor", "198.51.100.80"), ping("visitor", "10.10.10.1")],
  N12: [edit("ipv4-interface", "1", { type: "static", ip: "192.0.2.67" }), add("static-routes", { hop: "192.0.2.254" }), form("dhcp-properties", { on: "on" }), add("network-pools", { name: "LAB-DATA", low: "10.10.10.100", high: "10.10.10.200", router: "10.10.10.1" }), add("network-pools", { name: "LAB-GUEST", low: "10.10.30.100", high: "10.10.30.200", router: "10.10.30.1" }), ping("pc", "198.51.100.80")],
  N13: [form("voice-properties", { id: "20" }), form("voice-properties", { mode: "auto-enabled" }, 1), edit("smartport", "gi6", { type: "ip_phone_desktop" }), plug("desk", "gi6")],
  N14: [form("multicast", { on: "on" }), form("igmp", { on: "on" }), edit("igmp", "10", { on: "on", q: "on" })],
  N15: [file("backup"), file("firmware"), save, exec("reload")],
  N16: [edit("port-settings", "gi6", { prot: "on" }), edit("port-settings", "gi7", { prot: "on" }), add("time-range", { name: "WORK-HOURS" }), add("recurring-range", { range: "WORK-HOURS", from: "07:00", to: "19:00", mon: "on", tue: "on", wed: "on", thu: "on", fri: "on" }), edit("poe-settings", "gi7", { range: "WORK-HOURS", prio: "critical" }), exec("test cable-diagnostics tdr interface gi5"), exec("ping 192.0.2.254")],
};
const finish = (l: Lab, id: string) => {
  l.ok("sam", { type: "ticket.update", notes: "Changed what the ticket asked for and tested it.", disposition: "fulfilled", ...(ANSWERS[id] ? { answers: ANSWERS[id] } : {}) });
  l.ok("sam", { type: "ticket.close" });
};
const missed = (l: Lab) => { const s = l.score(); return { score: s.score, missed: s.objectives.filter((o) => !o.met).map((o) => o.id), penalties: s.penalties }; };

describe("switch tickets", () => {
  it.each(SWITCH_SCENARIOS.map((s) => s.id))("%s earns full marks with the commands shown on the ticket", (id) => {
    const l = Lab.scenario(id);
    expect(l.score().score).toBeLessThan(20);
    for (const o of SWITCH_SCENARIOS.find((s) => s.id === id)!.objectives) {
      const h = HANDS[`${id} ${o.id}`];
      h?.before?.forEach((f) => f(l));
      if (o.cli) { l.ok("sam", { type: "switch.cli", text: o.cli }); expect(l.state.switch.locked, o.id).toBe(false); }
      h?.after?.forEach((f) => f(l));
    }
    finish(l, id);
    expect(missed(l)).toEqual({ score: 100, missed: [], penalties: [] });
  });
  it.each(Object.keys(WEB))("%s earns full marks in the web interface", (id) => {
    const l = Lab.scenario(id);
    WEB[id]!.forEach((f) => f(l));
    finish(l, id);
    expect(missed(l)).toEqual({ score: 100, missed: [], penalties: [] });
  });
  it("points only at pages and chapters that exist", () => {
    const chapters = handbook.map((c) => c.id);
    for (const s of SWITCH_SCENARIOS) {
      expect(chapters).toContain(s.handbook);
      for (const o of s.objectives) if (o.route?.startsWith("/switch/")) { const page = o.route.slice(8); expect(page === "bench" || !!switchPage(page), o.route).toBe(true); }
    }
    for (const id of Object.keys(PAGES)) expect(switchPage(id), id).toBeDefined();
  });
  it("runs every command in the handbook without an unknown command", () => {
    type B = { t: string; text?: string; items?: { more?: B[] }[]; body?: B[] };
    const cli = (bs: B[]): string[] => bs.flatMap((b) => [...(b.t === "cli" ? [b.text!] : []), ...cli(b.body ?? []), ...(b.items ?? []).flatMap((i) => cli(i.more ?? []))]);
    const bad: string[] = [];
    for (const c of handbook as { id: string; blocks: B[] }[]) {
      const l = new Lab();
      l.ok("sam", { type: "switch.cli", text: "configure\nvlan database\nvlan 10,20,30,99\nend" });
      for (const text of cli(c.blocks)) { const out = l.ok("sam", { type: "switch.cli", text }) as string; bad.push(...out.split("\n").filter((x) => /^% |does not exist/.test(x)).map((x) => `${c.id}: ${x} <= ${text.slice(0, 60).replace(/\n/g, " / ")}`)); l.ok("sam", { type: "switch.cli", text: "end" }); if (l.state.switch.locked) bad.push(`${c.id}: locked out`); }
    }
    expect(bad).toEqual([]);
  });
});
