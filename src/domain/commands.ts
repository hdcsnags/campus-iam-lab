import { z } from "zod";
import {
  zCaPolicy, zDetectionRule, zDynamicFilter, zKind, zNamedLocation, zProvider, zResidual, zTicketDisposition, zAlert, zMailRule, zMessage,
} from "./contracts";

const id = z.string().min(1).max(200);
const reason = z.string().trim().min(5, "Give a reason of at least 5 characters.").max(500);
/** The products do not ask for a reason, so it is optional wherever they do not. */
const note = reason.optional();
const name = z.string().trim().min(2).max(120);
const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.strictObject({ type: z.literal(type), ...shape });

export const zAction = z.discriminatedUnion("type", [
  c("account.create", {
    provider: zProvider, displayName: name, login: z.string().trim().toLowerCase().max(120), kind: zKind,
    schoolId: id, department: z.string().trim().min(1, "Choose a department.").max(80), jobTitle: z.string().trim().max(80), ouId: id.optional(),
  }),
  c("account.update", {
    accountId: id,
    changes: z.strictObject({
      displayName: name.optional(), schoolId: id.optional(), department: z.string().trim().min(1).max(80).optional(), jobTitle: z.string().trim().max(80).optional(),
    }),
  }),
  c("account.setEnabled", { accountId: id, enabled: z.boolean(), reason: note }),
  c("account.resetPassword", { accountId: id, mustChange: z.boolean(), reason: note }),
  c("account.revokeSessions", { accountId: id, reason: note }),
  c("account.resetCookies", { accountId: id, reason: note }),
  c("account.moveOu", { accountId: id, ouId: id }),
  c("account.testSignIn", { accountId: id }),
  c("grant.revoke", { grantId: id, reason: note }),
  c("ou.create", { name, parentId: id }),
  c("group.create", {
    provider: zProvider, name, description: z.string().trim().max(300), kind: z.enum(["security", "m365", "google", "distribution"]),
    membershipType: z.enum(["assigned", "dynamic"]), roleAssignable: z.boolean(), dynamicFilter: zDynamicFilter.optional(), email: z.string().trim().toLowerCase().max(200).optional(),
  }),
  c("group.addMember", { groupId: id, accountId: id, as: z.enum(["member", "owner"]) }),
  c("group.removeMember", { groupId: id, accountId: id, as: z.enum(["member", "owner"]) }),
  c("pim.assign", {
    targetType: z.enum(["role", "group"]), targetId: id, accountId: id, kind: z.enum(["eligible", "active"]),
    durationDays: z.number().int().min(1).max(365).optional(), reason: note,
  }),
  c("pim.revokeAssignment", { targetType: z.enum(["role", "group"]), assignmentId: id, reason: note }),
  c("pim.request", {
    targetType: z.enum(["role", "group"]), eligibleId: id, justification: z.string().trim().max(500),
    minutes: z.number().int().min(30, "Request at least 30 minutes.").max(1440), mfaAcknowledged: z.boolean(),
  }),
  c("pim.decide", { requestId: id, approve: z.boolean(), reason }),
  c("pim.cancel", { requestId: id }),
  c("pim.deactivate", { targetType: z.enum(["role", "group"]), activationId: id }),
  c("ca.savePolicy", { policyId: id.optional(), policy: zCaPolicy.omit({ id: true }) }),
  c("ca.setState", { policyId: id, state: z.enum(["off", "reportOnly", "on"]) }),
  c("ca.saveLocation", { location: zNamedLocation.omit({ id: true }) }),
  c("ca.whatIf", { accountId: id, app: z.string().min(1).max(120), ip: z.string().max(60), country: z.string().max(60), deviceCompliant: z.boolean() }),
  c("rule.save", { ruleId: id.optional(), rule: zDetectionRule.omit({ id: true, activeSinceSeq: true, createdBy: true }) }),
  c("rule.setEnabled", { ruleId: id, enabled: z.boolean() }),
  c("rule.preview", { rule: zDetectionRule.omit({ id: true, activeSinceSeq: true, createdBy: true }) }),
  c("alert.update", {
    alertId: id, assignToMe: z.boolean().optional(), status: zAlert.shape.status.optional(),
    disposition: zAlert.shape.disposition, notes: z.string().trim().max(4000).optional(),
  }),
  c("mailbox.createShared", { displayName: name, address: z.string().max(200) }),
  c("mailbox.setDelegates", { mailboxId: id, right: z.enum(["fullAccess", "sendAs", "sendOnBehalf"]), accountIds: z.array(id).max(50) }),
  c("mailbox.setForwarding", { mailboxId: id, forwarding: z.strictObject({ to: z.string().max(200), keepCopy: z.boolean() }).nullable() }),
  c("mailbox.setHidden", { mailboxId: id, hidden: z.boolean() }),
  c("mailbox.setAutoReply", { mailboxId: id, text: z.string().trim().max(1000) }),
  c("mailflow.saveRule", { ruleId: id.optional(), rule: zMailRule.omit({ id: true, enabled: true, createdBy: true }) }),
  c("mailflow.setRuleEnabled", { ruleId: id, enabled: z.boolean() }),
  c("mailflow.trace", { sender: z.string().trim().max(300), recipient: z.string().trim().max(300), status: zMessage.shape.status.optional(), days: z.number().int().min(1).max(90) }),
  c("switch.cli", { text: z.string().max(6000) }),
  c("switch.web", { lines: z.array(z.string().min(1).max(250)).min(1).max(60), exec: z.boolean().optional() }),
  c("switch.plug", { device: id, port: z.string().max(10).nullable(), address: z.ipv4("Enter an address such as 10.10.10.50.").optional() }),
  c("switch.test", { device: id, target: z.ipv4("Enter an IPv4 address.") }),
  c("switch.file", { op: z.enum(["backup", "firmware"]) }),
  c("switch.power", {}),
  c("events.replay", { batchId: id, mode: z.enum(["same", "new"]) }),
  c("clock.advance", { minutes: z.number().int().min(1).max(7 * 1440) }),
  c("query.record", { text: z.string().min(1).max(16384) }),
  c("ticket.toggleEvidence", { evidenceId: id }),
  c("ticket.update", {
    notes: z.string().max(4000).optional(), residual: zResidual.optional(),
    disposition: zTicketDisposition.optional(), answers: z.record(z.string().max(40), z.string().max(300)).optional(),
  }),
  c("ticket.close", {}),
  c("ticket.reopen", {}),
]);
export type Action = z.infer<typeof zAction>;
export type ActionType = Action["type"];
export type ActionOf<T extends ActionType> = Extract<Action, { type: T }>;

export const zCommand = z.strictObject({ id: z.string().min(8).max(64), actorId: id, action: zAction });
export type Command = z.infer<typeof zCommand>;

/** Plain-language names for audit views. */
export const ACTION_LABELS: Record<ActionType, string> = {
  "account.create": "Create account", "account.update": "Update account", "account.setEnabled": "Change sign-in state",
  "account.resetPassword": "Reset password", "account.revokeSessions": "Revoke Entra sessions", "account.resetCookies": "Reset Google sign-in cookies",
  "account.moveOu": "Move organizational unit", "account.testSignIn": "Test sign-in", "grant.revoke": "Revoke app access",
  "ou.create": "Create organizational unit", "group.create": "Create group", "group.addMember": "Add to group", "group.removeMember": "Remove from group",
  "pim.assign": "Assign role or eligibility", "pim.revokeAssignment": "Remove assignment", "pim.request": "Request activation", "pim.decide": "Decide activation request",
  "pim.cancel": "Cancel activation request", "pim.deactivate": "Deactivate", "ca.savePolicy": "Save access policy", "ca.setState": "Change policy state",
  "ca.saveLocation": "Save named location", "ca.whatIf": "Run What If test", "rule.save": "Save activity rule", "rule.setEnabled": "Turn rule on or off",
  "rule.preview": "Test rule on sample", "alert.update": "Update alert",
  "mailbox.createShared": "Add shared mailbox", "mailbox.setDelegates": "Change mailbox delegation", "mailbox.setForwarding": "Change email forwarding", "mailbox.setHidden": "Change address list visibility",
  "mailbox.setAutoReply": "Change automatic replies", "mailflow.saveRule": "Save mail flow rule", "mailflow.setRuleEnabled": "Enable or disable mail flow rule", "mailflow.trace": "Run message trace", "switch.cli": "Switch: CLI input", "switch.web": "Switch: web page applied", "switch.plug": "Bench: move a cable", "switch.test": "Bench: ping test", "switch.file": "Switch: file operation", "switch.power": "Bench: power-cycle the switch", "events.replay": "Replay events", "clock.advance": "Advance clock", "query.record": "Run KQL query",
  "ticket.toggleEvidence": "Change ticket evidence", "ticket.update": "Update ticket", "ticket.close": "Close ticket", "ticket.reopen": "Reopen ticket",
};
const SYSTEM_LABELS: Record<string, string> = {
  "pim.expireActivation": "Activation expired", "pim.expireEligibility": "Eligibility expired", "pim.expireRequest": "Activation request expired",
  "pim.activated": "Activation started", "rule.alert": "Alert created", "rule.notify": "Notification recorded (no email sent)",
};
export const actionLabel = (a: string): string => (ACTION_LABELS as Record<string, string>)[a] ?? SYSTEM_LABELS[a] ?? a;
