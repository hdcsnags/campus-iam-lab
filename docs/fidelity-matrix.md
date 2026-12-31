# Fidelity matrix

Verified 2026-12-28 against the linked documentation. "Matches" means the modelled part agrees with the source, not that the whole feature is covered. URLs for the source ids are in [reference-manifest.md](reference-manifest.md).

| Feature | Provider | Source | Real behaviour | Implemented subset | Limitations | Tests | Status |
|---|---|---|---|---|---|---|---|
| Role permissions | Entra | MS-ROLE | Each built-in role lists exact permissions | Seven roles with the permissions exercises need | No administrative units or custom roles | T04, T06, T10 | Matches |
| Who can reset whom | Entra | MS-RESET | Depends on the target's roles | Helpdesk helps ordinary users and Helpdesk holders. User Administrator adds Groups and User Administrators | Some low-privilege reader roles are not modelled | T10 | Matches |
| Role-assignable groups | Entra | MS-ROLEGROUP | Assigned membership only, no nesting, Privileged Role Administrator or owner manages | Same | Creation limits and licensing not modelled | T04, T05 | Matches |
| Dynamic groups | Entra | MS-GROUP | Rule language, no manual members | One attribute with equals | Real processing is not instant | T05 | Simplified |
| PIM activation | Entra | MS-PIM, MS-PIM-A | Justification, MFA, approval, time limit, 24-hour request life, five-minute minimum | Same | MFA is an acknowledgement. Tickets and notifications not modelled | T07 to T09 | Matches |
| PIM for Groups | Entra | MS-PIM-G | Member and owner eligibility | Membership only | No owner activation | T09 | Simplified |
| Password reset | Entra | MS-TOKEN | Ends password-based cookies and tokens. Some others survive | Password sessions end, passkey browser sessions stay | The documentation varies by portal and token type | T12 | Simplified |
| Revoke sessions | Entra | MS-REVOKE | Refresh tokens end. Access tokens last until expiry. Apps own their sessions | Same | Continuous access evaluation not modelled | T12 | Matches |
| Conditional Access | Entra | MS-CA, MS-CA-RO, MS-WHATIF | All matching policies apply, block wins, report-only is not enforced | Users, groups, apps, location, compliance, block, MFA | No strengths, sessions, risk, filters or combined controls | T11 | Simplified |
| Sign-in and audit tables | Entra | MS-SIGNIN, MS-AUDIT | Published schemas | Selected columns with published types. DeviceDetail is dynamic in one table and text in the other | Lab audit rows use representative operation names | T17 | Matches |
| Device logons | Defender | MS schema page | No UPN column | Six columns in a separate workspace | | T17 | Matches |
| Delegated admin | Google | G-ROLES, G-PRIV | User Management and Help Desk admins can be limited to a unit and cannot act on administrators | Same | Custom roles are examples | Scope test, T10 | Matches |
| Organizational units | Google | G-OU | One unit per user, settings inherited | Placement and admin scope | Settings not modelled | L02 | Simplified |
| Cookie reset | Google | G-USERSEC | Ends browser sign-ins, may take time | Immediate | Third-party SSO not modelled | T13 | Matches |
| Password reset | Google | G-RESET, G-OAUTHPW | Ends sessions, invalidates mail-scope tokens | Same | App passwords not modelled | L10 | Matches |
| Suspend | Google | G-SUSPEND | Blocks access, keeps data, resets cookies | Same | Effect on other tokens is not documented. The lab keeps them | T14 | Flagged |
| Revoke app access | Google | G-USERSEC, G-APPS | Removes one app. The user can approve it again | Same | App access control is described, not simulated | T13, L09 | Matches |
| Activity rules | Google | G-RULE | Event condition, AND/OR, threshold, alerts. Actions on some sources | Alert-only rules | No nesting. Per-user counting and quiet period are lab extensions | T15, T16 | Simplified |
| Alert center | Google | G-ALERT | Status, severity, assignee, history | Same, plus a finding | No system-defined alerts | L08, L12 | Simplified |
| Investigation | Google | G-INV | Many sources, bulk actions | Four sources, read-only | No bulk actions | L08, L09 | Simplified |
| Shared mailbox | Exchange | MS-EXO-SHARED | Add, name, address, then members | Same | No licence or size limits | L13, e2e 8 | Matches |
| Mailbox delegation | Exchange | MS-EXO-PERM | Full Access, Send as and Send on behalf are separate | Same | Changes are immediate | L13, e2e 8 | Matches |
| Forwarding | Exchange | MS-EXO-FWD, MS-EXO-COMP | Internal or external address, with or without a copy | Same, one address box | Outbound spam policy limits not modelled | L15, e2e 8 | Simplified |
| Distribution lists | Exchange | MS-EXO-DL | Wizard, owners, members, settings | Same steps | Join and delivery settings not modelled | L16 | Simplified |
| Message trace | Exchange | MS-EXO-TRACE | Default queries, filters, three report types | Summary report only | No downloads or saved queries | L14, e2e 8 | Simplified |
| Mail flow rules | Exchange | MS-EXO-RULES | Many conditions and actions, created disabled | Four conditions, four actions, one exception | Checked against sample messages only | L16, e2e 8 | Simplified |
| KQL | Microsoft | MS-KQL, MS-KQL-STR | Full language | See Supported here on the query page | One table, no let, join, union, arrays or arithmetic | T17, T18 | Simplified |
| Switch menus and pages | Cisco | C-ADMIN | Many more pages. Basic mode hides some | 70 pages with the real names and order | Which pages Basic mode hides is approximate. Some long pages are split or shortened | `switch.test.ts`, e2e S1, S4 | Simplified |
| Switch command line | Cisco | C-CLI | Full command set | Commands used in the handbook, with short forms, `?`, Tab and Y/N prompts | Unknown commands are refused, including real ones outside the lab. Common `show` output follows output recorded on a CBS350. Other output is approximate | `switch.test.ts` | Simplified |
| Running and startup configuration | Cisco | C-ADMIN | Apply changes the running one. Save copies it | Same. A restart loads the saved one | Scheduled reboot and factory reset not modelled | S2, S3 | Matches |
| VLANs, trunks, voice VLAN | Cisco | C-ADMIN | Per-port membership, OUI and Auto Voice | Same for access and trunk | General and Customer modes, GVRP and private VLANs not modelled | N02, N04, N13 | Simplified |
| Port security, BPDU guard, recovery | Cisco | C-ADMIN | Lock modes, three actions, err-disable | Limits and shutdown act on attached devices | Lock modes behave alike apart from the limit | N06 | Simplified |
| 802.1X | Cisco | C-ADMIN | RADIUS decides | No RADIUS server answers, so devices fall back to the guest VLAN | Successful authentication not modelled | N07 | Simplified |
| DHCP snooping, ARP inspection, source guard | Cisco | C-ADMIN | Filter by trust and bindings | Snooping stops an untrusted server | ARP inspection and source guard are configured and shown, but no attack is simulated | N08 | Simplified |
| Access lists, routing, DHCP server | Cisco | C-ADMIN | First match wins, deny at the end | Same, on VLAN interfaces, for ping tests | No IPv6 or MAC lists | N11, N12 | Simplified |
| QoS, spanning tree, LAG, mirroring, IGMP, PoE schedules | Cisco | C-ADMIN | Affect live traffic | Configuration and status only | The lab has no traffic, so it cannot show the effect | N05, N09, N14, N16 | Simplified |
| Firmware upgrade | Cisco | C-ADMIN | Two images, swap, reboot | Same steps with an invented version | The handbook chapter was not tested on a real switch | N15 | Simplified |
| ARP Proxy for lab VLANs on a home network | Cisco | C-ADMIN, C-CLI | Answers ARP for addresses routed through another interface | Not simulated. The handbook chapter describes it and its commands are copy-only | Tested on a real CBS350 from the switch itself, not with a client device. Addresses in the chapter are stand-ins | None | Simplified |

## How closely the consoles match

| Console | Names and click order | Layout | Addresses |
|---|---|---|---|
| Entra | Microsoft's current written steps | Microsoft's public screenshots, some of them older | Home and Conditional Access confirmed. Other page addresses are not |
| Exchange | Microsoft's written steps | Message trace from screenshots. Mailboxes, groups and rules are approximate | Home, message trace and rules confirmed. Mailboxes and groups are not |
| Google Admin | Google's written help | Colours, menu and tables matched to live screenshots of four pages. The Users pages were not among them | Users, groups, organizational units and alert center confirmed. Others are not |
| Cisco switch | Cisco's administration guide and a lab guide written on a CBS350-8FP-E-2G | Approximate. Built from the written guide, not from screenshots | Every switch has its own address, so the lab uses 192.0.2.67 |

The address bar in the lab shows which addresses are confirmed. The list is in `src/curriculum/places.ts`. Dashed purple boxes hold tools that do not exist in the real consoles. Controls outside the lab say so when clicked. Entra and Google Admin colours, type sizes and spacing were matched by eye to screenshots of the live consoles, which stay out of the repository. Exchange follows Fluent 2 and was not compared with a live screen. The interface uses no vendor logos or images. Microsoft pages use Segoe UI where the computer has it. Google pages use Roboto, bundled under the Open Font License, in place of Google Sans.

## Unverified or unclear

- Google does not state what suspension does to existing OAuth tokens.
- Google pages disagree about the privilege needed to view system-defined rules. The lab does not model them.
- Admin console labels were not compared with a live tenant. Terms come from documentation and API references.
- Google features depend on the edition. The lab assumes Education Plus. Education Standard documents rules as notification only, without thresholds.
