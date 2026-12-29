export type Module = { id: string; title: string; lesson: { heading: string; body: string }[]; scenarioIds: string[] };

export const MODULES: Module[] = [
  {
    id: "accounts", title: "Accounts, groups and structure", scenarioIds: ["L01", "L02"],
    lesson: [
      { heading: "One person, two accounts", body: "Everyone in this district has an Entra account and a Google account. They share a login name and nothing else. Changing one never changes the other, so a request that covers both platforms means doing the work twice." },
      { heading: "Assigned and dynamic groups", body: "People are added to an assigned group by hand. A dynamic group has a rule, such as school equals Lakeside, and its members follow from user attributes. To change a dynamic group's members, correct the attribute." },
      { heading: "Organizational units are not groups", body: "A Google user sits in exactly one organizational unit, and its settings flow down to them. Groups can overlap. Moving someone to another unit changes which settings they receive." },
    ],
  },
  {
    id: "privilege", title: "Temporary privilege", scenarioIds: ["L03", "L04"],
    lesson: [
      { heading: "Eligible is not active", body: "An eligible assignment lets you ask for a role. It gives you no access until you activate it, and the access ends by itself." },
      { heading: "Pick the smallest role", body: "Helpdesk Administrator can reset an ordinary user's password. So can User Administrator, but that role can also create, change and block accounts. If both would work, activate the smaller one for the shortest useful time." },
      { heading: "Groups can carry roles", body: "A role-assignable group passes its directory role to every active member. Editing its membership is therefore a privileged act, which is why a Groups Administrator cannot do it." },
    ],
  },
  {
    id: "policy", title: "Conditional Access", scenarioIds: ["L05"],
    lesson: [
      { heading: "Every matching policy counts", body: "Conditional Access has no priority order. All policies that match a sign-in apply together, and a block always wins. An excluded user is outside that policy even if they are also included." },
      { heading: "Try it before you enforce it", body: "Report-only evaluates a policy and records the result without affecting anyone. Run What If on people who should be covered and people who should not, then turn the policy on. Keep emergency access accounts excluded." },
    ],
  },
  {
    id: "signins", title: "Reading sign-ins", scenarioIds: ["L06", "L07"],
    lesson: [
      { heading: "Country alone proves nothing", body: "Compare the device, the authentication used and the person's recent history. A known, managed laptop with MFA in a new country looks like travel. Failed passwords followed by one success on an unknown device look like someone guessing." },
      { heading: "What each action ends", body: "Blocking sign-in stops new sign-ins. Revoking sessions stops refresh tokens. Access tokens already issued keep working until they expire, and an app that keeps its own session decides for itself. Read what remains before you say an incident is contained." },
      { heading: "A password reset is not a full sign-out", body: "In the Entra admin center, a reset ends sessions that began with the password. A browser session that began with a passkey survives, so revoke sessions as a separate step." },
    ],
  },
  {
    id: "workspace", title: "Google detection and app access", scenarioIds: ["L08", "L09", "L12"],
    lesson: [
      { heading: "Rules watch events", body: "An activity rule names a data source, an event and conditions. It looks at events that arrive after it is on. Test it on past events first, because a rule that matches too much hides the alert that matters." },
      { heading: "App access outlives the browser", body: "When someone approves an app, the app gets its own access. Resetting sign-in cookies ends browser sessions but leaves that access in place. Revoke the app itself." },
      { heading: "Fix the rule, keep the signal", body: "If normal work sets off a rule, find what separates it from the real problem and add that as a condition. Turning the rule off also hides the next real event." },
    ],
  },
  {
    id: "exchange", title: "Exchange Online", scenarioIds: ["L13", "L14", "L15", "L16"],
    lesson: [
      { heading: "A mailbox is not an account", body: "The account lives in Entra and the mailbox lives in Exchange. Sign-in, passwords and sessions are Entra work. Delegation, forwarding and message trace are Exchange work, in a different admin center with a different role." },
      { heading: "Three kinds of delegation", body: "Read and manage (Full Access) opens the mailbox. Send as sends from its address with no other name shown. Send on behalf shows both names. None of them includes the others." },
      { heading: "Trace before you guess", body: "Message trace shows whether a message was delivered, filtered, quarantined or rejected, and which rule acted on it. Run it before you change any setting." },
    ],
  },
  {
    id: "switch-basics", title: "Switches: ports, VLANs and routing", scenarioIds: ["N01", "N02", "N03"],
    lesson: [
      { heading: "Two configurations", body: "Apply changes the running configuration at once. Save copies it to the startup configuration, which loads after a restart. An unsaved change disappears in a power cut." },
      { heading: "A VLAN is a switch inside the switch", body: "Devices in different VLANs cannot reach each other without a router, even on neighbouring ports. An access port belongs to one VLAN. A trunk carries several and tags all but one." },
      { heading: "Two ways to do everything", body: "The web interface and the command line change the same configuration. Click it first, then read the commands it produced. In interviews people ask for both." },
    ],
  },
  {
    id: "switch-voice", title: "Switches: phones and voice", scenarioIds: ["N04", "N05", "N13"],
    lesson: [
      { heading: "One socket, two devices", body: "The PC behind a phone sends untagged frames, which land in the data VLAN. The phone tags its own frames with the voice VLAN." },
      { heading: "Mark, trust, queue", body: "The phone marks its packets, the switch believes the mark, and the mark picks a queue. If any one of the three is missing, voice waits behind downloads." },
      { heading: "Let the switch tell the phone", body: "Over LLDP-MED the switch hands each phone its VLAN and markings, so nobody has to configure phones by hand." },
    ],
  },
  {
    id: "switch-security", title: "Switches: keeping the wrong things out", scenarioIds: ["N06", "N07", "N08", "N11"],
    lesson: [
      { heading: "How many, or who", body: "Port security counts MAC addresses. 802.1X asks each device to prove who it is through a RADIUS server, and sends the rest to a guest VLAN." },
      { heading: "Trust the path to the server", body: "DHCP snooping accepts server replies only from trusted ports. Trust uplinks, never desks. ARP inspection and source guard build on its records." },
      { heading: "First match wins", body: "An access list is read from the top and stops at the first match. Whatever matches nothing is denied." },
    ],
  },
  {
    id: "switch-operations", title: "Switches: running them", scenarioIds: ["N09", "N10", "N12", "N14", "N15", "N16"],
    lesson: [
      { heading: "Do not lock yourself out", body: "Know which port and VLAN you manage the switch through, and leave them alone. Check a management access list before you turn it on." },
      { heading: "Back up, change, check, save", body: "Take a backup first. Make the change, test it, and only then save. If the test fails, a restart undoes everything unsaved." },
      { heading: "Know the root and the server", body: "Decide which switch is the spanning tree root and what hands out addresses. Left alone, the network chooses for you." },
    ],
  },
  {
    id: "investigate", title: "Investigation and response", scenarioIds: ["L11", "L10"],
    lesson: [
      { heading: "Ask the logs a precise question", body: "Start with the table and a time range, filter to what matters, then group and count. In SigninLogs, ResultType is text and \"0\" means success." },
      { heading: "Password spraying", body: "One address trying one or two passwords against many accounts stays below lockout limits. It stands out when you group failures by address instead of by user. Then look for any success from the same address." },
      { heading: "Contain both sides", body: "When one person's credentials are exposed, check both platforms and act on each. Leave unrelated accounts alone, then test that old sessions no longer work." },
    ],
  },
];
