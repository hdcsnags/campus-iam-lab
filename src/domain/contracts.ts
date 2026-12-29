/**
 * Canonical domain contracts. Every type is inferred from a Zod schema so the
 * compile-time shape and the runtime validation of fixtures and imports cannot drift.
 * Deviations from the engineering spec are listed in docs/model-decisions.md.
 */
import { z } from "zod";

// Zod otherwise probes for eval-based compilation, which the content security policy forbids.
z.config({ jitless: true });

export const SCHEMA_VERSION = 3;
export const FIXTURE_VERSION = 1;

const id = z.string().min(1).max(200);
const instant = z.iso.datetime();
const text = (max: number) => z.string().max(max);

export const zProvider = z.enum(["entra", "google"]);
export const zKind = z.enum(["student", "staff"]);
export const zSeverity = z.enum(["low", "medium", "high"]);

export const zSchool = z.object({ id, name: text(120) });
/** Correlates accounts for training. It never synchronises them. */
export const zPerson = z.object({ id, displayName: text(120) });

export const zAccount = z.object({
  id,
  personId: id,
  provider: zProvider,
  login: z.string().min(3).max(200),
  displayName: z.string().min(1).max(120),
  kind: zKind,
  schoolId: id,
  department: text(80),
  jobTitle: text(80),
  enabled: z.boolean(),
  ouId: id.optional(),
  createdAt: instant,
  passwordVersion: z.number().int().min(1),
  passwordResetAt: instant.optional(),
  mustChangePassword: z.boolean(),
  licenses: z.array(text(80)),
  authMethods: z.array(z.enum(["password", "totp", "securityKey", "passkey", "push"])),
  sessionRevocationAt: instant.optional(),
  cookieResetAt: instant.optional(),
});

export const zDynamicFilter = z.object({
  field: z.enum(["department", "schoolId", "kind"]),
  operator: z.literal("eq"),
  value: z.string().min(1).max(80),
});

export const zGroup = z.object({
  id,
  provider: zProvider,
  name: z.string().min(1).max(120),
  description: text(300),
  kind: z.enum(["security", "m365", "distribution", "google"]),
  membershipType: z.enum(["assigned", "dynamic"]),
  memberAccountIds: z.array(id),
  ownerAccountIds: z.array(id),
  roleAssignable: z.boolean(),
  dynamicFilter: zDynamicFilter.optional(),
  /** Distribution lists only. */
  email: text(200).optional(),
});

export const zOrgUnit = z.object({ id, name: z.string().min(1).max(80), parentId: id.optional() });

export const zRole = z.object({
  id,
  provider: zProvider,
  name: text(120),
  description: text(400),
  permissions: z.array(z.string()),
  targetScope: z.enum(["tenant", "limited"]),
  /** Holding this role makes an account a protected remediation target. */
  privileged: z.boolean(),
  /** Role ids this role may still remediate. "*" means any target. */
  canManageHoldersOf: z.array(z.string()),
});

export const zAssignment = z.object({
  id,
  provider: zProvider,
  principalType: z.enum(["account", "group"]),
  principalId: id,
  roleId: id,
  /** Google: organizational unit id. Absent means tenant wide. */
  scopeId: id.optional(),
  kind: z.enum(["eligible", "active"]),
  startsAt: instant,
  endsAt: instant.optional(),
  activationOf: id.optional(),
  status: z.enum(["enabled", "revoked", "expired"]),
});

export const zPimMembership = z.object({
  id,
  accountId: id,
  groupId: id,
  kind: z.enum(["eligible", "active"]),
  startsAt: instant,
  endsAt: instant.optional(),
  activationOf: id.optional(),
  status: z.enum(["enabled", "revoked", "expired"]),
});

export const zPimPolicy = z.object({
  /** Role id or group id. */
  targetId: id,
  maxMinutes: z.number().int().min(60).max(1440),
  requireJustification: z.boolean(),
  requireMfa: z.boolean(),
  requireApproval: z.boolean(),
});

export const zActivationRequest = z.object({
  id,
  targetType: z.enum(["role", "group"]),
  /** Assignment id (role) or PIM membership id (group). */
  eligibleAssignmentId: id,
  requesterId: id,
  justification: text(500),
  requestedMinutes: z.number().int().min(1),
  mfaSatisfied: z.boolean(),
  state: z.enum(["pending", "denied", "activated", "cancelled", "expired"]),
  approverId: id.optional(),
  requestedAt: instant,
  decidedAt: instant.optional(),
  activationId: id.optional(),
});

export const zSession = z.object({
  id,
  accountId: id,
  provider: zProvider,
  kind: z.enum(["entraRefresh", "entraAccess", "googleCookie", "appIndependent"]),
  label: text(120),
  /** How the user signed in. An Entra admin-center password reset ends password sessions only. */
  auth: z.enum(["password", "passwordless"]),
  issuedAt: instant,
  expiresAt: instant,
  revokedAt: instant.optional(),
  deviceId: id.optional(),
});

export const zGrant = z.object({
  id,
  accountId: id,
  provider: zProvider,
  appId: id,
  appName: text(120),
  publisher: text(120),
  verified: z.boolean(),
  scopes: z.array(text(200)),
  grantedAt: instant,
  revokedAt: instant.optional(),
});

export const zDevice = z.object({
  id,
  name: text(80),
  ownerAccountId: id.optional(),
  os: text(40),
  managed: z.boolean(),
  compliant: z.boolean(),
});

const detailValue = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);

export const zEventRow = z.object({
  id,
  time: instant,
  provider: zProvider,
  source: z.enum(["signin", "audit", "drive", "oauth", "login", "device"]),
  accountId: id.optional(),
  actorId: id.optional(),
  action: text(120),
  outcome: text(40),
  ip: text(60).optional(),
  country: text(60).optional(),
  browser: text(60).optional(),
  os: text(60).optional(),
  app: text(120).optional(),
  deviceId: id.optional(),
  /** Where the row came from: baseline noise, a scenario overlay, a replay or a learner command. */
  provenance: z.enum(["baseline", "scenario", "replay", "simulated"]),
  details: z.record(z.string(), detailValue),
});

export const zAuditEvent = z.object({
  id,
  time: instant,
  /** Persona person id, or "system". */
  actorId: id,
  provider: z.enum(["entra", "google", "exchange", "switch", "lab"]),
  commandId: id,
  action: text(80),
  targetIds: z.array(id),
  outcome: z.enum(["succeeded", "denied", "invalid"]),
  reasonCode: text(80).optional(),
  reason: text(500).optional(),
  changedFields: z.array(text(200)).optional(),
  scenarioId: id.optional(),
});

export const zRuleSource = z.enum(["login", "drive", "oauth", "audit"]);
export const zRuleCondition = z.object({
  field: z.string().min(1).max(60),
  op: z.enum(["eq", "contains", "in"]),
  value: z.union([z.string().min(1).max(200), z.array(z.string().min(1).max(200)).min(1).max(20)]),
});

export const zDetectionRule = z.object({
  id,
  name: z.string().trim().min(3).max(120),
  enabled: z.boolean(),
  source: zRuleSource,
  conditions: z.array(zRuleCondition).min(1).max(8),
  combine: z.enum(["all", "any"]),
  threshold: z.number().int().min(1).max(1000),
  windowMinutes: z.number().int().min(1).max(1440),
  /** "all" counts across every user, as the product documents. The others are lab extensions. */
  groupBy: z.enum(["all", "accountId", "ip"]),
  severity: zSeverity,
  alertEnabled: z.boolean(),
  notificationRecipients: z.array(id),
  dedupMinutes: z.number().int().min(0).max(1440),
  /** Only events ingested at or after this sequence number are considered. */
  activeSinceSeq: z.number().int().min(0),
  createdBy: id,
});

export const zAlert = z.object({
  id,
  ruleId: id,
  ruleName: text(120),
  source: zRuleSource,
  time: instant,
  groupKey: text(200),
  severity: zSeverity,
  evidenceIds: z.array(id),
  status: z.enum(["new", "investigating", "resolved"]),
  assigneeId: id.optional(),
  disposition: z.enum(["truePositive", "benign", "falsePositive"]).optional(),
  notes: text(4000).optional(),
});

export const zNamedLocation = z.object({
  id,
  name: z.string().trim().min(3).max(80),
  type: z.enum(["country", "cidr"]),
  values: z.array(z.string().min(1).max(60)).min(1).max(20),
});

export const zCaPolicy = z.object({
  id,
  name: z.string().trim().min(3).max(120),
  state: z.enum(["off", "reportOnly", "on"]),
  includeAllUsers: z.boolean(),
  includeAccountIds: z.array(id),
  includeGroupIds: z.array(id),
  excludeAccountIds: z.array(id),
  excludeGroupIds: z.array(id),
  /** Empty means every app. */
  apps: z.array(text(120)),
  /** Empty means any location. */
  includeLocationIds: z.array(id),
  excludeLocationIds: z.array(id),
  device: z.enum(["any", "notCompliant"]),
  grant: z.enum(["block", "requireMfa"]),
});

export const zBatch = z.object({
  id,
  title: text(160),
  description: text(400),
  events: z.array(zEventRow).max(500),
  runs: z.number().int().min(0),
});

export const zMailbox = z.object({
  id,
  kind: z.enum(["user", "shared"]),
  /** Entra account that owns a user mailbox. */
  accountId: id.optional(),
  displayName: z.string().min(1).max(120),
  address: z.string().min(3).max(200),
  aliases: z.array(text(200)),
  hidden: z.boolean(),
  /** Read and manage (Full Access). */
  fullAccess: z.array(id),
  sendAs: z.array(id),
  sendOnBehalf: z.array(id),
  forwarding: z.object({ to: text(200), keepCopy: z.boolean() }).optional(),
  /** Empty when automatic replies are off. */
  autoReply: text(1000),
});

export const zMailRule = z.object({
  id,
  name: z.string().trim().min(3).max(64),
  enabled: z.boolean(),
  mode: z.enum(["enforce", "testWithTips", "test"]),
  conditions: z.array(z.object({ type: z.enum(["senderLocation", "recipientLocation", "subjectContains", "attachmentExtension"]), value: z.string().trim().min(1).max(300) })).min(1).max(4),
  action: z.object({ type: z.enum(["prependSubject", "appendDisclaimer", "reject", "quarantine"]), value: text(500) }),
  exceptSenders: z.array(text(200)).max(20),
  createdBy: id,
});

export const zMessage = z.object({
  id,
  time: instant,
  sender: text(200),
  recipient: text(200),
  subject: text(300),
  attachment: text(120).optional(),
  status: z.enum(["Delivered", "Failed", "Quarantined", "Pending", "Expanded", "FilteredAsSpam"]),
  ip: text(60),
  sizeKb: z.number().int().min(1),
  steps: z.array(z.object({ time: instant, event: text(60), detail: text(500) })).max(12),
});

export const zQueryRun = z.object({ time: instant, actorId: id, text: text(16384) });

export const zResidual = z.enum(["notAssessed", "none", "accessTokens", "appSessions"]);
export const zTicketDisposition = z.enum(["fulfilled", "truePositive", "benign", "falsePositive"]);

export const zTicketState = z.object({
  status: z.enum(["open", "inProgress", "closed"]),
  evidenceIds: z.array(id),
  notes: text(4000),
  disposition: zTicketDisposition.optional(),
  residual: zResidual,
  answers: z.record(z.string(), text(300)),
  closedAt: instant.optional(),
});

export const zMode = z.enum(["guided", "practice", "assessment"]);

/** Section name to configuration lines. See src/domain/switch/model.ts for the section names. */
export const zSwitchConfig = z.record(z.string().max(100), z.array(z.string().max(300)).max(400));
export const zSwitch = z.object({
  running: zSwitchConfig,
  startup: zSwitchConfig,
  /** CLI mode, and the command waiting for a Y/N answer. */
  session: z.object({ mode: text(300), confirm: text(300).optional() }),
  bench: z.array(z.object({ device: id, port: id, address: z.ipv4().optional() })).max(20),
  /** Ports the switch suspended by itself. */
  down: z.array(z.object({ port: id, cause: text(60), at: instant })).max(20),
  log: z.array(z.object({ time: instant, level: text(20), text: text(300) })).max(250),
  /** Things that happened and cannot be read back from the configuration. Used for grading. */
  facts: z.array(text(200)).max(400),
  firmware: z.object({ active: text(30), inactive: text(30), swapped: z.boolean() }),
  bootedAt: instant,
  locked: z.boolean(),
});

export const zState = z.object({
  meta: z.object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    fixtureVersion: z.number().int(),
    fixtureId: id,
    seed: z.number().int(),
  }),
  scenario: z
    .object({ id, attemptId: id, mode: zMode, allowedActorIds: z.array(id) })
    .optional(),
  now: instant,
  /** Monotonic counter used for deterministic ids. */
  seq: z.number().int().min(0),
  schools: z.array(zSchool),
  persons: z.array(zPerson),
  accounts: z.array(zAccount),
  groups: z.array(zGroup),
  orgUnits: z.array(zOrgUnit),
  roles: z.array(zRole),
  assignments: z.array(zAssignment),
  pimMemberships: z.array(zPimMembership),
  pimPolicies: z.array(zPimPolicy),
  requests: z.array(zActivationRequest),
  sessions: z.array(zSession),
  grants: z.array(zGrant),
  devices: z.array(zDevice),
  namedLocations: z.array(zNamedLocation),
  caPolicies: z.array(zCaPolicy),
  rules: z.array(zDetectionRule),
  alerts: z.array(zAlert),
  batches: z.array(zBatch),
  /** Order in which replayed events entered the rule engine. */
  ingestLog: z.array(id),
  queryRuns: z.array(zQueryRun),
  mailboxes: z.array(zMailbox),
  messages: z.array(zMessage),
  mailRules: z.array(zMailRule),
  switch: zSwitch,
  ticket: zTicketState,
  /** Google feature profile; false shows the feature as unavailable. */
  features: z.object({ investigationTool: z.boolean(), activityRules: z.boolean() }),
  commands: z.record(z.string(), z.object({ ok: z.boolean(), code: z.string().optional() })),
  events: z.array(zEventRow),
  audit: z.array(zAuditEvent),
});

export type Provider = z.infer<typeof zProvider>;
export type Severity = z.infer<typeof zSeverity>;
export type School = z.infer<typeof zSchool>;
export type Person = z.infer<typeof zPerson>;
export type Account = z.infer<typeof zAccount>;
export type DynamicFilter = z.infer<typeof zDynamicFilter>;
export type Group = z.infer<typeof zGroup>;
export type OrgUnit = z.infer<typeof zOrgUnit>;
export type Role = z.infer<typeof zRole>;
export type Assignment = z.infer<typeof zAssignment>;
export type PimMembership = z.infer<typeof zPimMembership>;
export type PimPolicy = z.infer<typeof zPimPolicy>;
export type ActivationRequest = z.infer<typeof zActivationRequest>;
export type Session = z.infer<typeof zSession>;
export type OAuthGrant = z.infer<typeof zGrant>;
export type Device = z.infer<typeof zDevice>;
export type EventRow = z.infer<typeof zEventRow>;
export type AuditEvent = z.infer<typeof zAuditEvent>;
export type RuleCondition = z.infer<typeof zRuleCondition>;
export type RuleSource = z.infer<typeof zRuleSource>;
export type DetectionRule = z.infer<typeof zDetectionRule>;
export type Alert = z.infer<typeof zAlert>;
export type NamedLocation = z.infer<typeof zNamedLocation>;
export type CaPolicy = z.infer<typeof zCaPolicy>;
export type Batch = z.infer<typeof zBatch>;
export type Mailbox = z.infer<typeof zMailbox>;
export type MailRule = z.infer<typeof zMailRule>;
export type MailMessage = z.infer<typeof zMessage>;
export type SwitchConfig = z.infer<typeof zSwitchConfig>;
export type SwitchState = z.infer<typeof zSwitch>;
export type TicketState = z.infer<typeof zTicketState>;
export type Mode = z.infer<typeof zMode>;
export type LabState = z.infer<typeof zState>;
