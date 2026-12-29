/** Starting points for the switch exercises, written as the CLI input that builds them. */
import type { SwitchState } from "../../domain/contracts";
import { settle } from "../../domain/switch/bench";
import { runText } from "../../domain/switch/cli";
import { freshSwitch } from "../../domain/switch/model";
import { addMinutes } from "../../domain/time";

const VLANS = `configure
vlan database
vlan 10,20,30,99
exit
interface vlan 10
name Data
interface vlan 20
name Voice
interface vlan 30
name Guest
interface vlan 99
name Mgmt
interface gi5
description LAB-Data-PC
switchport access vlan 10
interface gi8
description LAB-Trunk
switchport mode trunk
switchport trunk native vlan 99
switchport trunk allowed vlan 10,20,30,99
end`;
const ROUTED = `configure
interface vlan 10
ip address 10.10.10.1 255.255.255.0
interface vlan 30
ip address 10.10.30.1 255.255.255.0
interface gi4
switchport access vlan 30
end`;
const SERVED = `configure
interface vlan 1
ip address 192.0.2.67 255.255.255.0
exit
ip route 0.0.0.0 /0 192.0.2.254
ip dhcp server
ip dhcp pool network LAB-DATA
address low 10.10.10.100 high 10.10.10.200 255.255.255.0
default-router 10.10.10.1
dns-server 192.0.2.254
lease 0 8
exit
ip dhcp pool network LAB-GUEST
address low 10.10.30.100 high 10.10.30.200 255.255.255.0
default-router 10.10.30.1
dns-server 192.0.2.254
exit
end`;
const VOICE = `configure
voice vlan id 20
y
voice vlan state oui-enabled
voice vlan oui-table add 805ec0 Yealink_phone
interface gi6
switchport mode trunk
switchport trunk native vlan 10
switchport trunk allowed vlan 10,20
voice vlan enable
end`;
const DESK7 = "configure\ninterface gi7\nswitchport access vlan 10\nend";
type Start = { cli: string[]; bench: [string, string][] };
export const SWITCH_STARTS = {
  fresh: { cli: [], bench: [] },
  vlans: { cli: [VLANS], bench: [["pc", "gi5"]] },
  voice: { cli: [VLANS, VOICE], bench: [["pc", "gi5"], ["desk", "gi6"]] },
  desk: { cli: [VLANS], bench: [["desk", "gi6"]] },
  secure: { cli: [VLANS, DESK7], bench: [] },
  routed: { cli: [VLANS, ROUTED], bench: [["pc", "gi5"], ["visitor", "gi4"]] },
  served: { cli: [VLANS, ROUTED, SERVED], bench: [["pc", "gi5"], ["visitor", "gi4"]] },
  rogue: { cli: [VLANS, ROUTED, SERVED, DESK7], bench: [["pc", "gi5"], ["rogue", "gi7"]] },
} satisfies Record<string, Start>;
export type SwitchStart = keyof typeof SWITCH_STARTS;

export function buildSwitch(start: SwitchStart, now: string): SwitchState {
  const { cli, bench } = SWITCH_STARTS[start] as Start;
  let s = freshSwitch(now, addMinutes(now, -12 * 1440 - 187));
  for (const block of cli) {
    const r = runText(s, block, now);
    if (r.errors.length) throw new Error(`Switch fixture ${start}: ${r.errors.join("; ")}`);
    s = r.state;
  }
  return settle({ ...s, startup: structuredClone(s.running), facts: [], bench: bench.map(([device, port]) => ({ device, port })) }, now);
}
