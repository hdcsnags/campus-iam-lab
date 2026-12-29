/**
 * Every console page in the lab, its real address and its menu path.
 * `confirmed` means the address is printed in the vendor's public documentation. Where it is false,
 * the page is real but the exact address was not found there, so learners should rely on the menu path.
 */
import { SWITCH_PAGES } from "./switchMenu";
export type ConsoleId = "entra" | "exchange" | "google" | "switch";
export type Place = { console: ConsoleId; title: string; path: string[]; url: string; confirmed: boolean; match: RegExp; route?: string };

export const CONSOLES: Record<ConsoleId, { name: string; home: string; url: string }> = {
  entra: { name: "Microsoft Entra admin center", home: "/entra", url: "https://entra.microsoft.com" },
  exchange: { name: "Exchange admin center", home: "/exchange", url: "https://admin.exchange.microsoft.com" },
  google: { name: "Google Admin console", home: "/google", url: "https://admin.google.com" },
  switch: { name: "Cisco switch", home: "/switch", url: "https://192.0.2.67" },
};
const E = "https://entra.microsoft.com/";
const X = "https://admin.exchange.microsoft.com/";
const G = "https://admin.google.com/";
const p = (console: ConsoleId, title: string, path: string, url: string, confirmed: boolean, match: RegExp, route?: string): Place => ({ console, title, path: path.split(" > "), url, confirmed, match, route });

/** Most specific first: the first match wins. */
export const PLACES: Place[] = [
  p("entra", "Create new user", "Entra ID > Users > New user > Create new user", `${E}#view/Microsoft_AAD_UsersAndTenants/CreateUser.ReactView`, false, /^\/entra\/users\/new/, "/entra/users/new"),
  p("entra", "User", "Entra ID > Users > select the user", `${E}#view/Microsoft_AAD_UsersAndTenants/UserProfileMenuBlade/~/overview/userId/{user object ID}`, false, /^\/entra\/users\/./),
  p("entra", "Users", "Entra ID > Users", `${E}#view/Microsoft_AAD_UsersAndTenants/UserManagementMenuBlade/~/AllUsers`, false, /^\/entra\/users/, "/entra/users"),
  p("entra", "New group", "Entra ID > Groups > All groups > New group", `${E}#view/Microsoft_AAD_IAM/AddGroupBlade`, false, /^\/entra\/groups\/new/, "/entra/groups/new"),
  p("entra", "Group", "Entra ID > Groups > All groups > select the group", `${E}#view/Microsoft_AAD_IAM/GroupDetailsMenuBlade/~/Overview/groupId/{group object ID}`, false, /^\/entra\/groups\/./),
  p("entra", "All groups", "Entra ID > Groups > All groups", `${E}#view/Microsoft_AAD_IAM/GroupsManagementMenuBlade/~/AllGroups`, false, /^\/entra\/groups/, "/entra/groups"),
  p("entra", "Roles and administrators", "Entra ID > Roles & admins", `${E}#view/Microsoft_AAD_IAM/RolesManagementMenuBlade/~/AllRoles`, false, /^\/entra\/roles/, "/entra/roles"),
  p("entra", "Approve requests", "ID Governance > Privileged Identity Management > Approve requests", `${E}#view/Microsoft_Azure_PIMCommon/ApproveRequestMenuBlade/~/aadmigratedroles`, false, /^\/entra\/pim\?.*tab=approve/, "/entra/pim?tab=approve"),
  p("entra", "My roles", "ID Governance > Privileged Identity Management > My roles", `${E}#view/Microsoft_Azure_PIMCommon/ActivationMenuBlade/~/aadmigratedroles`, false, /^\/entra\/pim(\?.*tab=mine|$)/, "/entra/pim?tab=mine"),
  p("entra", "Privileged Identity Management", "ID Governance > Privileged Identity Management", `${E}#view/Microsoft_Azure_PIMCommon/CommonMenuBlade/~/quickStart`, false, /^\/entra\/pim/, "/entra/pim?tab=roles"),
  p("entra", "Named locations", "Entra ID > Conditional Access > Named locations", `${E}#view/Microsoft_AAD_ConditionalAccess/ConditionalAccessBlade/~/NamedLocations/menuId//fromNav/`, false, /^\/entra\/conditional-access\?.*tab=locations/, "/entra/conditional-access?tab=locations"),
  p("entra", "Conditional Access policy", "Entra ID > Conditional Access > Policies > New policy", `${E}#view/Microsoft_AAD_ConditionalAccess/PolicyBlade`, true, /^\/entra\/conditional-access\/./, "/entra/conditional-access/new"),
  p("entra", "Conditional Access policies", "Entra ID > Conditional Access > Policies", `${E}#view/Microsoft_AAD_ConditionalAccess/ConditionalAccessBlade/~/Policies/menuId//fromNav/`, true, /^\/entra\/conditional-access/, "/entra/conditional-access"),
  p("entra", "Sign-in logs", "Entra ID > Monitoring & health > Sign-in logs", `${E}#view/Microsoft_AAD_IAM/SignInEventsV3Blade`, false, /^\/entra\/sign-ins/, "/entra/sign-ins"),
  p("entra", "Audit logs", "Entra ID > Monitoring & health > Audit logs", `${E}#view/Microsoft_AAD_IAM/AuditEventsV2Blade`, false, /^\/entra\/audit/, "/entra/audit"),
  p("entra", "Home", "Home", E, true, /^\/entra\/?$/, "/entra"),

  p("exchange", "Mailboxes", "Recipients > Mailboxes", `${X}#/mailboxes`, false, /^\/exchange\/mailboxes/, "/exchange/mailboxes"),
  p("exchange", "Groups", "Recipients > Groups", `${X}#/groups`, false, /^\/exchange\/groups/, "/exchange/groups"),
  p("exchange", "Message trace", "Mail flow > Message trace", `${X}#/messagetrace`, true, /^\/exchange\/message-trace/, "/exchange/message-trace"),
  p("exchange", "Rules", "Mail flow > Rules", `${X}#/transportrules`, true, /^\/exchange\/rules/, "/exchange/rules"),
  p("exchange", "Home", "Home", X, true, /^\/exchange\/?$/, "/exchange"),

  p("google", "Add new user", "Directory > Users > Add new user", `${G}ac/users`, false, /^\/google\/users\/new/, "/google/users/new"),
  p("google", "User account", "Directory > Users > click the user's name", `${G}ac/users/{user ID}`, false, /^\/google\/users\/./),
  p("google", "Users", "Directory > Users", `${G}ac/users`, true, /^\/google\/users/, "/google/users"),
  p("google", "Group", "Directory > Groups > click the group's name", `${G}ac/groups/{group ID}`, false, /^\/google\/groups\/./),
  p("google", "Groups", "Directory > Groups", `${G}ac/groups`, true, /^\/google\/groups/, "/google/groups"),
  p("google", "Organizational units", "Directory > Organizational units", `${G}ac/orgunits`, true, /^\/google\/organizational-units/, "/google/organizational-units"),
  p("google", "Rules", "Rules", `${G}ac/ax/rules`, false, /^\/google\/security\/rules/, "/google/security/rules"),
  p("google", "Alert details", "Security > Alert center > click the alert", `${G}ac/ac`, false, /^\/google\/security\/alerts\/./),
  p("google", "Alert center", "Security > Alert center", `${G}ac/ac`, true, /^\/google\/security\/alerts/, "/google/security/alerts"),
  p("google", "Audit and investigation", "Reporting > Audit and investigation", `${G}ac/reporting/audit`, false, /^\/google\/investigate\?.*from=reporting/, "/google/investigate?from=reporting"),
  p("google", "Investigation tool", "Security > Security center > Investigation tool", `${G}ac/sc/investigation`, false, /^\/google\/investigate/, "/google/investigate"),
  p("google", "Home", "Home", G, true, /^\/google\/?$/, "/google"),

  p("switch", "Terminal", "SSH client", "ssh admin@192.0.2.67", true, /^\/switch\/terminal/, "/switch/terminal"),
  p("switch", "Bench", "The bench", "https://192.0.2.67/", true, /^\/switch\/bench/, "/switch/bench"),
  ...SWITCH_PAGES.map((x) => p("switch", x.title, x.path.join(" > "), "https://192.0.2.67/", true, new RegExp(`^/switch${x.id === "getting-started" ? "/?$" : `/${x.id}$`}`), x.id === "getting-started" ? "/switch" : `/switch/${x.id}`)),
];

export const placeFor = (pathAndSearch: string): Place | undefined => PLACES.find((x) => x.match.test(pathAndSearch));

const tidy = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/%7e/g, "~").replace(/\?[^#]*/, "").replace(/\/+$/, "");
/** Lab page for a typed address. Any known host opens at least its home page. */
export function routeFor(typed: string): string | undefined {
  const want = tidy(typed);
  if (want === "192.0.2.67") return "/switch";
  const exact = PLACES.find((x) => x.route && tidy(x.url) === want && !x.route.endsWith("/new")) ?? PLACES.find((x) => x.route && tidy(x.url) === want);
  if (exact) return exact.route;
  if (want === "admin.cloud.microsoft/exchange" || want.startsWith("admin.cloud.microsoft/exchange#/")) return routeFor(`${X}${want.split("exchange")[1] ?? ""}`) ?? "/exchange";
  const host = want.split(/[/#]/)[0];
  return (Object.keys(CONSOLES) as ConsoleId[]).map((c) => CONSOLES[c]).find((c) => tidy(c.url) === host)?.home;
}
