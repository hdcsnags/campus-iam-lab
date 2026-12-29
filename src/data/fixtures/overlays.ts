/** Story events. Each overlay is a pure function that adds records for one exercise. */
import type { EventRow, LabState, OAuthGrant } from "../../domain/contracts";
import { badForwarding, missingMail } from "./exchange";
import { addMinutes } from "../../domain/time";

const ago = (s: LabState, minutes: number) => addMinutes(s.now, -minutes);
const withEvents = (s: LabState, events: EventRow[]): LabState => ({ ...s, events: [...s.events, ...events] });

type SignIn = { id: string; who: string; at: string; code?: string; ip: string; country: string; browser: string; os: string; device?: string; mfa?: boolean; app?: string };
const CODES: Record<string, string> = {
  "0": "", "50126": "Invalid username or password.", "50053": "The account is locked, or the sign-in came from an IP address with malicious activity.",
};
const signIn = (x: SignIn): EventRow => ({
  id: x.id, time: x.at, provider: "entra", source: "signin", accountId: `ea-${x.who}`, action: "Sign-in", outcome: (x.code ?? "0") === "0" ? "success" : "failure", ip: x.ip, country: x.country, browser: x.browser, os: x.os,
  app: x.app ?? "Microsoft 365 portal", deviceId: x.device, provenance: "scenario",
  details: { resultType: x.code ?? "0", resultDescription: CODES[x.code ?? "0"]!, interactive: true, authRequirement: x.mfa ? "multiFactorAuthentication" : "singleFactorAuthentication", caStatus: "notApplied" },
});
const google = (id: string, who: string, time: string, source: EventRow["source"], action: string, x: Partial<EventRow> = {}): EventRow => ({
  id, time, provider: "google", source, accountId: `ga-${who}`, action, outcome: action === "login_failure" ? "failure" : "success", ip: "192.0.2.24", country: "CA", browser: "Chrome", os: "Windows", provenance: "scenario", details: {}, ...x,
});
const grant = (id: string, who: string, appName: string, publisher: string, verified: boolean, scopes: string[], grantedAt: string): OAuthGrant => ({
  id, accountId: `ga-${who}`, provider: "google", appId: `app-${id}`, appName, publisher, verified, scopes, grantedAt,
});
const visibility = (id: string, who: string, time: string, docTitle: string, vis: string, ip = "192.0.2.24"): EventRow =>
  google(id, who, time, "drive", "change_document_visibility", { ip, details: { docTitle, visibility: vis } });

const add = (s: LabState, x: Partial<Pick<LabState, "grants" | "rules" | "batches">>): LabState => ({
  ...s, grants: [...s.grants, ...(x.grants ?? [])], rules: [...s.rules, ...(x.rules ?? [])], batches: [...s.batches, ...(x.batches ?? [])],
});

export const OVERLAYS = {
  lockout: (s: LabState) => withEvents(s, Array.from({ length: 9 }, (_, i) => signIn({
    id: `ev-noah-f${i + 1}`, who: "noah", at: ago(s, 190 - i * 2), code: i < 7 ? "50126" : "50053", ip: "192.0.2.12", country: "CA", browser: "Edge", os: "Windows",
  }))),

  averySignIn: (s: LabState) => withEvents(s, [
    signIn({ id: "ev-avery-home", who: "avery", at: ago(s, 2 * 1440), ip: "198.51.100.61", country: "CA", browser: "Edge", os: "Windows", device: "dv-avery", mfa: true }),
    ...[0, 1, 2, 3].map((i) => signIn({ id: `ev-avery-f${i + 1}`, who: "avery", at: ago(s, 320 - i), code: "50126", ip: "203.0.113.45", country: "NL", browser: "Firefox", os: "Linux" })),
    signIn({ id: "ev-avery-success", who: "avery", at: ago(s, 314), ip: "203.0.113.45", country: "NL", browser: "Firefox", os: "Linux" }),
    signIn({ id: "ev-avery-records", who: "avery", at: ago(s, 309), ip: "203.0.113.45", country: "NL", browser: "Firefox", os: "Linux", app: "Student Records" }),
    signIn({ id: "ev-avery-local", who: "avery", at: ago(s, 300), ip: "192.0.2.12", country: "CA", browser: "Edge", os: "Windows", device: "dv-avery" }),
  ]),

  rowanTravel: (s: LabState) => withEvents(s, [
    signIn({ id: "ev-rowan-home1", who: "rowan", at: ago(s, 8 * 1440), ip: "198.51.100.88", country: "CA", browser: "Edge", os: "Windows", device: "dv-rowan", mfa: true }),
    signIn({ id: "ev-rowan-home2", who: "rowan", at: ago(s, 4 * 1440), ip: "192.0.2.13", country: "CA", browser: "Edge", os: "Windows", device: "dv-rowan", mfa: true }),
    signIn({ id: "ev-rowan-pt1", who: "rowan", at: ago(s, 26 * 60), ip: "203.0.113.130", country: "PT", browser: "Edge", os: "Windows", device: "dv-rowan", mfa: true }),
    signIn({ id: "ev-rowan-pt2", who: "rowan", at: ago(s, 5 * 60), ip: "203.0.113.131", country: "PT", browser: "Edge", os: "Windows", device: "dv-rowan", mfa: true, app: "Student Records" }),
  ]),

  roster: (s: LabState) => add(s, {
    batches: [{
      id: "batch-roster", title: "Afternoon Drive activity", runs: 0, description: "Twenty minutes of Drive events from Cedar Grove. Replay it after your rule is on.",
      events: [
        google("ev-roster-view", "lena", addMinutes(s.now, 4), "drive", "view", { details: { docTitle: "Grade 9 class roster", visibility: "private" } }),
        visibility("ev-roster-internal", "avery", addMinutes(s.now, 6), "Blank class roster template", "shared_internally"),
        visibility("ev-roster-newsletter", "imani", addMinutes(s.now, 9), "Winter newsletter", "public_on_the_web"),
        visibility("ev-roster-public", "lena", addMinutes(s.now, 12), "Grade 9 class roster", "public_on_the_web"),
        google("ev-roster-edit", "lena", addMinutes(s.now, 15), "drive", "edit", { details: { docTitle: "Grade 9 class roster", visibility: "public_on_the_web" } }),
      ],
    }],
  }),

  consent: (s: LabState) => withEvents(add(s, {
    grants: [
      grant("gr-imani-planner", "imani", "Lesson Planner", "Fictional Learning Co.", true, ["userinfo.email", "classroom.courses.readonly"], ago(s, 60 * 1440)),
      grant("gr-imani-calendar", "imani", "Room Booker", "Example Valley IT", true, ["calendar.events"], ago(s, 40 * 1440)),
      grant("gr-imani-merge", "imani", "Docs Merge Helper", "Unknown publisher", false, ["drive", "contacts", "admin.directory.user.readonly"], ago(s, 205)),
    ],
  }), [
    google("ev-imani-login", "imani", ago(s, 215), "login", "login_success", { ip: "192.0.2.14" }),
    google("ev-imani-consent", "imani", ago(s, 205), "oauth", "authorize", { ip: "192.0.2.14", app: "Docs Merge Helper", details: { scopes: "drive contacts admin.directory.user.readonly", appId: "app-gr-imani-merge" } }),
    ...[0, 1, 2].map((i) => google(`ev-imani-activity${i + 1}`, "imani", ago(s, 190 - i * 8), "oauth", "activity", { ip: "203.0.113.90", app: "Docs Merge Helper", details: { scopes: "drive", appId: "app-gr-imani-merge", method: "drive.files.list" } })),
  ]),

  jordanCompromise: (s: LabState) => withEvents(add(s, {
    grants: [
      grant("gr-jordan-quiz", "jordan", "Quiz Builder", "Fictional Learning Co.", true, ["userinfo.email", "classroom.courses.readonly"], ago(s, 80 * 1440)),
      grant("gr-jordan-notes", "jordan", "FreeNotes Sync", "Unknown publisher", false, ["drive", "contacts"], ago(s, 150)),
      grant("gr-mills-quiz", "jordanmills", "Quiz Builder", "Fictional Learning Co.", true, ["userinfo.email", "classroom.courses.readonly"], ago(s, 75 * 1440)),
    ],
  }), [
    signIn({ id: "ev-jordan-f1", who: "jordan", at: ago(s, 172), code: "50126", ip: "203.0.113.77", country: "SG", browser: "Firefox", os: "Linux" }),
    signIn({ id: "ev-jordan-f2", who: "jordan", at: ago(s, 171), code: "50126", ip: "203.0.113.77", country: "SG", browser: "Firefox", os: "Linux" }),
    signIn({ id: "ev-jordan-success", who: "jordan", at: ago(s, 168), ip: "203.0.113.77", country: "SG", browser: "Firefox", os: "Linux" }),
    google("ev-jordan-glogin", "jordan", ago(s, 158), "login", "login_success", { ip: "203.0.113.77", country: "SG", browser: "Firefox", os: "Linux" }),
    google("ev-jordan-consent", "jordan", ago(s, 150), "oauth", "authorize", { ip: "203.0.113.77", country: "SG", app: "FreeNotes Sync", details: { scopes: "drive contacts", appId: "app-gr-jordan-notes" } }),
    google("ev-jordan-dl", "jordan", ago(s, 141), "drive", "download", { ip: "203.0.113.77", country: "SG", details: { docTitle: "Student council contacts", visibility: "shared_internally" } }),
    signIn({ id: "ev-mills-ok", who: "jordanmills", at: ago(s, 160), ip: "192.0.2.10", country: "CA", browser: "Edge", os: "Windows" }),
  ]),

  spray: (s: LabState) => {
    const targets = s.accounts.filter((a) => a.provider === "entra" && a.kind === "student" && /^ea-s\d/.test(a.id)).slice(0, 11).map((a) => a.id.slice(3));
    const who = [...targets, "theo"];
    return withEvents(s, [
      ...who.flatMap((w, i) => [0, 1].map((round) => signIn({
        id: `ev-spray-${round}-${i}`, who: w, at: ago(s, 400 - round * 20 - i), code: "50126", ip: "203.0.113.200", country: "NL", browser: "Firefox", os: "Linux",
      }))),
      signIn({ id: "ev-spray-success", who: "theo", at: ago(s, 362), ip: "203.0.113.200", country: "NL", browser: "Firefox", os: "Linux" }),
    ]);
  },

  installer: (s: LabState) => add(s, {
    rules: [{
      id: "rule-exe", name: "Program shared from Drive", enabled: true, source: "drive", combine: "all", threshold: 1, windowMinutes: 60, groupBy: "all", severity: "high", alertEnabled: true, notificationRecipients: ["p-casey"], dedupMinutes: 0, activeSinceSeq: 0, createdBy: "p-instructor",
      conditions: [{ field: "action", op: "eq", value: "change_document_visibility" }, { field: "docTitle", op: "contains", value: ".exe" }],
    }],
    batches: [
      { id: "batch-installer-1", title: "Monday software release", runs: 0, description: "IT publishes an approved installer to staff.",
        events: [visibility("ev-inst-approved1", "devon", addMinutes(s.now, 5), "LabPrinter-Setup.exe", "shared_internally", "192.0.2.15")] },
      { id: "batch-installer-2", title: "Tuesday Drive activity", runs: 0, description: "Another approved release, and one share that is not approved.",
        events: [
          visibility("ev-inst-approved2", "devon", addMinutes(s.now, 90), "SmartBoard-Update.exe", "shared_internally", "192.0.2.15"),
          visibility("ev-inst-bad", "kai", addMinutes(s.now, 97), "GameUnlocker.exe", "people_with_link", "192.0.2.14"),
        ] },
    ],
  }),
  missingMail,
  badForwarding,
} satisfies Record<string, (s: LabState) => LabState>;
export type OverlayId = keyof typeof OVERLAYS;
