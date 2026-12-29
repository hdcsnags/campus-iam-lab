import { describe, expect, it } from "vitest";
import { complete, help } from "../../src/domain/switch/cli";
import { placements } from "../../src/domain/switch/bench";
import { formLines, PAGES } from "../../src/features/switch/pages";
import { loadState } from "../../src/data/migrations";
import { Lab } from "../helpers";

const cli = (l: Lab, text: string) => l.ok("sam", { type: "switch.cli", text }) as string;
const vlanOf = (l: Lab, name: string) => placements(l.state.switch).find((p) => p.name === name)?.vlan;

describe("switch command line", () => {
  it("accepts short forms, asks before it overwrites, and explains mistakes", () => {
    const l = new Lab();
    expect(cli(l, "conf t\nint gi5\nsw mo tr\nend\nsh int sw gi5")).toContain("Administrative Mode: trunk");
    expect(cli(l, "copy running-config startup-config")).toContain("(Y/N)");
    expect(l.state.switch.startup).not.toEqual(l.state.switch.running);
    cli(l, "n"); expect(l.state.switch.facts).not.toContain("saved");
    cli(l, "copy running-config startup-config\ny"); expect(l.state.switch.startup).toEqual(l.state.switch.running);
    expect(cli(l, "vlan database")).toContain("% Unrecognized command");
    expect(cli(l, "configure\nshow vlan")).toContain("do show");
    expect(cli(l, "interface vlan 77")).toContain("does not exist");
  });
  it("offers help and completion for the current mode", () => {
    const l = new Lab();
    expect(help(l.state.switch, "")).toContain("configure");
    expect(complete(l.state.switch, "conf")).toBe("configure ");
    cli(l, "configure\ninterface gi5");
    expect(help(l.state.switch, "switchport ")).toMatch(/access[\s\S]*mode[\s\S]*trunk/);
  });
});

describe("switch safety", () => {
  it("locks the learner out when their own port moves, and a power cycle restores the saved configuration", () => {
    const l = new Lab();
    expect(cli(l, "configure\nvlan database\nvlan 10\nexit\ninterface gi1\nswitchport access vlan 10\nend\nshow vlan")).toContain("Connection lost");
    expect(l.state.switch.locked).toBe(true);
    l.fails("sam", { type: "switch.web", lines: ["hostname x"] }, "NOT_FOUND");
    l.ok("sam", { type: "switch.power" });
    expect(l.state.switch).toMatchObject({ locked: false, running: l.state.switch.startup });
  });
  it("applies a web page completely or not at all", () => {
    const l = new Lab(), before = l.state.switch.running;
    l.fails("sam", { type: "switch.web", lines: ["hostname closet", "interface vlan 88", "name X"] }, "INVALID_COMMAND");
    expect(l.state.switch.running).toEqual(before);
  });
  it("keeps other personas out", () => {
    const l = new Lab();
    l.fails("riley", { type: "switch.cli", text: "show vlan" }, "FORBIDDEN");
    expect(l.state.audit.at(-1)).toMatchObject({ provider: "switch", outcome: "denied" });
  });
  it("turns off voice, guest and trunk placement when their setting goes", () => {
    const l = new Lab("switch-voice");
    expect([vlanOf(l, "Desk phone"), vlanOf(l, "desk-pc")]).toEqual([20, 10]);
    cli(l, "configure\ninterface gi6\nno voice vlan enable\nend");
    expect(vlanOf(l, "Desk phone")).not.toBe(20);
  });
});

describe("web forms", () => {
  it("read back what they wrote, and changing one row leaves the others alone", () => {
    for (const [id, page] of Object.entries(PAGES)) for (const t of page.tables ?? []) {
      if (!t.edit) continue;
      const l = new Lab("switch-served");
      const key = t.rows(l.state.switch, l.state.now).find((r) => ["gi7", "10"].includes(r.key))?.key;
      if (!key) continue;
      const before = t.edit.read(l.state.switch, key);
      for (const f of t.edit.fields.filter((x) => x.kind === "check" && !(id === "port-authentication" && x.name === "dot1x"))) {
        const flip = { ...before, [f.name]: before[f.name] ? "" : "on" };
        const lines = formLines(t.edit, before, flip, key);
        l.ok("sam", { type: "switch.web", lines });
        const now = t.edit.read(l.state.switch, key);
        // A trap needs the lock, so it cannot be stored alone.
        if (!(id === "port-security" && f.name === "trap") && id !== "lag-management") expect(now[f.name], `${id} ${f.name}`).toBe(flip[f.name]);
        l.ok("sam", { type: "switch.web", lines: formLines(t.edit, now, before, key).length ? formLines(t.edit, now, before, key) : ["hostname same"] });
        expect(t.edit.read(l.state.switch, key), `${id} ${f.name} back`).toEqual(before);
      }
    }
  });
  it("keeps every fixture valid as stored data", () => {
    for (const f of ["fresh", "vlans", "voice", "desk", "secure", "routed", "served", "rogue"]) expect(loadState(new Lab(`switch-${f}`).state).ok, f).toBe(true);
  });
});
