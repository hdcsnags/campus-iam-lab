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
| KQL | Microsoft | MS-KQL, MS-KQL-STR | Full language | See Supported here on the query page | One table, no let, join, union, arrays or arithmetic | T17, T18 | Simplified |

## Unverified or unclear

- Google does not state what suspension does to existing OAuth tokens.
- Google pages disagree about the privilege needed to view system-defined rules. The lab does not model them.
- Admin console labels were not compared with a live tenant. Terms come from documentation and API references.
- Google features depend on the edition. The lab assumes Education Plus. Education Standard documents rules as notification only, without thresholds.
