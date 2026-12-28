/** Official references. `checked` is when the page was last read against this lab. */
export type Source = { id: string; title: string; url: string; provider: "Microsoft" | "Google"; checked: string };
const D = "2026-12-28";
const ms = (id: string, title: string, path: string): Source => ({ id, title, url: `https://learn.microsoft.com/en-us/${path}`, provider: "Microsoft", checked: D });
const g = (id: string, title: string, path: string): Source => ({ id, title, url: `https://knowledge.workspace.google.com/admin/${path}`, provider: "Google", checked: D });

export const SOURCES: Source[] = [
  ms("MS-300", "SC-300 Identity and Access Administrator", "credentials/certifications/identity-and-access-administrator/"),
  ms("MS-ROLE", "Microsoft Entra built-in roles", "entra/identity/role-based-access-control/permissions-reference"),
  ms("MS-RESET", "Who can reset passwords", "entra/identity/role-based-access-control/privileged-roles-permissions#who-can-reset-passwords"),
  ms("MS-GROUP", "Dynamic membership rules", "entra/identity/users/groups-dynamic-membership"),
  ms("MS-ROLEGROUP", "Role-assignable groups", "entra/identity/role-based-access-control/groups-concept"),
  ms("MS-PIM", "Activate Microsoft Entra roles in PIM", "entra/id-governance/privileged-identity-management/pim-how-to-activate-role"),
  ms("MS-PIM-A", "Approve or deny PIM requests", "entra/id-governance/privileged-identity-management/pim-approval-workflow"),
  ms("MS-PIM-G", "PIM for Groups", "entra/id-governance/privileged-identity-management/concept-pim-for-groups"),
  ms("MS-CA", "How Conditional Access policies combine", "entra/identity/conditional-access/concept-conditional-access-policies"),
  ms("MS-CA-RO", "Report-only mode", "entra/identity/conditional-access/concept-conditional-access-report-only"),
  ms("MS-WHATIF", "The What If tool", "entra/identity/conditional-access/what-if-tool"),
  ms("MS-BREAK", "Emergency access accounts", "entra/identity/role-based-access-control/security-emergency-access"),
  ms("MS-REVOKE", "Revoke user access in an emergency", "entra/identity/users/users-revoke-access"),
  ms("MS-TOKEN", "Refresh tokens and what ends them", "entra/identity-platform/refresh-tokens"),
  ms("MS-ERR", "Entra sign-in error codes", "entra/identity-platform/reference-error-codes"),
  ms("MS-SIGNIN", "SigninLogs table", "azure/azure-monitor/reference/tables/signinlogs"),
  ms("MS-AUDIT", "AuditLogs table", "azure/azure-monitor/reference/tables/auditlogs"),
  ms("MS-KQL", "Kusto query language", "kusto/query/"),
  ms("MS-KQL-STR", "KQL string operators", "kusto/query/datatypes-string-operators"),
  g("G-USERSEC", "Manage a user's security settings", "security/manage-a-users-security-settings"),
  g("G-RESET", "Reset a user's password", "users/reset-a-users-password"),
  g("G-OAUTHPW", "OAuth tokens after a password change", "apps/automatic-oauth-20-token-revocation-upon-password-change"),
  g("G-SUSPEND", "Suspend a user temporarily", "users/suspend-a-user-temporarily"),
  g("G-APPS", "Control which apps access Workspace data", "apps/control-which-third-party-and-internal-apps-access-google-workspace-data"),
  g("G-RULE", "Create and manage activity rules", "security/create-and-manage-activity-rules"),
  g("G-INV", "About the security investigation tool", "security/about-the-security-investigation-tool"),
  g("G-ALERT", "Use the alert center", "security/use-the-alert-center"),
  g("G-PRIV", "Administrator privilege definitions", "users/administrator-privilege-definitions"),
  g("G-ROLES", "Prebuilt administrator roles", "users/prebuilt-administrator-roles"),
  g("G-OU", "How the organizational structure works", "users/advanced/how-the-organizational-structure-works"),
  { id: "G-EVENTS", title: "Drive audit event names", url: "https://developers.google.com/workspace/admin/reports/v1/appendix/activity/drive", provider: "Google", checked: D },
];
export const sourceById = (id: string): Source | undefined => SOURCES.find((s) => s.id === id);
