# Model decisions

Where the simulator departs from the engineering spec, or picks one reading of it.

| Decision | Reason |
|---|---|
| Directory attributes sit on the account, not the person | Editing an Entra profile must not change Google. The person record only links accounts. |
| An Entra password reset ends password-based refresh sessions | Microsoft documents this for the Entra admin center. Passkey sessions survive, so revoking is still a separate, necessary step. |
| A Google password reset ends browser sessions and mail-scope app access | Google documents both. Other app grants remain. |
| Suspending a Google user resets sign-in cookies | Documented. App-owned sessions stay, because the effect on them is not stated. |
| Approval starts the activation | PIM documents that the member can start using the role after approval. The spec's separate "approved" state is merged into "activated". |
| An activation cannot be ended in its first five minutes | Documented PIM behaviour. |
| Privileged Role Administrator cannot read Entra audit logs | The role reference does not list that permission. |
| Every activity rule needs an Event condition | Documented. |
| Rules count across everyone by default | Documented. Per-user and per-address counting are labelled as lab extensions. |
| No separate lesson on reporting rules | Google merged them into activity rules. |
| Holders of, and people eligible for, a role are protected targets | Documented for role-assignable groups. Extended to directly eligible roles as a cautious simplification. |
| Three simulated consoles inside a browser frame | Learners need the real names, addresses and click order. A visible SIMULATION label, drawn icons and no sign-in page keep it from passing as the real product. |
| No reason box for resets, blocking or revoking | The products do not ask for one. The command still accepts a reason. PIM activation and approval still require one, as in the product. |
| Temporary passwords show a fixed fake value | Learners see the copy step without the lab ever creating a password. |
| School and department are required when creating a user | The products leave them optional. Dynamic groups and exercises here depend on them. |
| Vendor colours and type, but no logos or proprietary fonts | Learners should recognise the real consoles on sight. The SIMULATION bar and the absence of logos and sign-in pages keep the lab from passing as the real thing. |
| Plain text area instead of Monaco | The spec allows it. It keeps the content policy strict, uses a native control and avoids a large download. |
| ESLint 9 | The accessibility plugin does not yet accept ESLint 10. |
| Switch web pages run CLI lines | One interpreter means the web and the terminal cannot disagree, and learners can see the command behind each click. |
| VLANs in the switch lab use 10.10.x.x | Private addresses are what learners will meet at work. The management network and everything outside use documentation addresses. |
| Switch accounts are separate from Entra and Google roles | They live on the switch. Only the network technician and the instructor can sign in to it. |
| Locking yourself out is possible | It is the most common serious mistake on a managed switch. A power cycle restores the last saved configuration. |
| The new firmware version, 3.9.9.1-lab, is invented | The lab should not suggest which real release to install. |
| "Compact" fixture has 24 people | It holds the whole named cast, so every exercise can run against it in tests. |
| Unfinished attempts are not exported | An attempt is only meaningful with its tenant. |

If several browser tabs change the same workspace, the later change is refused and asks for a reload.
