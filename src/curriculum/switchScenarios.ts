/** Switch tickets. Each objective carries the web path and the CLI, taken from the switch guide in this repository's handbook. */
import type { ScenarioInput } from "../domain/scenario/contracts";

const ANCHOR = "2026-12-28T14:00:00Z";
type Objective = ScenarioInput["objectives"][number];
type Draft = Omit<ScenarioInput, "version" | "anchorTime" | "allowedPersonaIds" | "sourceIds" | "forbiddenActions" | "penalties" | "ticket" | "objectives"> & {
  title: string; ask: string; story: string[]; steps: (Omit<Objective, "required" | "params" | "hints"> & { params?: Record<string, unknown>; optional?: boolean; hints?: string[] })[]; penalties?: ScenarioInput["penalties"];
};
const page = (id: string) => `/switch/${id}`;
const lab = ({ ask, story, steps, penalties = [], ...d }: Draft): ScenarioInput => ({
  ...d, version: 1, anchorTime: ANCHOR, allowedPersonaIds: ["p-sam"], sourceIds: ["C-ADMIN", "C-CLI"], forbiddenActions: [],
  ticket: { title: ask, narrative: story, severity: "low", targetAccountIds: [] },
  objectives: [
    ...steps.map(({ optional, params = {}, hints = [], ...o }) => ({ ...o, params, hints, required: !optional })),
    { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: `/tickets/${d.id}`, predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: ["Say what you changed and how you checked it."] },
  ],
  penalties: [{ predicateId: "switchUplinkHurt", params: {}, points: 25, explanation: "The uplink, your own port or VLAN 1 was changed in a way that cut people off." }, ...penalties],
});
const has = (section: string, lines: string[]) => ({ predicateId: "switchHas", params: { section, lines } });
const did = (...facts: string[]) => ({ predicateId: "switchDid", params: { facts } });
const answer = (id: string, ...accepted: string[]) => ({ predicateId: "answer", params: { id, accepted } });
const reach = (...tests: [string, string, boolean][]) => ({ predicateId: "switchReach", params: { tests: tests.map(([device, target, ok]) => ({ device, target, ok })) } });

export const SWITCH_SCENARIOS: ScenarioInput[] = [
  lab({
    id: "N01", title: "Find your way around", difficulty: "intro", prerequisites: [], fixtureId: "switch-fresh", handbook: "lab-basics",
    summary: "Read the state of an unlabelled switch, back it up and save a baseline.",
    ask: "Take over the switch in the Cedar Grove wiring closet",
    story: ["Nobody has touched this switch for a long time and nothing is labelled. Before any work starts, find out what is there.", "Two ports are in use. Work out which one leads to the rest of the network. Record the firmware version.", "Then download a backup and save the running configuration as a baseline."],
    questions: [{ id: "uplink", label: "Which port is the uplink?" }, { id: "firmware", label: "Which firmware version is active?" }],
    steps: [
      { id: "uplink", title: "Name the uplink port", weight: 25, route: page("dynamic-addresses"), ...answer("uplink", "gi10", "ge10", "port 10", "10"), hints: ["A port with several MAC addresses leads to other equipment. A port with one is an end device.", "Put the answer in the ticket."], web: ["MAC Address Tables", "Dynamic Addresses"], cli: "show mac address-table\nshow interfaces status" },
      { id: "firmware", title: "Name the firmware version", weight: 20, route: page("system-summary"), ...answer("firmware", "3.2.1.1", "v3.2.1.1"), web: ["Status and Statistics", "System Summary"], cli: "show version" },
      { id: "backup", title: "Download a backup of the running configuration", weight: 25, route: page("file-operations"), ...did("backup"), web: ["Administration", "File Management", "File Operations", "Backup File", "Running Configuration", "Apply"], hints: ["This one is done in the web interface."] },
      { id: "save", title: "Save the baseline", weight: 25, route: page("file-operations"), ...did("saved"), web: ["Click the Save icon at the top of any page", "Apply"], cli: "copy running-config startup-config\ny" },
    ],
    debrief: ["The switch holds two configurations. Apply changes the running one at once. Save copies it to the startup one, which is what loads after a power cut.", "The MAC table is the fastest way to work out what an unlabelled port is for."],
  }),
  lab({
    id: "N02", title: "VLANs, access and trunk ports", difficulty: "intro", prerequisites: ["N01"], fixtureId: "switch-fresh", handbook: "lab-vlans",
    summary: "Create four VLANs, an access port and a trunk, and place a small unmanaged switch.",
    ask: "Split the office network into VLANs",
    story: ["Everything at the school sits in one VLAN. Create VLAN 10 Data, 20 Voice, 30 Guest and 99 Mgmt.", "Port gi5 is for a staff PC in Data. Port gi8 goes to another switch and must carry 10, 20 and 30 tagged, with 99 as the native VLAN.", "The meeting room has a cheap unmanaged switch. It will plug into gi4, and everything behind it belongs in Guest. If someone loops it, the port should shut."],
    steps: [
      { id: "vlans", title: "Create and name the four VLANs", weight: 25, route: page("vlan-settings"), predicateId: "switchVlans", params: { vlans: { 10: "Data", 20: "Voice", 30: "Guest", 99: "Mgmt" } }, web: ["VLAN Management", "VLAN Settings", "Add", "ID and name", "Apply"], cli: "configure\nvlan database\nvlan 10,20,30,99\nexit\ninterface vlan 10\nname Data\nexit\ninterface vlan 20\nname Voice\nexit\ninterface vlan 30\nname Guest\nexit\ninterface vlan 99\nname Mgmt\nend" },
      { id: "access", title: "Put gi5 in VLAN 10 as an access port", weight: 15, route: page("port-vlan-membership"), predicateId: "switchPort", params: { port: "gi5", mode: "access", untagged: 10 }, web: ["VLAN Management", "Port VLAN Membership", "GE5", "Join VLAN", "Access VLAN ID 10", "Apply"], cli: "configure\ninterface gi5\nswitchport mode access\nswitchport access vlan 10\nend" },
      { id: "trunk", title: "Make gi8 a trunk with native VLAN 99", weight: 25, route: page("vlan-interface-settings"), predicateId: "switchPort", params: { port: "gi8", mode: "trunk", untagged: 99, tagged: [10, 20, 30] }, hints: ["Set the mode first, then the VLANs.", "VLAN 1 should not be on this trunk, so choose the list yourself."], web: ["VLAN Management", "Interface Settings", "GE8", "Edit", "Trunk", "Apply", "Port VLAN Membership", "GE8", "Join VLAN", "Native 99, tagged 10,20,30", "Apply"], cli: "configure\ninterface gi8\nswitchport mode trunk\nswitchport trunk native vlan 99\nswitchport trunk allowed vlan 10,20,30,99\nend" },
      { id: "mini", title: "Put gi4 in Guest with BPDU guard", weight: 15, route: page("stp-interface-settings"), ...has("interface gi4", ["switchport access vlan 30", "spanning-tree portfast", "spanning-tree bpduguard enable"]), hints: ["The unmanaged switch knows nothing about VLANs, so its port is an ordinary access port."], web: ["VLAN Management", "Port VLAN Membership", "GE4", "Join VLAN 30", "Spanning Tree", "STP Interface Settings", "GE4", "Edge Port and BPDU Guard", "Apply"], cli: "configure\ninterface gi4\nswitchport mode access\nswitchport access vlan 30\nspanning-tree portfast\nspanning-tree bpduguard enable\nend" },
      { id: "proof", title: "Plug the unmanaged switch into gi4 and see its devices land in VLAN 30", weight: 10, route: page("bench"), predicateId: "switchPlaced", params: { device: "mini", vlan: 30 }, web: ["Open the Bench", "Unmanaged switch with three devices", "Plug into gi4"], cli: "show vlan\nshow mac address-table" },
      { id: "save", title: "Save the configuration once it works", weight: 5, optional: true, route: page("file-operations"), predicateId: "switchSaved", web: ["Click the Save icon", "Apply"], cli: "copy running-config startup-config\ny" },
    ],
    debrief: ["An access port sends ordinary untagged frames for one VLAN. A trunk tags every VLAN except the native one.", "Moving the native VLAN away from 1 means a stray untagged frame does not land beside every unconfigured port.", "On your own practice switch, leave the change unsaved and a reboot undoes it. On a production switch, save once you have checked it, or a power cut undoes it."],
  }),
  lab({
    id: "N03", title: "Routing between VLANs", difficulty: "intro", prerequisites: ["N02"], fixtureId: "switch-vlans", handbook: "lab-routing",
    summary: "Give VLAN 10 a gateway on the switch and prove a PC can reach it.",
    ask: "Staff VLAN has no gateway",
    story: ["VLAN 10 exists, but the PC on gi5 cannot reach anything outside it.", "Give the switch the address 10.10.10.1 with mask 255.255.255.0 in VLAN 10.", "There is no DHCP server there yet, so set the PC to 10.10.10.50 by hand on the bench and ping the gateway."],
    questions: [{ id: "why", label: "What is a switch address inside a VLAN called? (three letters)" }],
    steps: [
      { id: "svi", title: "Give VLAN 10 the address 10.10.10.1", weight: 45, route: page("ipv4-interface"), ...has("interface vlan 10", ["ip address 10.10.10.1 255.255.255.0"]), web: ["IPv4 Configuration", "IPv4 Interface", "Add", "VLAN 10", "Static", "Address and mask", "Apply"], cli: "configure\ninterface vlan 10\nip address 10.10.10.1 255.255.255.0\nend" },
      { id: "ping", title: "Ping 10.10.10.1 from the staff PC", weight: 35, route: page("bench"), ...did("ping:pc:10.10.10.1:ok"), hints: ["With an automatic address the PC gets nothing, because VLAN 10 has no DHCP server. Set 10.10.10.50 on the bench."], web: ["Open the Bench", "Staff PC", "Address 10.10.10.50", "Plug in", "Ping 10.10.10.1"], cli: "show ip interface\nshow ip route" },
      { id: "why", title: "Name the thing you created", weight: 15, optional: true, ...answer("why", "svi", "switch virtual interface"), hints: ["Cisco calls it a switch virtual interface."] },
    ],
    debrief: ["The address is called an SVI. It only comes up when the VLAN has a live port, which is why a route can be missing from the table on a quiet switch.", "Which device routes between VLANs is a design choice. Routing on the firewall lets you write rules between them. Routing on the switch is faster."],
  }),
  lab({
    id: "N04", title: "Voice VLAN", difficulty: "intermediate", prerequisites: ["N02"], fixtureId: "switch-desk", handbook: "lab-voice",
    summary: "One port, two devices: the phone goes in Voice and the PC behind it in Data.",
    ask: "Desk phone and PC share one wall socket",
    story: ["The desk on gi6 has a phone with a PC plugged into the back of it. Both are in the default VLAN.", "The PC belongs in VLAN 10 and the phone in VLAN 20.", "These phones are made by a manufacturer the switch does not know. Their MAC addresses start 80:5E:C0. Use Telephony OUI."],
    steps: [
      { id: "id", title: "Set the voice VLAN to 20", weight: 15, route: page("voice-properties"), ...has("", ["voice vlan id 20"]), web: ["VLAN Management", "Voice VLAN", "Properties", "Voice VLAN ID 20", "Apply"], cli: "configure\nvoice vlan id 20\ny\nend" },
      { id: "oui", title: "Turn on Telephony OUI", weight: 15, route: page("voice-properties"), ...has("", ["voice vlan state oui-enabled"]), hints: ["Set the voice VLAN ID first. The switch refuses to do this on the default VLAN."], web: ["VLAN Management", "Voice VLAN", "Properties", "Enable Telephony OUI", "Apply"], cli: "configure\nvoice vlan state oui-enabled\nend" },
      { id: "maker", title: "Add the phone manufacturer 80:5E:C0", weight: 15, route: page("telephony-oui"), predicateId: "switchHas", params: { section: "", lines: ["voice vlan oui-table add 805ec0 Yealink_phone"] }, hints: ["Describe it as Yealink_phone."], web: ["VLAN Management", "Voice VLAN", "Telephony OUI", "Add", "80:5E:C0", "Yealink_phone", "Apply"], cli: "configure\nvoice vlan oui-table add 805ec0 Yealink_phone\nend" },
      { id: "port", title: "Make gi6 a trunk with native VLAN 10 and voice VLAN membership", weight: 25, route: page("telephony-oui-interface"), ...has("interface gi6", ["switchport mode trunk", "switchport trunk native vlan 10", "voice vlan enable"]), web: ["Interface Settings", "GE6", "Trunk", "Port VLAN Membership", "GE6", "Native 10, tagged 20", "Telephony OUI Interface", "GE6", "Telephony OUI VLAN Membership", "Apply"], cli: "configure\ninterface gi6\nswitchport mode trunk\nswitchport trunk native vlan 10\nswitchport trunk allowed vlan 10,20\nvoice vlan enable\nend" },
      { id: "proof", title: "See the phone in VLAN 20 and the PC in VLAN 10", weight: 25, route: page("dynamic-addresses"), predicateId: "switchMacs", params: { port: "gi6", vlans: { "80:5e:c0:00:53:20": 20, "00:00:5e:00:53:12": 10 } }, web: ["MAC Address Tables", "Dynamic Addresses"], cli: "show voice vlan type oui\nshow interfaces switchport gi6\nshow mac address-table" },
    ],
    debrief: ["The PC's frames pass through the phone untagged and land in the native VLAN. The phone's own frames are tagged with the voice VLAN.", "Where phones support it, Auto Voice VLAN is better: the switch tells the phone its VLAN and markings, and the phone tags its own traffic."],
  }),
  lab({
    id: "N05", title: "QoS for voice", difficulty: "intermediate", prerequisites: ["N04"], fixtureId: "switch-voice", handbook: "lab-qos",
    summary: "Read what the switch already does for voice, then draw the trust boundary.",
    ask: "Do we have QoS for the phones?",
    story: ["A manager says calls are choppy because \"QoS is not enabled\". Find out what is really set.", "Record the QoS mode and the queue that DSCP 46 uses. Do not change the mode.", "Port gi5 has only a PC. It should not be able to mark its own traffic as voice. Make the switch ignore its markings, and leave trust on for the phone port."],
    questions: [{ id: "mode", label: "QoS mode" }, { id: "queue", label: "Queue used by DSCP 46" }],
    steps: [
      { id: "mode", title: "Record the QoS mode", weight: 25, route: page("qos-properties"), ...answer("mode", "basic", "basic mode"), web: ["Quality of Service", "General", "QoS Properties"], cli: "show qos" },
      { id: "queue", title: "Record the queue for DSCP 46", weight: 30, route: page("dscp-to-queue"), ...answer("queue", "8", "08", "queue 8"), hints: ["In the CLI table, 46 is row 4, column 6."], web: ["Quality of Service", "General", "DSCP to Queue"], cli: "show qos map dscp-queue" },
      { id: "trust", title: "Stop trusting markings on gi5 only", weight: 40, route: page("qos-interface"), predicateId: "switchTrustBoundary", params: { off: ["gi5"], on: ["gi6"] }, web: ["Quality of Service", "QoS Basic Mode", "Interface Settings", "GE5", "Clear QoS State", "Apply"], cli: "configure\ninterface gi5\nno qos trust\nend\nshow qos interface gi5" },
    ],
    penalties: [{ predicateId: "switchQosModeChanged", params: {}, points: 30, explanation: "The QoS mode was changed. Moving between modes discards settings on a production switch." }],
    debrief: ["QoS was on from the start, in Basic mode, trusting DSCP. The useful questions are whether the phones mark, whether every hop trusts and queues, and whether anything is congested.", "The line between ports you trust and ports you do not is called the trust boundary. The internet link is usually where calls actually compete for space."],
  }),
  lab({
    id: "N06", title: "Port security", difficulty: "intermediate", prerequisites: ["N02"], fixtureId: "switch-secure", handbook: "lab-portsec",
    summary: "Limit a desk port to two devices, trip it on purpose and bring it back.",
    ask: "Stop people adding their own switches",
    story: ["Someone keeps attaching a small switch to the desk on gi7. Allow two devices at most. A third should shut the port and send a trap at most every 60 seconds.", "Prove it works: plug the unmanaged switch with three devices into gi7 and read the log.", "Then take it away and bring the port back."],
    steps: [
      { id: "set", title: "Lock gi7 at two addresses, with shutdown on violation", weight: 40, route: page("port-security"), ...has("interface gi7", ["port security max 2", "port security mode max-addresses", "port security discard-shutdown trap 60"]), web: ["Security", "Port Security", "GE7", "Edit", "Limited Dynamic Lock", "Maximum 2", "Shutdown", "Trap 60", "Lock", "Apply"], cli: "configure\ninterface gi7\nport security mode max-addresses\nport security max 2\nport security discard-shutdown trap 60\nend\nshow ports security" },
      { id: "trip", title: "Trip it with three devices", weight: 30, route: page("bench"), ...did("violation:port-security:gi7"), web: ["Open the Bench", "Unmanaged switch with three devices", "Plug into gi7", "Status and Statistics", "View Log", "RAM Memory"], cli: "show logging\nshow errdisable interfaces" },
      { id: "recover", title: "Remove the cause and reactivate gi7", weight: 25, route: page("error-recovery"), ...did("recovered:gi7"), hints: ["Unplug the small switch first. Otherwise the port shuts again at once."], web: ["Open the Bench", "Unplug it", "Port Management", "Error Recovery Settings", "GE7", "Reactivate"], cli: "set interface active gi7" },
    ],
    debrief: ["A desk with a phone and a PC needs at least 2. Some phones show a second address while they start, so 3 avoids false alarms. Setting 1 on phone ports locks out an office.", "MAC addresses can be copied. Port security stops everyday problems, not a determined person."],
  }),
  lab({
    id: "N07", title: "802.1X with a guest VLAN", difficulty: "intermediate", prerequisites: ["N06"], fixtureId: "switch-vlans", handbook: "lab-dot1x",
    summary: "Make a port ask who is there, and send anyone who cannot answer to Guest.",
    ask: "Unknown laptops should not reach the staff network",
    story: ["Port gi5 is in a public corridor. Devices there must authenticate through RADIUS. Any that do not should land in Guest, VLAN 30.", "The RADIUS server will be 192.0.2.10 with the key LabRadiusKey123. It is not built yet, so nothing answers. That is fine: you are building the switch side and checking the fallback.", "Change gi5 only."],
    steps: [
      { id: "radius", title: "Add the RADIUS server for 802.1X", weight: 20, route: page("radius-client"), ...has("", ["radius-server host 192.0.2.10 key LabRadiusKey123 priority 1 usage dot1.x"]), web: ["Security", "RADIUS Client", "Add", "192.0.2.10", "Key", "802.1X", "Apply"], cli: "configure\nradius-server host 192.0.2.10 key LabRadiusKey123 priority 1 usage dot1.x\nend" },
      { id: "global", title: "Turn on 802.1X and make VLAN 30 the guest VLAN", weight: 25, route: page("dot1x-properties"), predicateId: "switchDot1x", params: { guest: 30 }, web: ["Security", "802.1X Authentication", "Properties", "Port-Based Authentication", "Guest VLAN 30", "Apply"], cli: "configure\ndot1x system-auth-control\ninterface vlan 30\ndot1x guest-vlan\nend" },
      { id: "port", title: "Set gi5 to Auto with 802.1X, MAC and the guest VLAN", weight: 30, route: page("port-authentication"), ...has("interface gi5", ["dot1x port-control auto", "dot1x guest-vlan enable", "dot1x authentication 802.1x mac"]), web: ["Host and Session Authentication", "GE5", "Multiple Sessions", "Port Authentication", "GE5", "Auto", "Guest VLAN, 802.1x and MAC", "Apply"], cli: "configure\ninterface gi5\ndot1x host-mode multi-sessions\ndot1x authentication 802.1x mac\ndot1x guest-vlan enable\ndot1x reauthentication\ndot1x timeout reauth-period 3600\ndot1x port-control auto\nend" },
      { id: "proof", title: "See the device on gi5 land in VLAN 30", weight: 20, route: page("bench"), predicateId: "switchPlaced", params: { device: "pc", vlan: 30 }, web: ["Open the Bench", "Look at Staff PC"], cli: "show dot1x interface gi5\nshow mac address-table" },
    ],
    debrief: ["The supplicant is the PC, the authenticator is the switch and the authentication server is RADIUS. The switch only passes the conversation along.", "Only set Auto on the ports you mean to. On your own port or the uplink, with no server answering, it cuts you off.", "Entra ID and Google do not speak RADIUS by themselves. Schools whose accounts live only there usually add a cloud RADIUS service."],
  }),
  lab({
    id: "N08", title: "DHCP snooping and friends", difficulty: "intermediate", prerequisites: ["N03"], fixtureId: "switch-rogue", handbook: "lab-l2",
    summary: "A home router is handing out wrong addresses. Stop it, and the next one.",
    ask: "Staff PC has a strange address",
    story: ["The PC on gi5 lost the network this morning. Look at its address on the bench and find where it came from.", "Turn on DHCP snooping, ARP inspection and IP source guard for VLAN 10, trusting only gi8.", "On gi7, add source guard, an edge port with BPDU guard, and storm control at 10 percent for broadcast and multicast. Leave VLAN 1 alone."],
    questions: [{ id: "port", label: "Which port was the unauthorised DHCP server on?" }],
    steps: [
      { id: "find", title: "Name the port with the unauthorised server", weight: 15, route: page("bench"), ...answer("port", "gi7", "ge7", "port 7", "7"), web: ["Open the Bench"], cli: "show mac address-table" },
      { id: "snoop", title: "Snoop DHCP in VLAN 10 and trust gi8", weight: 25, route: page("dhcp-snooping"), predicateId: "switchSections", params: { sections: { "": ["ip dhcp snooping", "ip dhcp snooping vlan 10"], "interface gi8": ["ip dhcp snooping trust"] } }, web: ["IPv4 Configuration", "DHCP Snooping/Relay", "Properties", "Enable", "Interface Settings", "VLAN 10", "Trusted Interfaces", "GE8", "Apply"], cli: "configure\nip dhcp snooping\nip dhcp snooping vlan 10\ninterface gi8\nip dhcp snooping trust\nend\nshow ip dhcp snooping" },
      { id: "arp", title: "Inspect ARP in VLAN 10 and trust gi8", weight: 15, route: page("arp-inspection"), predicateId: "switchSections", params: { sections: { "": ["ip arp inspection", "ip arp inspection vlan 10"], "interface gi8": ["ip arp inspection trust"] } }, web: ["Security", "ARP Inspection", "Properties", "Interface Settings", "GE8 trusted", "VLAN Settings", "VLAN 10", "Apply"], cli: "configure\nip arp inspection\nip arp inspection vlan 10\ninterface gi8\nip arp inspection trust\nend" },
      { id: "edge", title: "Protect gi7 with source guard, BPDU guard and storm control", weight: 25, route: page("storm-control"), predicateId: "switchSections", params: { sections: { "": ["ip source-guard"], "interface gi7": ["ip source-guard", "spanning-tree portfast", "spanning-tree bpduguard enable", "storm-control broadcast level 10", "storm-control multicast level 10"] } }, web: ["Security", "IP Source Guard", "GE7", "Spanning Tree", "STP Interface Settings", "GE7", "Security", "Storm Control", "GE7", "10 percent", "Apply"], cli: "configure\nip source-guard\ninterface gi7\nip source-guard\nspanning-tree portfast\nspanning-tree bpduguard enable\nstorm-control broadcast level 10\nstorm-control multicast level 10\nend" },
      { id: "proof", title: "See the staff PC get a correct address again", weight: 15, route: page("bench"), predicateId: "switchLease", params: { device: "pc", from: "switch" }, web: ["Open the Bench", "Look at the address of Staff PC"], cli: "show ip dhcp binding" },
    ],
    debrief: ["Trust follows the path to the real DHCP server: uplinks and the server's own port, never desks. The switch's own DHCP server does not arrive on a port, so it needs no trust.", "Snooping on a VLAN whose real server is behind an untrusted port stops everyone there from getting an address."],
  }),
  lab({
    id: "N09", title: "Spanning tree, LAG and mirroring", difficulty: "intermediate", prerequisites: ["N02"], fixtureId: "switch-vlans", handbook: "lab-ops",
    summary: "Choose the root bridge, bundle two cables and copy a port to Wireshark.",
    ask: "Core switch jobs before the holidays",
    story: ["This switch is the centre of the building, so it should be the spanning tree root. Set its priority to 4096.", "Ports gi3 and gi4 will go to the server room as one LACP bundle. Create LAG 1 as a trunk.", "The phone vendor wants a capture of gi5. Copy both directions to gi2 and plug the Wireshark PC in there."],
    steps: [
      { id: "root", title: "Set the bridge priority to 4096", weight: 25, route: page("stp-status"), ...has("", ["spanning-tree priority 4096"]), web: ["Spanning Tree", "STP Status & Global Settings", "Priority 4096", "Apply"], cli: "configure\nspanning-tree priority 4096\nend\nshow spanning-tree" },
      { id: "lag", title: "Bundle gi3 and gi4 with LACP as a trunk", weight: 35, route: page("lag-management"), predicateId: "switchSections", params: { sections: { "interface gi3": ["channel-group 1 mode auto"], "interface gi4": ["channel-group 1 mode auto"], "interface po1": ["switchport mode trunk"] } }, hints: ["After the bundle exists, set VLANs on the LAG and not on its ports."], web: ["Port Management", "Link Aggregation", "LAG Management", "LAG 1", "Edit", "LACP", "GE3 and GE4", "Apply", "VLAN Management", "Interface Settings", "LAG 1", "Trunk"], cli: "configure\ninterface range gi3-4\nchannel-group 1 mode auto\nexit\ninterface Port-channel1\ndescription LAB-LAG\nswitchport mode trunk\nend\nshow interfaces switchport Po1" },
      { id: "mirror", title: "Mirror gi5 to gi2 in both directions", weight: 25, route: page("span"), ...has("", ["monitor session 1 destination interface gi2", "monitor session 1 source interface gi5 both"]), web: ["Status and Statistics", "SPAN & RSPAN", "Session Destinations", "GE2", "Session Sources", "GE5, Rx and Tx", "Apply"], cli: "configure\nmonitor session 1 destination interface gi2\nmonitor session 1 source interface gi5 both\nend" },
      { id: "capture", title: "Plug the Wireshark PC into gi2", weight: 10, route: page("bench"), predicateId: "switchPlugged", params: { device: "capture", port: "gi2" }, web: ["Open the Bench", "Wireshark PC", "Plug into gi2"] },
    ],
    debrief: ["The lowest priority wins the root election. Every switch ships at 32768, so without a decision the winner is effectively random.", "A mirror copies everything, including private conversations. It needs permission, a reason, and removing when you finish."],
  }),
  lab({
    id: "N10", title: "Harden the management side", difficulty: "intermediate", prerequisites: ["N01"], fixtureId: "switch-fresh", handbook: "lab-harden",
    summary: "Close the gaps an audit found, without locking yourself out.",
    ask: "Audit findings on the wiring closet switch",
    story: ["The audit found: HTTP management is open, sessions never time out, logs stay on the switch, the clock shows UTC, and anyone can reach the login page.", "Turn off HTTP and keep HTTPS. End idle SSH and console sessions after 10 minutes. Send logs to 192.0.2.20. Set the time zone to EST, five hours behind UTC.", "Then allow management from 192.0.2.0/24 only. Your own PC is 192.0.2.50. Check the list before you turn it on."],
    steps: [
      { id: "http", title: "Turn off HTTP and keep HTTPS", weight: 20, route: page("tcp-udp-services"), predicateId: "switchHas", params: { section: "", lines: ["no ip http server"], absent: ["no ip http secure-server"] }, web: ["Security", "TCP/UDP Services", "Clear HTTP Service", "Apply"], cli: "show ip https\nconfigure\nno ip http server\nend" },
      { id: "idle", title: "End idle SSH and console sessions after 10 minutes", weight: 15, route: page("idle-session"), predicateId: "switchSections", params: { sections: { "line ssh": ["exec-timeout 10"], "line console": ["exec-timeout 10"] } }, web: ["Administration", "Idle Session Timeout", "SSH and Console 10", "Apply"], cli: "configure\nline ssh\nexec-timeout 10\nexit\nline console\nexec-timeout 10\nend" },
      { id: "log", title: "Send logs to 192.0.2.20", weight: 15, route: page("remote-log"), ...has("", ["logging host 192.0.2.20"]), web: ["Administration", "System Log", "Remote Log Servers", "Add", "192.0.2.20", "Apply"], cli: "configure\nlogging host 192.0.2.20\nend" },
      { id: "clock", title: "Set the time zone to EST, UTC-5", weight: 10, route: page("system-time"), ...has("", ["clock timezone EST -5"]), web: ["Administration", "Time Settings", "System Time", "EST, -5", "Apply"], cli: "configure\nclock timezone EST -5\nend\nshow clock" },
      { id: "acl", title: "Allow management from 192.0.2.0/24 only, and turn the list on", weight: 35, route: page("mgmt-access"), predicateId: "switchMgmtLimited", hints: ["Write the list, read it back, then activate it. If your PC is not in it, you lose the switch at once."], web: ["Security", "Mgmt Access Method", "Add rule", "Permit 192.0.2.0", "Add rule", "Deny all", "Active Access Profile", "Apply"], cli: "configure\nmanagement access-list LAB-MGMT\npermit ip-source 192.0.2.0 mask 255.255.255.0\ndeny\nexit\nend\nshow management access-list\nconfigure\nmanagement access-class LAB-MGMT\nend" },
    ],
    debrief: ["Confirm the new way in works before you close the old one. That applies to HTTP and HTTPS, and to access lists.", "If you do lock yourself out and have not saved, a power cycle brings back the last saved configuration. If you had saved, only the console cable would help."],
  }),
  lab({
    id: "N11", title: "Access control lists", difficulty: "intermediate", prerequisites: ["N03"], fixtureId: "switch-served", handbook: "lab-acl",
    summary: "Guests may use the internet and nothing internal.",
    ask: "Guests can reach the staff network",
    story: ["The switch routes between VLANs, so a visitor on gi4 (VLAN 30) can reach staff PCs in VLAN 10. That has to stop.", "Write an access list named GUEST-IN. Guests may ask for an address and use the internet. They may not reach 10.10.10.0/24 or 192.0.2.0/24.", "Apply it to traffic arriving from VLAN 30 and test from the visitor laptop."],
    questions: [{ id: "end", label: "What happens to traffic that matches no line in the list?" }],
    steps: [
      { id: "acl", title: "Block internal networks and allow the rest", weight: 50, route: page("ipv4-ace"), predicateId: "switchAcl", params: { vlan: 30, cases: [{ proto: "udp", src: "0.0.0.0", dst: "255.255.255.255", port: 67, permit: true }, { proto: "icmp", src: "10.10.30.100", dst: "10.10.10.100", permit: false }, { proto: "tcp", src: "10.10.30.100", dst: "192.0.2.67", port: 443, permit: false }, { proto: "tcp", src: "10.10.30.100", dst: "198.51.100.80", port: 443, permit: true }] }, hints: ["Order matters. The first line that matches decides.", "The mask in an access list is a wildcard: 0.0.0.255 means the last part can be anything.", "A list does nothing until it is bound."], web: ["Access Control", "IPv4-Based ACL", "Add GUEST-IN", "IPv4-Based ACE", "Add four rules", "ACL Binding (VLAN)", "VLAN 30", "Apply"], cli: "configure\nip access-list extended GUEST-IN\npermit udp any any any 67\ndeny ip 10.10.30.0 0.0.0.255 10.10.10.0 0.0.0.255\ndeny ip 10.10.30.0 0.0.0.255 192.0.2.0 0.0.0.255\npermit ip any any\nexit\ninterface vlan 30\nservice-acl input GUEST-IN\nend\nshow access-lists" },
      { id: "test", title: "Test from the visitor laptop: internet works, staff gateway does not", weight: 30, route: page("bench"), ...did("ping:visitor:198.51.100.80:ok", "ping:visitor:10.10.10.1:fail"), web: ["Open the Bench", "Visitor laptop", "Ping 198.51.100.80", "Ping 10.10.10.1"], cli: "show interfaces access-lists" },
      { id: "staff", title: "Staff still reach the internet", weight: 5, optional: true, route: page("bench"), ...reach(["pc", "198.51.100.80", true]) },
      { id: "end", title: "Say what happens to unmatched traffic", weight: 10, optional: true, ...answer("end", "denied", "it is denied", "deny", "dropped", "it is dropped", "blocked", "it is blocked") },
    ],
    debrief: ["Anything that matches nothing is denied. Forgetting the final permit is the most common mistake, and it looks like the network is down.", "Input means traffic arriving at the switch from that VLAN, so guest addresses are the source."],
  }),
  lab({
    id: "N12", title: "The switch as DHCP server", difficulty: "intermediate", prerequisites: ["N03"], fixtureId: "switch-routed", handbook: "lab-dhcp",
    summary: "Pin the management address, then hand out addresses in Data and Guest.",
    ask: "Nobody in the new VLANs gets an address",
    story: ["VLANs 10 and 30 have gateways but no DHCP server. Use the one in the switch.", "It refuses to start while the switch itself uses DHCP. First set VLAN 1 to its current address, 192.0.2.67 mask 255.255.255.0, and add a default route through 192.0.2.254.", "Then create LAB-DATA (10.10.10.100 to 10.10.10.200) and LAB-GUEST (10.10.30.100 to 10.10.30.200). Never create a pool for 192.0.2.0. That network already has a server."],
    steps: [
      { id: "pin", title: "Make the management address static and add the default route", weight: 30, route: page("ipv4-interface"), predicateId: "switchSections", params: { sections: { "interface vlan 1": ["ip address 192.0.2.67 255.255.255.0"], "": ["ip route 0.0.0.0 /0 192.0.2.254"] } }, hints: ["Type the address exactly. A typing mistake here cuts you off."], web: ["IPv4 Configuration", "IPv4 Interface", "VLAN 1", "Edit", "Static", "Apply", "IPv4 Static Routes", "Add", "Apply"], cli: "configure\ninterface vlan 1\nip address 192.0.2.67 255.255.255.0\nexit\nip route 0.0.0.0 /0 192.0.2.254\nend" },
      { id: "server", title: "Turn on the DHCP server", weight: 15, route: page("dhcp-properties"), ...has("", ["ip dhcp server"]), web: ["IPv4 Configuration", "DHCP Server", "Properties", "Enable", "Apply"], cli: "configure\nip dhcp server\nend" },
      { id: "data", title: "The staff PC gets an address from the switch", weight: 25, route: page("network-pools"), predicateId: "switchLease", params: { device: "pc", from: "switch" }, web: ["DHCP Server", "Network Pools", "Add LAB-DATA", "Range, mask and router", "Apply"], cli: "configure\nip dhcp pool network LAB-DATA\naddress low 10.10.10.100 high 10.10.10.200 255.255.255.0\ndefault-router 10.10.10.1\ndns-server 192.0.2.254\nlease 0 8\nend\nshow ip dhcp binding" },
      { id: "guest", title: "The visitor laptop gets an address from the switch", weight: 15, route: page("network-pools"), predicateId: "switchLease", params: { device: "visitor", from: "switch" }, web: ["DHCP Server", "Network Pools", "Add LAB-GUEST", "Apply"], cli: "configure\nip dhcp pool network LAB-GUEST\naddress low 10.10.30.100 high 10.10.30.200 255.255.255.0\ndefault-router 10.10.30.1\ndns-server 192.0.2.254\nend" },
      { id: "out", title: "The staff PC reaches the internet", weight: 10, route: page("bench"), ...did("ping:pc:198.51.100.80:ok"), hints: ["If it fails, look at the pool's default router and the switch's default route."], web: ["Open the Bench", "Staff PC", "Ping 198.51.100.80"] },
    ],
    debrief: ["The switch knows which pool belongs to which VLAN by its own address there. No address in the VLAN means no DHCP.", "Two DHCP servers on one network hand out conflicting addresses. Find out what already serves a network before you add one."],
  }),
  lab({
    id: "N13", title: "LLDP, Auto Voice VLAN and Smartport", difficulty: "intermediate", prerequisites: ["N04"], fixtureId: "switch-vlans", handbook: "lab-discovery",
    summary: "See the neighbours, let phones configure themselves and apply a port role in one step.",
    ask: "Get ready for forty new phones",
    story: ["Forty phones arrive next week. Nobody wants to configure each one, so turn on Auto Voice VLAN with VLAN 20.", "Apply the IP Phone + Desktop role to gi6, plug in the desk phone with its PC, and check that both land where they should.", "While you are there, record the name of the device on the uplink. LLDP will tell you."],
    questions: [{ id: "neighbour", label: "System name of the device on gi10" }],
    steps: [
      { id: "neighbour", title: "Name the device on the uplink", weight: 20, route: page("lldp-neighbors"), ...answer("neighbour", "core-rtr"), web: ["Administration", "Discovery - LLDP", "LLDP Neighbor Information"], cli: "show lldp neighbors" },
      { id: "auto", title: "Turn on Auto Voice VLAN with VLAN 20", weight: 30, route: page("voice-properties"), ...has("", ["voice vlan id 20", "voice vlan state auto-enabled"]), web: ["VLAN Management", "Voice VLAN", "Properties", "Voice VLAN ID 20", "Apply", "Enable Auto Voice VLAN", "Apply"], cli: "configure\nvoice vlan id 20\ny\nvoice vlan state auto-enabled\nend\nshow voice vlan" },
      { id: "role", title: "Give gi6 the IP Phone + Desktop role", weight: 25, route: page("smartport"), ...has("interface gi6", ["macro auto smartport type ip_phone_desktop"]), hints: ["Set the voice VLAN first. The role copies it into the trunk."], web: ["Smartport", "Interface Settings", "GE6", "Edit", "IP Phone + Desktop", "Apply"], cli: "configure\ninterface gi6\nmacro auto smartport type ip_phone_desktop\nend\nshow running-config interface gi6" },
      { id: "proof", title: "See the phone land in VLAN 20", weight: 20, route: page("bench"), predicateId: "switchMacs", params: { port: "gi6", vlans: { "80:5e:c0:00:53:20": 20 } }, web: ["Open the Bench", "Desk phone with a PC behind it", "Plug into gi6"], cli: "show mac address-table" },
    ],
    debrief: ["Over LLDP-MED the switch tells the phone: voice is VLAN 20, mark it CoS 5 and DSCP 46. The phone does the rest.", "Discovery also tells anyone who plugs in what the switch is and where to manage it. Turn LLDP and CDP off on ports the public can reach."],
  }),
  lab({
    id: "N14", title: "IGMP snooping", difficulty: "intermediate", prerequisites: ["N02"], fixtureId: "switch-served", handbook: "lab-igmp",
    summary: "Deliver paging and video only where it is wanted, and keep it working.",
    ask: "Paging stops after three minutes",
    story: ["Someone turned on IGMP snooping at another school. Paging through the phones worked for three minutes and then stopped.", "Set it up properly here for VLAN 10: multicast filtering, snooping, and whatever was missing at the other school.", "Record the missing piece on the ticket."],
    questions: [{ id: "missing", label: "What was missing at the other school?" }],
    steps: [
      { id: "filter", title: "Turn on multicast filtering and IGMP snooping", weight: 35, route: page("igmp"), ...has("", ["bridge multicast filtering", "ip igmp snooping", "ip igmp snooping vlan 10"]), web: ["Multicast", "Properties", "Bridge Multicast Filtering", "Apply", "IPv4 Multicast Configuration", "IGMP Snooping", "VLAN 10", "Apply"], cli: "configure\nbridge multicast filtering\nip igmp snooping\nip igmp snooping vlan 10\nend" },
      { id: "querier", title: "Make this switch the querier for VLAN 10", weight: 35, route: page("igmp"), ...has("", ["ip igmp snooping vlan 10 querier"]), web: ["Multicast", "IPv4 Multicast Configuration", "IGMP Snooping", "VLAN 10", "Edit", "IGMP Querier Status", "Apply"], cli: "configure\nip igmp snooping vlan 10 querier\nend\nshow ip igmp snooping interface 10" },
      { id: "missing", title: "Name the missing piece", weight: 25, ...answer("missing", "querier", "a querier", "the querier", "igmp querier", "an igmp querier", "the igmp querier", "no querier"), hints: ["Something has to keep asking who still wants the stream."] },
    ],
    debrief: ["Without a querier, nobody asks devices to confirm. The switch times out their memberships and stops delivering the stream.", "A multicast router normally asks. Small networks often have none, so one switch must do it."],
  }),
  lab({
    id: "N15", title: "Upgrade the firmware", difficulty: "intermediate", prerequisites: ["N01"], fixtureId: "switch-fresh", handbook: "lab-firmware",
    summary: "Back up, upload, save, reboot and check, in that order.",
    ask: "Security fix for the wiring closet switch",
    story: ["The switch runs firmware from February 2023. Install the approved release, 3.9.9.1-lab. The version is made up for this lab.", "Take a backup first and save the configuration. The switch is down while it restarts, and so is every phone it powers.", "Afterwards, check the active version."],
    questions: [{ id: "rollback", label: "Which operation goes back to the previous version?" }],
    steps: [
      { id: "backup", title: "Download a configuration backup", weight: 20, route: page("file-operations"), ...did("backup"), web: ["Administration", "File Management", "File Operations", "Backup File", "Apply"] },
      { id: "upload", title: "Upload the new firmware", weight: 20, route: page("firmware"), ...did("uploaded"), web: ["Administration", "File Management", "Firmware Operations", "Update Firmware", "HTTP/HTTPS", "Choose the file", "Apply"], cli: "show bootvar" },
      { id: "save", title: "Save the configuration", weight: 15, route: page("file-operations"), ...did("saved"), web: ["Click the Save icon", "Apply"], cli: "copy running-config startup-config\ny" },
      { id: "reboot", title: "Reboot into the new version", weight: 30, route: page("reboot"), predicateId: "switchFirmware", params: { version: "3.9.9.1-lab" }, web: ["Administration", "Reboot", "Immediate", "Reboot"], cli: "reload\ny" },
      { id: "rollback", title: "Know the way back", weight: 10, optional: true, route: page("firmware"), ...answer("rollback", "swap image", "swap", "swap images"), hints: ["Look at the operation types on the firmware page."] },
    ],
    debrief: ["The switch keeps two images. An upgrade writes to the inactive one and then swaps, so the old version is still there if something is wrong.", "A newer version can convert the configuration to a form the older one cannot read. That is why the backup comes first."],
  }),
  lab({
    id: "N16", title: "Small tools", difficulty: "intermediate", prerequisites: ["N02"], fixtureId: "switch-vlans", handbook: "lab-tools",
    summary: "Isolate neighbours, schedule power, test a cable and ping from the switch.",
    ask: "Odd jobs list",
    story: ["Devices on gi6 and gi7 must not reach each other, only the uplink. Make both protected ports.", "The access point on gi7 should be the last to lose power and should only run on weekdays from 07:00 to 19:00. Call the schedule WORK-HOURS.", "The socket on gi5 is unreliable. Run a cable test. Then ping the router, 192.0.2.254, from the switch."],
    steps: [
      { id: "protect", title: "Protect gi6 and gi7 from each other", weight: 20, route: page("port-settings"), predicateId: "switchSections", params: { sections: { "interface gi6": ["switchport protected-port"], "interface gi7": ["switchport protected-port"] } }, web: ["Port Management", "Port Settings", "GE6", "Edit", "Protected Port", "Apply", "Repeat for GE7"], cli: "configure\ninterface range gi6-7\nswitchport protected-port\nend" },
      { id: "range", title: "Create WORK-HOURS for weekdays, 07:00 to 19:00", weight: 25, route: page("time-range"), ...has("time-range WORK-HOURS", ["periodic list 07:00 to 19:00 mon tue wed thu fri"]), web: ["Administration", "Time Settings", "Time Range", "Add WORK-HOURS", "Recurring Range", "07:00 to 19:00, weekdays", "Apply"], cli: "configure\ntime-range WORK-HOURS\nperiodic list 07:00 to 19:00 mon tue wed thu fri\nend" },
      { id: "poe", title: "Give gi7 critical priority and the schedule", weight: 20, route: page("poe-settings"), ...has("interface gi7", ["power inline priority critical", "power inline auto time-range WORK-HOURS"]), web: ["Port Management", "PoE", "Settings", "GE7", "Edit", "Critical", "WORK-HOURS", "Apply"], cli: "configure\ninterface gi7\npower inline priority critical\npower inline auto time-range WORK-HOURS\nend\nshow power inline gi7" },
      { id: "cable", title: "Test the cable on gi5", weight: 15, route: page("copper-test"), ...did("cable:gi5"), web: ["Status and Statistics", "Diagnostics", "Copper Test", "GE5", "Copper Test"], cli: "test cable-diagnostics tdr interface gi5" },
      { id: "ping", title: "Ping the router from the switch", weight: 15, route: page("ping"), ...did("switch-ping:192.0.2.254:ok"), web: ["Administration", "Ping", "192.0.2.254", "Activate Ping"], cli: "ping 192.0.2.254" },
    ],
    debrief: ["Schedules follow the switch's clock. Set the time zone first, or the power goes off at the wrong hour.", "A ping from the switch tells you which side of it the problem is on. A cable test takes the port down briefly, so do not run one on a port in use."],
  }),
];
