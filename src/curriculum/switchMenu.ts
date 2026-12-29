/** Menu of the switch's web interface. Names follow Cisco's CBS350 administration guide. A page without an id is not in the lab. */
export type SwitchMenu = { label: string; id?: string; /** Hidden in Basic display mode. */ advanced?: boolean; items?: SwitchMenu[] };
const p = (label: string, id?: string, advanced?: boolean): SwitchMenu => ({ label, id, advanced });
const g = (label: string, items: SwitchMenu[], advanced?: boolean): SwitchMenu => ({ label, items, advanced });
const A = true;
export const SWITCH_MENU: SwitchMenu[] = [
  p("Getting Started", "getting-started"), p("Dashboard"),
  g("Configuration Wizards", [p("Getting Started Wizard"), p("VLAN Configuration Wizard"), p("ACL Configuration Wizard")]),
  g("Status and Statistics", [p("System Summary", "system-summary"), p("CPU Utilization"), p("Port Utilization"), p("Interface", "interface-stats"), p("Health and Power", "health"), g("SPAN & RSPAN", [p("Session Destinations", "span"), p("Session Sources", "span-sources")], A), g("Diagnostics", [p("Copper Test", "copper-test"), p("Optical Module Status")]), g("View Log", [p("RAM Memory", "ram-log"), p("Flash Memory")])]),
  g("Administration", [p("System Settings", "system-settings"), p("User Accounts"), p("Idle Session Timeout", "idle-session"), g("Time Settings", [p("System Time", "system-time"), p("Time Range", "time-range", A), p("Recurring Range", "recurring-range", A)]), g("System Log", [p("Log Settings"), p("Remote Log Servers", "remote-log")]), g("File Management", [p("Firmware Operations", "firmware"), p("File Operations", "file-operations"), p("File Directory")]), p("Reboot", "reboot"), g("Discovery - LLDP", [p("Properties", "lldp-properties"), p("Port Settings", "lldp-ports"), p("LLDP Neighbor Information", "lldp-neighbors")], A), g("Discovery - CDP", [p("CDP Neighbor Information", "cdp-neighbors")], A), p("Locate Device"), p("Ping", "ping"), p("Traceroute")]),
  g("Port Management", [p("Port Settings", "port-settings"), p("Error Recovery Settings", "error-recovery", A), g("Link Aggregation", [p("LAG Management", "lag-management"), p("LAG Settings"), p("LACP")]), g("PoE", [p("Properties"), p("Settings", "poe-settings")]), p("Green Ethernet")]),
  g("Smartport", [p("Properties"), p("Smartport Type Settings"), p("Interface Settings", "smartport")]),
  g("VLAN Management", [p("VLAN Settings", "vlan-settings"), p("Interface Settings", "vlan-interface-settings"), p("Port to VLAN", "port-to-vlan"), p("Port VLAN Membership", "port-vlan-membership"), g("Voice VLAN", [p("Properties", "voice-properties"), p("Auto Voice VLAN"), p("Telephony OUI", "telephony-oui"), p("Telephony OUI Interface", "telephony-oui-interface")])]),
  g("Spanning Tree", [p("STP Status & Global Settings", "stp-status"), p("STP Interface Settings", "stp-interface-settings"), p("RSTP Interface Settings")]),
  g("MAC Address Tables", [p("Static Addresses"), p("Dynamic Addresses", "dynamic-addresses")]),
  g("Multicast", [p("Properties", "multicast"), g("IPv4 Multicast Configuration", [p("IGMP Snooping", "igmp")])], A),
  g("IPv4 Configuration", [p("IPv4 Interface", "ipv4-interface"), p("IPv4 Static Routes", "static-routes", A), p("IPv4 Forwarding Table", "forwarding-table", A), g("DHCP Snooping/Relay", [p("Properties", "dhcp-snooping"), p("Interface Settings", "snooping-vlans"), p("DHCP Snooping Trusted Interfaces", "snooping-trust")], A), g("DHCP Server", [p("Properties", "dhcp-properties"), p("Network Pools", "network-pools"), p("Static Hosts"), p("Address Binding", "address-binding")])]),
  g("Security", [p("RADIUS Client", "radius-client", A), p("RADIUS Server", undefined, A), g("Mgmt Access Method", [p("Access Profiles", "mgmt-access"), p("Profile Rules", "mgmt-rules")], A), p("SSL Server"), p("SSH Server", "ssh-server"), p("TCP/UDP Services", "tcp-udp-services"), p("Storm Control", "storm-control"), p("Port Security", "port-security"), g("802.1X Authentication", [p("Properties", "dot1x-properties"), p("Port Authentication", "port-authentication"), p("Host and Session Authentication", "host-session")], A), g("IP Source Guard", [p("Properties", "ip-source-guard"), p("Interface Settings", "source-guard-interfaces")], A), g("ARP Inspection", [p("Properties", "arp-inspection"), p("Interface Settings", "arp-interfaces"), p("VLAN Settings", "arp-vlans")], A)]),
  g("Access Control", [p("MAC-Based ACL"), p("IPv4-Based ACL", "ipv4-acl"), p("IPv4-Based ACE", "ipv4-ace"), p("ACL Binding (VLAN)", "acl-binding"), p("ACL Binding (Port)")], A),
  g("Quality of Service", [g("General", [p("QoS Properties", "qos-properties"), p("Queue"), p("DSCP to Queue", "dscp-to-queue")]), g("QoS Basic Mode", [p("Global Settings", "qos-global"), p("Interface Settings", "qos-interface")]), g("QoS Advanced Mode", [p("Policy Table")])], A),
  g("SNMP", [p("Groups"), p("Users"), p("Communities")], A),
];
export type SwitchPage = { id: string; title: string; path: string[]; advanced: boolean };
const walk = (items: SwitchMenu[], path: string[], advanced: boolean): SwitchPage[] => items.flatMap((m) => {
  const here = [...path, m.label], adv = advanced || !!m.advanced;
  return [...(m.id ? [{ id: m.id, title: m.label, path: here, advanced: adv }] : []), ...walk(m.items ?? [], here, adv)];
});
export const SWITCH_PAGES: SwitchPage[] = walk(SWITCH_MENU, [], false);
export const switchPage = (id: string): SwitchPage | undefined => SWITCH_PAGES.find((x) => x.id === id);
