/** Account and group commands shared by both providers. Each command touches one provider only. */
import type { Account, EventRow, Group, LabState, Session } from "./contracts";
import { DomainError } from "./errors";
import { validAddress } from "./exchange/handlers";
import { getAccount, getGroup, nextId, patch, type HandlerMap } from "./handler";
import { canManageGroup, memberIds, requirePermission } from "./permissions";
import { ms } from "./time";

export const DOMAINS = { student: "students.example.org", staff: "staff.example.org" } as const;

export function validateLogin(login: string, kind: Account["kind"]): void {
  const m = /^([a-z0-9]+(?:[._-][a-z0-9]+)*)@([a-z.]+)$/.exec(login);
  if (!m || m[2] !== DOMAINS[kind]) {
    throw new DomainError("INVALID_DOMAIN", `A ${kind} login must look like first.last@${DOMAINS[kind]}.`, "Only the fictional example.org domains are accepted. Never type a real address.");
  }
}

const endSessions = (state: LabState, accountId: string, which: (s: Session) => boolean): Session[] =>
  state.sessions.map((s) => (s.accountId === accountId && !s.revokedAt && ms(s.expiresAt) > ms(state.now) && which(s) ? { ...s, revokedAt: state.now } : s));

function requireGroupAccess(state: LabState, actorId: string, group: Group): void {
  const d = canManageGroup(state, actorId, group);
  if (!d.allowed) throw new DomainError(d.code, d.message, d.next);
}

export const directoryHandlers: Pick<HandlerMap,
  "account.create" | "account.update" | "account.setEnabled" | "account.resetPassword" | "account.testSignIn" | "group.create" | "group.addMember" | "group.removeMember"
> = {
  "account.create": (state, a, { actorId }) => {
    validateLogin(a.login, a.kind);
    if (state.accounts.some((x) => x.provider === a.provider && x.login.toLowerCase() === a.login)) {
      throw new DomainError("DUPLICATE_LOGIN", `${a.login} already exists in this platform.`, "Search for the existing account before you create another one.");
    }
    if (!state.schools.some((s) => s.id === a.schoolId)) throw new DomainError("NOT_FOUND", "Choose a school from the list.");
    if (a.provider === "google" && !state.orgUnits.some((o) => o.id === a.ouId)) {
      throw new DomainError("OU_REQUIRED", "Choose an organizational unit for the Google account.");
    }
    const [withId, accountId] = nextId(state, a.provider === "entra" ? "ea-new" : "ga-new");
    let s = withId;
    // Correlate with a person who already has this login on the other platform.
    let personId = s.accounts.find((x) => x.provider !== a.provider && x.login === a.login)?.personId;
    if (!personId) {
      [s, personId] = nextId(s, "p-new");
      s = { ...s, persons: [...s.persons, { id: personId, displayName: a.displayName }] };
    }
    const account: Account = {
      id: accountId, personId, provider: a.provider, login: a.login, displayName: a.displayName, kind: a.kind, schoolId: a.schoolId,
      department: a.department, jobTitle: a.jobTitle, enabled: true, ouId: a.provider === "google" ? a.ouId : undefined, createdAt: state.now,
      passwordVersion: 1, mustChangePassword: true, licenses: [], authMethods: ["password"],
    };
    requirePermission({ ...s, accounts: [...s.accounts, account] }, actorId, a.provider, "users:create", account);
    return {
      state: { ...s, accounts: [...s.accounts, account] }, targetIds: [accountId], data: accountId, provider: a.provider,
      message: `${a.displayName} was created. No password is shown or stored.`, changed: ["account"],
    };
  },

  "account.update": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId);
    requirePermission(state, actorId, acct.provider, "users:update", acct);
    if (a.changes.schoolId && !state.schools.some((s) => s.id === a.changes.schoolId)) throw new DomainError("NOT_FOUND", "Choose a school from the list.");
    const keys = (Object.keys(a.changes) as (keyof typeof a.changes)[]).filter((k) => a.changes[k] !== undefined && a.changes[k] !== acct[k]);
    if (!keys.length) throw new DomainError("NO_CHANGE", "Nothing was changed.");
    const change: Partial<Account> = Object.fromEntries(keys.map((k) => [k, a.changes[k]]));
    return {
      state: { ...state, accounts: patch(state.accounts, acct.id, change) }, message: "Properties saved. Dynamic group membership was re-evaluated.",
      changed: keys.map((k) => `${k}: ${acct[k]} → ${a.changes[k]}`),
    };
  },

  "account.setEnabled": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId);
    requirePermission(state, actorId, acct.provider, "users:setEnabled", acct);
    if (acct.personId === actorId) throw new DomainError("SELF_TARGET", "You cannot change the sign-in state of your own account.");
    if (acct.enabled === a.enabled) throw new DomainError("NO_CHANGE", `Sign-in is already ${a.enabled ? "allowed" : "blocked"}.`);
    // Documented: suspending a Google user also resets sign-in cookies. Blocking an Entra user does not revoke tokens.
    const cookies = acct.provider === "google" && !a.enabled;
    return {
      state: {
        ...state, accounts: patch(state.accounts, acct.id, { enabled: a.enabled, ...(cookies ? { cookieResetAt: state.now } : {}) }),
        sessions: cookies ? endSessions(state, acct.id, (s) => s.kind === "googleCookie") : state.sessions,
      },
      changed: [`enabled: ${acct.enabled} → ${a.enabled}`, ...(cookies ? ["cookieSessions"] : [])],
      message: a.enabled ? "The account can sign in again."
        : cookies ? "The account is suspended and its sign-in cookies were reset. App sessions and app access were not changed."
          : "New sign-ins are blocked. Sessions already issued were not ended.",
    };
  },

  "account.resetPassword": (state, a, { actorId }) => {
    const acct = getAccount(state, a.accountId);
    requirePermission(state, actorId, acct.provider, "users:resetPassword", acct);
    // Entra admin center reset: ends password-based sessions only. Google reset: ends every browser session
    // and invalidates mail-scope app access. Neither one touches other app sessions or grants.
    const ends = (s: Session) => (acct.provider === "entra" ? s.kind === "entraRefresh" && s.auth === "password" : s.kind === "googleCookie");
    const sessions = endSessions(state, acct.id, ends);
    const ended = sessions.filter((s, i) => s !== state.sessions[i]).length;
    const mail = (g: LabState["grants"][number]) => acct.provider === "google" && g.accountId === acct.id && !g.revokedAt && g.scopes.some((x) => /mail/i.test(x));
    const mailApps = state.grants.filter(mail).length;
    return {
      state: {
        ...state,
        accounts: patch(state.accounts, acct.id, { passwordVersion: acct.passwordVersion + 1, passwordResetAt: state.now, mustChangePassword: a.mustChange }),
        sessions,
        grants: mailApps ? state.grants.map((g) => (mail(g) ? { ...g, revokedAt: state.now } : g)) : state.grants,
      },
      changed: ["passwordVersion", ...(a.mustChange ? ["mustChangePassword"] : []), ...(ended ? ["passwordSessions"] : []), ...(mailApps ? ["mailScopeAccess"] : [])],
      message: acct.provider === "entra"
        ? `Password reset recorded. ${ended} password-based session${ended === 1 ? "" : "s"} ended. Passwordless sessions, access tokens and app sessions remain.`
        : `Password reset recorded. ${ended} browser session${ended === 1 ? "" : "s"} ended${mailApps ? ` and ${mailApps} mail-scope app lost access` : ""}. Other app access remains until you revoke it.`,
    };
  },

  "account.testSignIn": (state, a) => {
    const acct = getAccount(state, a.accountId);
    const live = state.sessions.filter((s) => s.accountId === acct.id && !s.revokedAt && ms(s.expiresAt) > ms(state.now));
    const base = { time: state.now, provider: acct.provider, accountId: acct.id, ip: "192.0.2.24", country: "CA", browser: "Edge", os: "Windows", provenance: "simulated" as const };
    const row: Omit<EventRow, "id"> = acct.provider === "entra"
      ? entraTest(acct, live.some((s) => s.kind === "entraRefresh"), base)
      : googleTest(acct, live.some((s) => s.kind === "googleCookie"), base);
    const [s, eventId] = nextId(state, "ev-test");
    return { state: { ...s, events: [...s.events, { ...row, id: eventId }] }, message: String(row.details.summary), data: eventId, changed: ["signInTest"] };
  },

  "group.create": (state, a, { actorId }) => {
    requirePermission(state, actorId, a.provider, a.kind === "distribution" ? "exchange:recipients" : a.roleAssignable ? "groups:manageRoleAssignable" : "groups:create");
    if ((a.provider === "google") !== (a.kind === "google")) throw new DomainError("WRONG_PROVIDER", "That group type belongs to the other platform.");
    if (state.groups.some((g) => g.provider === a.provider && g.name.toLowerCase() === a.name.toLowerCase())) {
      throw new DomainError("DUPLICATE_NAME", "A group with that name already exists.");
    }
    if (a.roleAssignable && (a.provider !== "entra" || a.membershipType !== "assigned")) {
      throw new DomainError("ROLE_ASSIGNABLE_TYPE", "A role-assignable group must be an Entra security or Microsoft 365 group with assigned membership.", "Dynamic rules could grant a directory role to anyone whose attributes change.");
    }
    if ((a.kind === "distribution") !== (a.email !== undefined) || (a.kind === "distribution" && (a.membershipType !== "assigned" || a.roleAssignable))) throw new DomainError("INVALID_COMMAND", "A distribution list needs an email address and assigned members.");
    if (a.email) {
      const email = validAddress(a.email);
      if (state.groups.some((g) => g.email === email) || state.mailboxes.some((m) => m.address === email || m.aliases.includes(email))) throw new DomainError("DUPLICATE_NAME", `${email} is already in use.`);
    }
    if ((a.membershipType === "dynamic") !== (a.dynamicFilter !== undefined)) throw new DomainError("INVALID_COMMAND", "A dynamic group needs one rule, and an assigned group has none.");
    if (a.membershipType === "dynamic" && a.provider !== "entra") throw new DomainError("DYNAMIC_GROUP", "The lab models dynamic membership for Entra groups only.");
    const [s, groupId] = nextId(state, a.provider === "entra" ? "eg-new" : "gg-new");
    const { type: _type, ...fields } = a;
    const group: Group = { id: groupId, ...fields, memberAccountIds: [], ownerAccountIds: [...(a.kind === "distribution" ? state.accounts.filter((x) => x.personId === actorId && x.provider === "entra").map((x) => x.id) : [])] };
    return { state: { ...s, groups: [...s.groups, group] }, message: `${a.name} was created.`, targetIds: [groupId], data: groupId, changed: ["group"] };
  },

  "group.addMember": (state, a, { actorId }) => {
    const { group, acct, key } = membershipTarget(state, a, actorId);
    if (group[key].includes(acct.id)) throw new DomainError("ALREADY_MEMBER", `${acct.displayName} is already ${a.as === "owner" ? "an owner" : "a member"}.`);
    return {
      state: { ...state, groups: patch(state.groups, group.id, { [key]: [...group[key], acct.id] }) },
      message: `${acct.displayName} was added to ${group.name}.`, changed: [`${a.as}s: ${group[key].length} → ${group[key].length + 1}`, `added ${acct.login}`],
    };
  },

  "group.removeMember": (state, a, { actorId }) => {
    const { group, acct, key } = membershipTarget(state, a, actorId);
    if (!group[key].includes(acct.id)) {
      const viaPim = a.as === "member" && memberIds(state, group).includes(acct.id);
      throw new DomainError("NOT_MEMBER", viaPim ? "This membership comes from a PIM activation." : `${acct.displayName} is not in this list.`, viaPim ? "Deactivate it in Privileged Identity Management." : undefined);
    }
    return {
      state: { ...state, groups: patch(state.groups, group.id, { [key]: group[key].filter((x) => x !== acct.id) }) },
      message: `${acct.displayName} was removed from ${group.name}.`, changed: [`${a.as}s: ${group[key].length} → ${group[key].length - 1}`, `removed ${acct.login}`],
    };
  },
};

function membershipTarget(state: LabState, a: { groupId: string; accountId: string; as: "member" | "owner" }, actorId: string) {
  const group = getGroup(state, a.groupId);
  requireGroupAccess(state, actorId, group);
  if (group.membershipType === "dynamic" && a.as === "member") {
    throw new DomainError("DYNAMIC_GROUP", "Members of this group are set by its rule, so they cannot be edited by hand.", "Change the user attribute the rule reads.");
  }
  const acct = getAccount(state, a.accountId, group.provider);
  return { group, acct, key: a.as === "owner" ? ("ownerAccountIds" as const) : ("memberAccountIds" as const) };
}

type Base = Pick<EventRow, "time" | "provider" | "accountId" | "ip" | "country" | "browser" | "os" | "provenance">;

function entraTest(acct: Account, hasRefresh: boolean, base: Base): Omit<EventRow, "id"> {
  const row = (action: string, code: string, description: string, interactive: boolean, summary: string): Omit<EventRow, "id"> => ({
    ...base, source: "signin", action, app: "Microsoft 365 portal", outcome: code === "0" ? "success" : "failure",
    details: { resultType: code, resultDescription: description, interactive, authRequirement: "singleFactorAuthentication", caStatus: "notApplied", summary },
  });
  if (!acct.enabled) return row("Sign-in", "50057", "User account is disabled.", true, "Blocked: the account is disabled (50057).");
  if (!hasRefresh) return row("Token refresh", "50173", "The provided grant has expired due to it being revoked. A fresh auth token is needed.", false, "The old session was refused (50173). The user must sign in again.");
  return row("Token refresh", "0", "", false, "An existing session still refreshed without a new sign-in.");
}

function googleTest(acct: Account, hasCookie: boolean, base: Base): Omit<EventRow, "id"> {
  const row = (action: string, outcome: string, summary: string): Omit<EventRow, "id"> => ({ ...base, browser: "Chrome", source: "login", action, outcome, details: { summary } });
  if (!acct.enabled) return row("login_failure", "failure", "Blocked: the account is suspended.");
  if (!hasCookie) return row("login_challenge", "challenge", "The old cookie was refused. The user must sign in again.");
  return row("login_success", "success", "An existing sign-in cookie still works.");
}
