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
    id: "investigate", title: "Investigation and response", scenarioIds: ["L11", "L10"],
    lesson: [
      { heading: "Ask the logs a precise question", body: "Start with the table and a time range, filter to what matters, then group and count. In SigninLogs, ResultType is text and \"0\" means success." },
      { heading: "Password spraying", body: "One address trying one or two passwords against many accounts stays below lockout limits. It stands out when you group failures by address instead of by user. Then look for any success from the same address." },
      { heading: "Contain both sides", body: "When one person's credentials are exposed, check both platforms and act on each. Leave unrelated accounts alone, then test that old sessions no longer work." },
    ],
  },
];
