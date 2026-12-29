/** Mailboxes, message history and rules. Used by the seed and by the version 1 to 2 upgrade, so both give the same Exchange data. */
import type { LabState, MailMessage } from "../../domain/contracts";
import { addMinutes } from "../../domain/time";

type Part = Pick<LabState, "mailboxes" | "messages" | "mailRules">;
const STAFF = "staff.example.org";
const at = (login: string) => `${login}@${STAFF}`;

type Seed = { id: string; ago: number; from: string; to: string; subject: string; status?: MailMessage["status"]; attachment?: string; end?: [string, string] };
function message(now: string, x: Seed): MailMessage {
  const time = addMinutes(now, -x.ago);
  const outside = !x.from.endsWith("example.org");
  const status = x.status ?? "Delivered";
  return {
    id: x.id, time, sender: x.from, recipient: x.to, subject: x.subject, ...(x.attachment ? { attachment: x.attachment } : {}), status,
    ip: outside ? "203.0.113.25" : "192.0.2.15", sizeKb: x.attachment ? 412 : 38,
    steps: [
      { time, event: "Receive", detail: `Message received from ${outside ? "an external mail server" : "a mailbox in this organization"}.` },
      { time: addMinutes(time, 1), event: x.end?.[0] ?? (status === "Delivered" ? "Deliver" : status), detail: x.end?.[1] ?? "The message was successfully delivered to the Inbox folder." },
    ],
  };
}

const BLOCK_RULE = "Block program attachments";
export function exchangeBase(accounts: LabState["accounts"], now: string): Part {
  const mine = accounts.filter((a) => a.provider === "entra" && a.licenses.length > 0);
  return {
    mailboxes: [
      ...mine.map((a) => ({
        id: `mb-${a.id.replace(/^ea-/, "")}`, kind: "user" as const, accountId: a.id, displayName: a.displayName, address: a.login, aliases: [], hidden: false, fullAccess: [], sendAs: [], sendOnBehalf: [], autoReply: "",
        // Ordinary, approved forwarding inside the district. It is there to be told apart from the bad kind.
        ...(a.id === "ea-rowan" ? { forwarding: { to: at("lena.ortiz"), keepCopy: true } } : {}),
      })),
      { id: "mb-shared-help", kind: "shared", displayName: "IT Service Desk", address: at("service.desk"), aliases: [], hidden: false, fullAccess: ["ea-harper", "ea-riley"], sendAs: ["ea-harper", "ea-riley"], sendOnBehalf: [], autoReply: "We have your request. A technician will reply within one school day." },
      { id: "mb-shared-payroll", kind: "shared", displayName: "Payroll", address: at("payroll"), aliases: [], hidden: true, fullAccess: ["ea-fiona"], sendAs: ["ea-fiona"], sendOnBehalf: [], autoReply: "" },
    ],
    mailRules: [{
      id: "mr-programs", name: BLOCK_RULE, enabled: true, mode: "enforce", conditions: [{ type: "attachmentExtension", value: "exe, js, bat" }],
      action: { type: "reject", value: "Program files cannot be sent by email." }, exceptSenders: [], createdBy: "system",
    }],
    messages: ([
      { id: "msg-staffnews", ago: 190, from: at("rowan.patel"), to: at("imani.cole"), subject: "Staff meeting moved to Tuesday" },
      { id: "msg-booking", ago: 320, from: "bookings@lakeview-tours.example", to: at("avery.lindqvist"), subject: "Museum trip confirmation" },
      { id: "msg-spam", ago: 410, from: "offers@prize-desk.example", to: at("devon.hart"), subject: "You have been selected", status: "FilteredAsSpam", end: ["Spam", "The message was marked as spam and delivered to the Junk Email folder."] },
      { id: "msg-phish", ago: 560, from: "it-support@account-check.example", to: at("lena.ortiz"), subject: "Your mailbox is almost full", status: "Quarantined", end: ["Quarantined", "The message was identified as phishing and sent to quarantine."] },
      { id: "msg-supply", ago: 1500, from: "orders@paperworks.example", to: at("lena.ortiz"), subject: "Order 4471 shipped" },
    ] satisfies Seed[]).map((m) => message(now, m)),
  };
}

/** Story data for the Exchange exercises. */
export const missingMail = (s: LabState): LabState => ({
  ...s, messages: [...s.messages, ...([
    { id: "msg-quote-1", ago: 95, from: "accounts@northwind-supply.example", to: at("fiona.grant"), subject: "Quote for the time clock software", attachment: "TimeClock-Setup.exe", status: "Failed",
      end: ["Fail", `550 5.7.1 The message was rejected by the mail flow rule '${BLOCK_RULE}'. Program files cannot be sent by email.`] },
    { id: "msg-quote-2", ago: 1310, from: "accounts@northwind-supply.example", to: at("fiona.grant"), subject: "Introduction and price list", attachment: "Price list.pdf" },
  ] satisfies Seed[]).map((m) => message(s.now, m))],
});
export const badForwarding = (s: LabState): LabState => ({
  ...s,
  mailboxes: s.mailboxes.map((m) => (m.id === "mb-fiona" ? { ...m, forwarding: { to: "fgrant.archive@quickpost.example", keepCopy: true } } : m)),
  messages: [...s.messages, ...([
    { id: "msg-payroll", ago: 150, from: at("payroll"), to: at("fiona.grant"), subject: "January direct deposit changes", attachment: "Deposits.xlsx" },
    { id: "msg-payroll-fwd", ago: 149, from: at("fiona.grant"), to: "fgrant.archive@quickpost.example", subject: "January direct deposit changes", attachment: "Deposits.xlsx", end: ["Send external", "The message was forwarded automatically to an external address."] },
    { id: "msg-rowan-fwd", ago: 140, from: at("rowan.patel"), to: at("lena.ortiz"), subject: "Parent council agenda" },
  ] satisfies Seed[]).map((m) => message(s.now, m))],
});
