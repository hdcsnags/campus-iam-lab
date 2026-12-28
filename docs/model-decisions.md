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
| Plain text area instead of Monaco | The spec allows it. It keeps the content policy strict, uses a native control and avoids a large download. |
| ESLint 9 | The accessibility plugin does not yet accept ESLint 10. |
| "Compact" fixture has 24 people | It holds the whole named cast, so every exercise can run against it in tests. |
| Unfinished attempts are not exported | An attempt is only meaningful with its tenant. |

If several browser tabs change the same workspace, the later change is refused and asks for a reload.
