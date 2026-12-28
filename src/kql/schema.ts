/** Read-only adapters from tenant state to tables that use the published column names and types. */
import type { AuditEvent, EventRow, LabState } from "../domain/contracts";
import type { Value } from "./ast";
import type { Column, Table } from "./executor";
import { ms } from "../domain/time";
import { personaById } from "../domain/personas";
import { actorAccount } from "../domain/permissions";

export type Environment = "sentinel" | "defender";
export const ENVIRONMENTS: { id: Environment; name: string; note: string }[] = [
  { id: "sentinel", name: "Log Analytics workspace", note: "Sentinel-style tables. Times are in TimeGenerated." },
  { id: "defender", name: "Advanced hunting", note: "Defender XDR schema. Times are in Timestamp. Not always available from Sentinel." },
];

const signinColumns = (detail: "dynamic" | "string"): Column[] => [
  { name: "TimeGenerated", type: "datetime" }, { name: "UserPrincipalName", type: "string" }, { name: "UserDisplayName", type: "string" }, { name: "UserId", type: "string" },
  { name: "IPAddress", type: "string" }, { name: "Location", type: "string" }, { name: "AppDisplayName", type: "string" }, { name: "ClientAppUsed", type: "string" },
  { name: "ResultType", type: "string" }, { name: "ResultDescription", type: "string" }, { name: "ConditionalAccessStatus", type: "string" }, { name: "AuthenticationRequirement", type: "string" },
  { name: "IsInteractive", type: "bool" }, { name: "DeviceDetail", type: detail }, { name: "CorrelationId", type: "string" },
];

export const TABLES: Record<string, { environment: Environment; description: string; source: string; columns: Column[] }> = {
  SigninLogs: { environment: "sentinel", description: "Interactive Entra sign-ins. ResultType \"0\" is success.", source: "https://learn.microsoft.com/en-us/azure/azure-monitor/reference/tables/signinlogs", columns: signinColumns("dynamic") },
  AADNonInteractiveUserSignInLogs: { environment: "sentinel", description: "Token refreshes made by apps on a user's behalf. DeviceDetail is text here, not dynamic.", source: "https://learn.microsoft.com/en-us/azure/azure-monitor/reference/tables/aadnoninteractiveusersigninlogs", columns: signinColumns("string") },
  AuditLogs: {
    environment: "sentinel", description: "Entra directory changes, including the ones you make in this exercise.", source: "https://learn.microsoft.com/en-us/azure/azure-monitor/reference/tables/auditlogs",
    columns: [
      { name: "TimeGenerated", type: "datetime" }, { name: "OperationName", type: "string" }, { name: "Category", type: "string" }, { name: "Result", type: "string" }, { name: "ResultReason", type: "string" },
      { name: "ActivityDisplayName", type: "string" }, { name: "InitiatedBy", type: "dynamic" }, { name: "TargetResources", type: "dynamic" }, { name: "LoggedByService", type: "string" }, { name: "CorrelationId", type: "string" },
    ],
  },
  DeviceLogonEvents: {
    environment: "defender", description: "Sign-ins to managed computers.", source: "https://learn.microsoft.com/en-us/defender-xdr/advanced-hunting-devicelogonevents-table",
    columns: [
      { name: "Timestamp", type: "datetime" }, { name: "DeviceName", type: "string" }, { name: "AccountName", type: "string" }, { name: "ActionType", type: "string" }, { name: "LogonType", type: "string" }, { name: "RemoteIP", type: "string" },
    ],
  },
};

const OPERATION: Record<string, string> = {
  "account.create": "Add user", "account.update": "Update user", "account.resetPassword": "Reset password (by admin)", "account.revokeSessions": "Update StsRefreshTokenValidFrom Timestamp",
  "account.setEnabled": "Update user", "group.create": "Add group", "group.addMember": "Add member to group", "group.removeMember": "Remove member from group",
  "pim.request": "Add member to role requested (PIM activation)", "pim.decide": "Add member to role request decided (PIM activation)", "pim.deactivate": "Remove member from role (PIM deactivate)",
  "pim.expireActivation": "Remove member from role (PIM activation expired)", "pim.assign": "Add eligible or active member to role in PIM", "pim.revokeAssignment": "Remove member from role in PIM",
  "ca.savePolicy": "Add or update conditional access policy", "ca.setState": "Update conditional access policy", "ca.saveLocation": "Add named location",
};

export function buildTables(state: LabState, env: Environment): Record<string, Table> {
  const accounts = new Map(state.accounts.map((a) => [a.id, a]));
  const devices = new Map(state.devices.map((d) => [d.id, d]));
  const signin = (e: EventRow, detail: "dynamic" | "string"): Value[] => {
    const a = accounts.get(e.accountId ?? "");
    const d = devices.get(e.deviceId ?? "");
    const dev: Value = { displayName: d?.name ?? "", operatingSystem: e.os ?? "", browser: e.browser ?? "", isManaged: d?.managed ?? false, isCompliant: d?.compliant ?? false };
    return [
      ms(e.time), a?.login ?? "", a?.displayName ?? "", a?.id ?? "", e.ip ?? "", e.country ?? "", e.app ?? "", "Browser", String(e.details.resultType ?? ""), String(e.details.resultDescription ?? ""),
      String(e.details.caStatus ?? "notApplied"), String(e.details.authRequirement ?? "singleFactorAuthentication"), e.details.interactive === true, detail === "dynamic" ? dev : JSON.stringify(dev), e.id,
    ];
  };
  const make = (name: string, rows: Value[][]): Table => ({ name, columns: TABLES[name]!.columns, rows });
  if (env === "defender") {
    return {
      DeviceLogonEvents: make("DeviceLogonEvents", state.events.filter((e) => e.source === "device").map((e) => [
        ms(e.time), (devices.get(e.deviceId ?? "")?.name ?? "").toLowerCase(), accounts.get(e.accountId ?? "")?.login.split("@")[0] ?? "", e.outcome === "success" ? "LogonSuccess" : "LogonFailed", String(e.details.logonType ?? "Interactive"), e.ip ?? "",
      ])),
    };
  }
  const entra = state.events.filter((e) => e.provider === "entra");
  const fixtureAudit = entra.filter((e) => e.source === "audit").map((e): Value[] => [
    ms(e.time), e.action, "Audit", e.outcome, "", e.action, { user: { userPrincipalName: accounts.get(e.actorId ?? "")?.login ?? "" } }, { userPrincipalName: accounts.get(e.accountId ?? "")?.login ?? "" }, "Core Directory", e.id,
  ]);
  const labAudit = state.audit.filter((e) => e.provider === "entra" && OPERATION[e.action]).map((e): Value[] => {
    const target = e.targetIds.map((t) => accounts.get(t)?.login).find(Boolean) ?? e.targetIds.map((t) => state.groups.find((g) => g.id === t)?.name).find(Boolean) ?? "";
    return [ms(e.time), OPERATION[e.action]!, "Audit", e.outcome === "succeeded" ? "success" : "failure", e.reasonCode ?? "", OPERATION[e.action]!, { user: { userPrincipalName: actorLogin(state, e) } }, { userPrincipalName: target }, e.action.startsWith("pim") ? "PIM" : "Core Directory", e.commandId];
  });
  const signins = entra.filter((e) => e.source === "signin");
  return {
    SigninLogs: make("SigninLogs", signins.filter((e) => e.details.interactive === true).map((e) => signin(e, "dynamic"))),
    AADNonInteractiveUserSignInLogs: make("AADNonInteractiveUserSignInLogs", signins.filter((e) => e.details.interactive !== true).map((e) => signin(e, "string"))),
    AuditLogs: make("AuditLogs", [...fixtureAudit, ...labAudit]),
  };
}

const actorLogin = (state: LabState, e: AuditEvent): string => actorAccount(state, e.actorId, "entra")?.login ?? personaById(e.actorId)?.name ?? e.actorId;
