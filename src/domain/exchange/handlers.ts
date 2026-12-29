/** Exchange Online commands: recipients and mail flow. Mailboxes hang off Entra accounts; shared mailboxes stand alone. */
import type { LabState, Mailbox, MailRule } from "../contracts";
import { DomainError } from "../errors";
import { getAccount, nextId, patch, type HandlerMap } from "../handler";
import { requirePermission } from "../permissions";

export const MAIL_DOMAINS = ["staff.example.org", "students.example.org"];
const ADDRESS = /^[a-z0-9]+(?:[._-][a-z0-9]+)*@([a-z0-9-]+(?:\.[a-z0-9-]+)*)$/;
export const isInternal = (address: string): boolean => MAIL_DOMAINS.includes(address.toLowerCase().split("@")[1] ?? "");

/** Only reserved example domains are accepted, so nobody types a real address into the lab. */
export function validAddress(address: string): string {
  const a = address.trim().toLowerCase();
  const domain = ADDRESS.exec(a)?.[1];
  if (!domain || !/(^|\.)example(\.(org|com|net))?$/.test(domain)) {
    throw new DomainError("INVALID_DOMAIN", "Enter a fictional address that ends in example.org, example.com, example.net or .example.", "Never type a real address into the lab.");
  }
  return a;
}

export const getMailbox = (state: LabState, id: string): Mailbox => {
  const m = state.mailboxes.find((x) => x.id === id);
  if (!m) throw new DomainError("NOT_FOUND", "That mailbox does not exist.");
  return m;
};
const addressTaken = (state: LabState, address: string) => state.mailboxes.some((m) => m.address === address || m.aliases.includes(address)) || state.groups.some((g) => g.email === address);

type Message = LabState["messages"][number];
/** Would this rule act on this message? Conditions in one rule are joined with AND, as in the product. */
export function mailRuleMatches(r: Pick<MailRule, "conditions" | "exceptSenders">, m: Pick<Message, "sender" | "recipient" | "subject" | "attachment">): boolean {
  if (r.exceptSenders.includes(m.sender)) return false;
  return r.conditions.every((c) => {
    if (c.type === "senderLocation") return isInternal(m.sender) === (c.value === "InOrganization");
    if (c.type === "recipientLocation") return isInternal(m.recipient) === (c.value === "InOrganization");
    if (c.type === "subjectContains") return c.value.split(",").some((w) => w.trim() !== "" && m.subject.toLowerCase().includes(w.trim().toLowerCase()));
    return c.value.split(",").some((x) => x.trim() !== "" && (m.attachment ?? "").toLowerCase().endsWith(`.${x.trim().replace(/^\./, "").toLowerCase()}`));
  });
}

export const exchangeHandlers: Pick<HandlerMap,
  "mailbox.createShared" | "mailbox.setDelegates" | "mailbox.setForwarding" | "mailbox.setHidden" | "mailbox.setAutoReply" | "mailflow.saveRule" | "mailflow.setRuleEnabled" | "mailflow.trace"
> = {
  "mailbox.createShared": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:recipients");
    const address = validAddress(a.address);
    if (!isInternal(address)) throw new DomainError("INVALID_DOMAIN", "A shared mailbox needs an address in this organization.", `Use one of: ${MAIL_DOMAINS.join(", ")}.`);
    if (addressTaken(state, address)) throw new DomainError("DUPLICATE_NAME", `${address} is already in use.`, "Search Mailboxes and Groups for the address.");
    const [s, id] = nextId(state, "mb-new");
    const mailbox: Mailbox = { id, kind: "shared", displayName: a.displayName, address, aliases: [], hidden: false, fullAccess: [], sendAs: [], sendOnBehalf: [], autoReply: "" };
    return { state: { ...s, mailboxes: [...s.mailboxes, mailbox] }, data: id, targetIds: [id], message: `Shared mailbox ${a.displayName} was created.`, changed: [`address: ${address}`] };
  },

  "mailbox.setDelegates": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:recipients");
    const m = getMailbox(state, a.mailboxId);
    const ids = [...new Set(a.accountIds)];
    const people = ids.map((i) => getAccount(state, i, "entra"));
    const before = m[a.right];
    const added = people.filter((p) => !before.includes(p.id));
    const removed = before.filter((x) => !ids.includes(x));
    if (!added.length && !removed.length) throw new DomainError("NO_CHANGE", "Nothing was changed.");
    if (m.accountId && ids.includes(m.accountId)) throw new DomainError("SELF_TARGET", "The owner already has full use of this mailbox.");
    return {
      state: { ...state, mailboxes: patch(state.mailboxes, m.id, { [a.right]: ids }) }, message: `Mailbox permissions updated for ${m.displayName}.`,
      changed: [...added.map((p) => `${a.right}: added ${p.login}`), ...removed.map((x) => `${a.right}: removed ${state.accounts.find((y) => y.id === x)?.login ?? x}`)],
    };
  },

  "mailbox.setForwarding": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:recipients");
    const m = getMailbox(state, a.mailboxId);
    if (!a.forwarding) {
      if (!m.forwarding) throw new DomainError("NO_CHANGE", "Forwarding is already off.");
      return { state: { ...state, mailboxes: patch(state.mailboxes, m.id, { forwarding: undefined }) }, message: `Forwarding is off for ${m.displayName}.`, changed: [`forwarding: ${m.forwarding.to} → off`] };
    }
    const to = validAddress(a.forwarding.to);
    if (to === m.address) throw new DomainError("INVALID_COMMAND", "A mailbox cannot forward to itself.");
    if (isInternal(to) && !addressTaken(state, to)) throw new DomainError("NOT_FOUND", `${to} is not a recipient in this organization.`);
    return { state: { ...state, mailboxes: patch(state.mailboxes, m.id, { forwarding: { to, keepCopy: a.forwarding.keepCopy } }) }, message: `Mail for ${m.displayName} now forwards to ${to}.`, changed: [`forwarding: ${m.forwarding?.to ?? "off"} → ${to}`] };
  },

  "mailbox.setHidden": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:recipients");
    const m = getMailbox(state, a.mailboxId);
    if (m.hidden === a.hidden) throw new DomainError("NO_CHANGE", "Nothing was changed.");
    return { state: { ...state, mailboxes: patch(state.mailboxes, m.id, { hidden: a.hidden }) }, message: `${m.displayName} is ${a.hidden ? "hidden from" : "shown in"} the global address list.`, changed: [`hidden: ${m.hidden} → ${a.hidden}`] };
  },

  "mailbox.setAutoReply": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:recipients");
    const m = getMailbox(state, a.mailboxId);
    if (m.autoReply === a.text) throw new DomainError("NO_CHANGE", "Nothing was changed.");
    return { state: { ...state, mailboxes: patch(state.mailboxes, m.id, { autoReply: a.text }) }, message: `Automatic replies are ${a.text ? "on" : "off"} for ${m.displayName}.`, changed: [`automatic replies: ${a.text ? "on" : "off"}`] };
  },

  "mailflow.saveRule": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:mailflow");
    const rule = { ...a.rule, exceptSenders: a.rule.exceptSenders.map(validAddress) };
    if (rule.conditions.some((c) => (c.type === "senderLocation" || c.type === "recipientLocation") && !["InOrganization", "NotInOrganization"].includes(c.value))) throw new DomainError("INVALID_COMMAND", "Choose inside or outside the organization.");
    if (state.mailRules.some((r) => r.id !== a.ruleId && r.name.toLowerCase() === rule.name.toLowerCase())) throw new DomainError("DUPLICATE_NAME", "A rule with that name already exists.");
    if (a.ruleId) {
      if (!state.mailRules.some((r) => r.id === a.ruleId)) throw new DomainError("NOT_FOUND", "That rule does not exist.");
      return { state: { ...state, mailRules: patch(state.mailRules, a.ruleId, rule) }, data: a.ruleId, message: `${rule.name} was updated.`, changed: [`mode: ${rule.mode}`] };
    }
    const [s, id] = nextId(state, "mr-new");
    // The product creates a rule turned off. An administrator turns it on afterwards.
    return { state: { ...s, mailRules: [...s.mailRules, { ...rule, id, enabled: false, createdBy: actorId }] }, data: id, targetIds: [id], message: `${rule.name} was created. It is disabled until you turn it on.`, changed: [`mode: ${rule.mode}`] };
  },

  "mailflow.setRuleEnabled": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:mailflow");
    const r = state.mailRules.find((x) => x.id === a.ruleId);
    if (!r) throw new DomainError("NOT_FOUND", "That rule does not exist.");
    if (r.enabled === a.enabled) throw new DomainError("NO_CHANGE", `The rule is already ${a.enabled ? "enabled" : "disabled"}.`);
    return { state: { ...state, mailRules: patch(state.mailRules, r.id, { enabled: a.enabled }) }, message: `${r.name} is ${a.enabled ? "enabled" : "disabled"}.`, changed: [`enabled: ${r.enabled} → ${a.enabled}`] };
  },

  "mailflow.trace": (state, a, { actorId }) => {
    requirePermission(state, actorId, "entra", "exchange:mailflow");
    const since = Date.parse(state.now) - a.days * 86_400_000;
    const has = (value: string, want: string) => !want || want.toLowerCase().split(/[\s;,]+/).filter(Boolean).some((w) => value.includes(w));
    const ids = state.messages.filter((m) => Date.parse(m.time) >= since && has(m.sender, a.sender) && has(m.recipient, a.recipient) && (!a.status || m.status === a.status)).map((m) => m.id);
    return { state, data: ids, message: `${ids.length} ${ids.length === 1 ? "message" : "messages"} found.`, changed: [`results: ${ids.length}`] };
  },
};
