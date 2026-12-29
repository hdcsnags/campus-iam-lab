/** Commands for the simulated switch: CLI input, web pages, the bench and file operations. */
import type { LabState, SwitchState } from "../contracts";
import { DomainError } from "../errors";
import type { HandlerMap, HandlerOutput } from "../handler";
import { requireSwitchAdmin } from "../permissions";
import { deviceById, fact, note, ping, reboot, settle } from "./bench";
import { runLine, runText } from "./cli";
import { FIRMWARE, MGMT, num, PORTS } from "./model";

const HELD = "Close the prompt first";
const online = (s: SwitchState) => { if (s.locked) throw new DomainError("NOT_FOUND", "The switch no longer answers this computer.", "On the bench, choose Power-cycle the switch. It starts again from the last saved configuration."); };
const out = (state: LabState, sw: SwitchState, message: string, extra: Partial<HandlerOutput> = {}): HandlerOutput => ({ state: { ...state, switch: sw }, message, provider: "switch", ...extra });
const trim = (xs: string[]) => xs.slice(0, 40).map((x) => x.slice(0, 200));

export const switchHandlers: Pick<HandlerMap, "switch.cli" | "switch.web" | "switch.plug" | "switch.test" | "switch.file" | "switch.power"> = {
  "switch.cli": (state, a, { actorId }) => {
    requireSwitchAdmin(actorId); online(state.switch);
    const r = runText(state.switch, a.text, state.now);
    return out(state, fact(r.state, "cli"), "Command sent.", { changed: trim(r.changed), data: r.transcript });
  },
  "switch.web": (state, a, { actorId }) => {
    requireSwitchAdmin(actorId); online(state.switch);
    if (state.switch.session.confirm) throw new DomainError("INVALID_COMMAND", `${HELD} in the terminal.`, "Answer Y or N there.");
    const before = state.switch.session;
    let s: SwitchState = { ...state.switch, session: { mode: a.exec ? "exec" : "config" } };
    const changed: string[] = [];
    // A web page applies everything or nothing.
    for (const line of a.lines) {
      const r = runLine(s, line, state.now, { yes: true });
      if (r.errors.length) throw new DomainError("INVALID_COMMAND", r.errors[0]!.replace(/^% /, ""), "Nothing on this page was applied.");
      changed.push(...r.changed); s = r.state;
    }
    if (!s.locked && s.bootedAt === state.switch.bootedAt) s = { ...s, session: before };
    return out(state, fact(s, "web"), a.exec ? "Done." : "Success. The running configuration was changed. It is not saved yet.", { changed: trim(changed.length ? changed : a.lines) });
  },
  "switch.plug": (state, a, { actorId }) => {
    requireSwitchAdmin(actorId);
    const d = deviceById(a.device);
    if (!d || d.fixed) throw new DomainError("NOT_FOUND", "That device cannot be moved.");
    const s = state.switch;
    const rest = s.bench.filter((b) => b.device !== a.device);
    if (a.port === null) return out(state, settle({ ...s, bench: rest }, state.now), `${d.name} was unplugged.`, { changed: [`${a.device}: unplugged`] });
    if (!PORTS.includes(a.port)) throw new DomainError("NOT_FOUND", "That port does not exist.");
    if (["gi1", "gi10"].includes(a.port) || rest.some((b) => b.port === a.port)) throw new DomainError("INVALID_COMMAND", `Something is already plugged into ${a.port}.`, "Choose a free port, or unplug the other device.");
    if (a.address && (num(a.address) < num("10.10.0.0") || num(a.address) > num("10.10.255.255"))) throw new DomainError("INVALID_COMMAND", "Use an address from the lab plan, such as 10.10.10.50.");
    const next = note({ ...s, bench: [...rest, { device: a.device, port: a.port, ...(a.address ? { address: a.address } : {}) }] }, state.now, "Informational", `%LINK-I-Up:  ${a.port}`);
    return out(state, settle(next, state.now), `${d.name} is plugged into ${a.port}.`, { changed: [`${a.device}: ${a.port}`] });
  },
  "switch.test": (state, a, { actorId }) => {
    requireSwitchAdmin(actorId);
    const r = ping(state.switch, a.device, a.target);
    return out(state, fact(state.switch, `ping:${a.device}:${a.target}:${r.ok ? "ok" : "fail"}`), r.ok ? "Reply received." : "No reply.", { data: r });
  },
  "switch.file": (state, a, { actorId }) => {
    requireSwitchAdmin(actorId); online(state.switch);
    if (a.op === "backup") return out(state, fact(state.switch, "backup"), "The running configuration was copied to your admin PC.");
    if (state.switch.firmware.active === FIRMWARE.lab || state.switch.firmware.swapped) throw new DomainError("NO_CHANGE", "The new firmware is already on the switch.");
    return out(state, fact(note({ ...state.switch, firmware: { ...state.switch.firmware, inactive: FIRMWARE.lab, swapped: true } }, state.now, "Notice", "%COPY-N-TRAP: The copy operation was completed successfully"), "uploaded"), `Version ${FIRMWARE.lab} was written to the inactive image. It becomes active after a reboot.`);
  },
  "switch.power": (state, _a, { actorId }) => {
    requireSwitchAdmin(actorId);
    return out(state, reboot(state.switch, state.now), "The switch restarted from its startup configuration. Unsaved changes are gone.");
  },
};
export const ADMIN_PC = MGMT.admin;
