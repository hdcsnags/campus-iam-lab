/** Deterministic tenant builder. Same fixture id and seed always give the same state. */
import {
  FIXTURE_VERSION, SCHEMA_VERSION, type Account, type Assignment, type EventRow, type Group, type LabState, type Session,
} from "../domain/contracts";
import { ROLES } from "../domain/permissions";
import { addMinutes, byTimeThenId, iso, ms } from "../domain/time";
import { CAST, loginFor, ORG_UNITS, SCHOOLS, type CastMember } from "./fixtures/cast";
import { exchangeBase } from "./fixtures/exchange";
import { buildSwitch, SWITCH_STARTS, type SwitchStart } from "./fixtures/switch";
import { OVERLAYS, type OverlayId } from "./fixtures/overlays";

export const ANCHOR = "2026-12-28T14:00:00.000Z";
export const DEFAULT_SEED = 20261228;

export type FixtureSpec = { students: number; staff: number; eventsPerDay: number; overlays: OverlayId[]; switch?: SwitchStart };
const DISTRICT = { students: 493, staff: 35, eventsPerDay: 185 };
const COMPACT = { students: 0, staff: 0, eventsPerDay: 0 };
const allOverlays = Object.keys(OVERLAYS) as OverlayId[];

/** Content authors add fixtures here and refer to them by id from a scenario. */
export const FIXTURES: Record<string, FixtureSpec> = {
  sandbox: { ...DISTRICT, overlays: allOverlays },
  compact: { ...COMPACT, overlays: allOverlays },
  district: { ...DISTRICT, overlays: [] },
  "district-lockout": { ...DISTRICT, overlays: ["lockout"] },
  "district-signin": { ...DISTRICT, overlays: ["averySignIn", "rowanTravel"] },
  "district-travel": { ...DISTRICT, overlays: ["rowanTravel"] },
  "district-roster": { ...DISTRICT, overlays: ["roster"] },
  "district-consent": { ...DISTRICT, overlays: ["consent"] },
  "district-compromise": { ...DISTRICT, overlays: ["jordanCompromise", "rowanTravel"] },
  "district-spray": { ...DISTRICT, overlays: ["spray", "lockout"] },
  "district-mail": { ...DISTRICT, overlays: ["missingMail"] },
  "district-forwarding": { ...DISTRICT, overlays: ["badForwarding"] },
  "district-installer": { ...DISTRICT, overlays: ["installer"] },
  ...Object.fromEntries((Object.keys(SWITCH_STARTS) as SwitchStart[]).map((k) => [`switch-${k}`, { ...COMPACT, overlays: [], switch: k }])),
};

const FIRST = "Amara Ben Chloe Dev Elena Felix Grace Hugo Isla Jamal Keira Liam Maya Nico Olive Pablo Quinn Rosa Samir Tessa Umar Vera Wes Xena Yusuf Zoe Anton Bea Cyrus Della".split(" ");
const LAST = "Abbott Barros Castell Dunmore Eastwood Farrow Galvin Holloway Ibarra Jessop Kerrigan Lomax Marlowe Nettles Osgood Pemberly Quill Radley Selwyn Thorne Underhill Vickers Wexford Yardley Zeller".split(" ");
const STAFF_DEPTS = ["Science", "Mathematics", "English", "Library", "School Office", "Finance"];

/** mulberry32 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<string, LabState>();
export function buildFixture(fixtureId: string, seed = DEFAULT_SEED, anchor = ANCHOR): LabState {
  const key = `${fixtureId}|${seed}|${anchor}`;
  let s = cache.get(key);
  if (!s) { s = build(fixtureId, seed, anchor); cache.set(key, s); }
  return s;
}

function build(fixtureId: string, seed: number, anchor: string): LabState {
  const spec = FIXTURES[fixtureId];
  if (!spec) throw new Error(`Unknown fixture ${fixtureId}`);
  const rand = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;

  const people: CastMember[] = [...CAST];
  const used = new Set(CAST.map((c) => c.name));
  const teaching = SCHOOLS.filter((s) => s.id !== "office");
  const add = (kind: "student" | "staff", n: number) => {
    for (let i = 0; i < n; i += 1) {
      let name = `${pick(FIRST)} ${pick(LAST)}`;
      while (used.has(name)) name = `${pick(FIRST)} ${pick(LAST)}`;
      used.add(name);
      const school = teaching[i % teaching.length]!.id;
      const dept = kind === "student" ? `Grade ${7 + Math.floor(rand() * 6)}` : STAFF_DEPTS[i % STAFF_DEPTS.length]!;
      people.push({
        key: `${kind === "student" ? "s" : "t"}${String(i + 1).padStart(3, "0")}`, name, kind, school, dept,
        title: kind === "staff" ? (dept === "Finance" ? "Finance Clerk" : dept === "School Office" ? "Office Assistant" : dept === "Library" ? "Librarian" : "Teacher") : undefined,
        ou: kind === "student" ? `ou-stu-${school}` : dept === "School Office" || dept === "Finance" ? "ou-schooloffice" : "ou-teachers",
      });
    }
  };
  add("student", spec.students);
  add("staff", spec.staff);

  const created = addMinutes(anchor, -200 * 1440);
  const accounts: Account[] = people.flatMap((p) => {
    const base = (provider: Account["provider"]) => ({
      provider, personId: `p-${p.key}`, login: loginFor(p.name, p.kind), displayName: p.name, kind: p.kind, schoolId: p.school, department: p.dept, jobTitle: p.title ?? "",
      enabled: true, createdAt: created, passwordVersion: 1, mustChangePassword: false,
      authMethods: ["password", ...(p.kind === "staff" ? ["push"] : []), ...(provider === "entra" && CAST.includes(p) ? ["passkey"] : [])] as Account["authMethods"],
    });
    return [
      { ...base("entra"), id: `ea-${p.key}`, licenses: [p.kind === "staff" ? "Microsoft 365 A3 (Faculty)" : "Microsoft 365 A1 (Student)"] },
      { ...base("google"), id: `ga-${p.key}`, ouId: p.ou, licenses: ["Education Plus"] },
    ];
  });
  for (const n of [1, 2]) {
    people.push({ key: `emergency${n}`, name: `Emergency Access ${n}`, kind: "staff", school: "office", dept: "IT Services", ou: "ou-it" });
    accounts.push({
      id: `ea-emergency${n}`, personId: `p-emergency${n}`, provider: "entra", login: `emergency.access${n}@staff.example.org`, displayName: `Emergency Access ${n}`, kind: "staff", schoolId: "office",
      department: "IT Services", jobTitle: "Break-glass account", enabled: true, createdAt: created, passwordVersion: 1, mustChangePassword: false, licenses: [], authMethods: ["securityKey"],
    });
  }

  const roster = (provider: "entra" | "google", test: (p: CastMember) => boolean) => people.filter((p) => test(p) && !p.key.startsWith("emergency")).map((p) => `${provider === "entra" ? "ea" : "ga"}-${p.key}`);
  const entraGroup = (id: string, name: string, description: string, extra: Partial<Group>): Group => ({
    id, provider: "entra", name, description, kind: "security", membershipType: "assigned", memberAccountIds: [], ownerAccountIds: ["ea-alex"], roleAssignable: false, ...extra,
  });
  const googleGroup = (id: string, name: string, description: string, memberAccountIds: string[], ownerAccountIds = ["ga-alex"]): Group => ({
    id, provider: "google", name, description, kind: "google", membershipType: "assigned", memberAccountIds, ownerAccountIds, roleAssignable: false,
  });
  const dyn = (field: "schoolId" | "kind" | "department", value: string): Partial<Group> => ({ membershipType: "dynamic", ownerAccountIds: [], dynamicFilter: { field, operator: "eq", value } });
  const groups: Group[] = [
    entraGroup("eg-all-staff", "All Staff", "Everyone employed by the district.", dyn("kind", "staff")),
    entraGroup("eg-all-students", "All Students", "Every enrolled student.", dyn("kind", "student")),
    ...teaching.map((s) => entraGroup(`eg-community-${s.id}`, `${s.name} Community`, "Students and staff whose school attribute matches.", dyn("schoolId", s.id))),
    ...teaching.map((s) => entraGroup(`eg-staff-${s.id}`, `${s.name} Staff`, "Staff who work at this school. Maintained by hand.", { memberAccountIds: roster("entra", (p) => p.kind === "staff" && p.school === s.id) })),
    entraGroup("eg-science", "Science Teachers", "Shared lab resources for science teachers.", { kind: "m365", memberAccountIds: roster("entra", (p) => p.kind === "staff" && p.dept === "Science") }),
    entraGroup("eg-finance", "Finance Staff", "Access to payroll and purchasing.", { memberAccountIds: roster("entra", (p) => p.kind === "staff" && p.dept === "Finance") }),
    entraGroup("eg-robotics", "Cedar Grove Robotics", "Robotics club at Cedar Grove. Maintained by hand.", { kind: "m365", memberAccountIds: ["ea-eli", ...roster("entra", (p) => p.kind === "student" && p.school === "cedar").slice(1, 9)] }),
    entraGroup("eg-yearbook", "Yearbook Editors", "Lakeside students who edit the yearbook.", { kind: "m365", memberAccountIds: roster("entra", (p) => p.kind === "student" && p.school === "lakeside" && !["mia", "jordan", "jordanmills"].includes(p.key)).slice(0, 6) }),
    entraGroup("eg-emergency", "Emergency Access Accounts", "Break-glass accounts. Exclude this group from access policies.", { roleAssignable: true, ownerAccountIds: [], memberAccountIds: ["ea-emergency1", "ea-emergency2"] }),
    entraGroup("eg-role-groupops", "Role: Group Operators", "Active members hold Groups Administrator.", { roleAssignable: true, ownerAccountIds: ["ea-dana"] }),
    entraGroup("eg-role-readers", "Role: Security Readers", "Active members hold Security Reader.", { roleAssignable: true, ownerAccountIds: ["ea-dana"] }),
    entraGroup("eg-dl-offices", "School Office Notices", "Announcements for every school office.", { kind: "distribution", email: "office.notices@staff.example.org", memberAccountIds: roster("entra", (p) => p.dept === "School Office"), ownerAccountIds: ["ea-morgan"] }),
    googleGroup("gg-lakeside-staff", "Lakeside Staff", "Announcements for Lakeside staff.", roster("google", (p) => p.kind === "staff" && p.school === "lakeside")),
    googleGroup("gg-science", "Science Teachers", "Shared drive and calendar for science teachers.", roster("google", (p) => p.kind === "staff" && p.dept === "Science")),
    googleGroup("gg-robotics", "Cedar Grove Robotics", "Robotics club at Cedar Grove.", ["ga-eli", ...roster("google", (p) => p.kind === "student" && p.school === "cedar").slice(1, 9)]),
    googleGroup("gg-yearbook", "Yearbook Editors", "Yearbook shared drive.", ["ga-mia"]),
    googleGroup("gg-it", "IT Notices", "Service notices for IT staff.", roster("google", (p) => p.dept === "IT Services")),
    googleGroup("gg-office", "School Offices", "Forms and procedures for school offices.", roster("google", (p) => p.dept === "School Office")),
  ];

  let n = 0;
  const assign = (principalId: string, roleId: string, x: Partial<Assignment> = {}): Assignment => {
    n += 1;
    return { id: `as-${n}`, provider: roleId.startsWith("g-") ? "google" : "entra", principalType: "account", principalId, roleId, kind: "active", startsAt: created, status: "enabled", ...x };
  };
  const until = addMinutes(anchor, 90 * 1440);
  const assignments = [
    assign("ea-riley", "r-security-reader"),
    assign("ea-riley", "r-helpdesk", { id: "el-riley-helpdesk", kind: "eligible", endsAt: until }),
    assign("ea-riley", "r-user-admin", { id: "el-riley-useradmin", kind: "eligible", endsAt: until }),
    assign("ea-harper", "r-helpdesk"), assign("ea-morgan", "r-groups-admin"), assign("ea-morgan", "r-exchange-admin", { id: "as-morgan-exchange" }), assign("ea-alex", "r-user-admin"), assign("ea-noor", "r-ca-admin"),
    assign("ea-dana", "r-pra"), assign("ea-dana", "r-global-admin", { kind: "eligible", endsAt: until }),
    assign("ea-instructor", "r-lab-instructor"), assign("ea-emergency1", "r-global-admin"), assign("ea-emergency2", "r-global-admin"),
    assign("eg-role-groupops", "r-groups-admin", { principalType: "group" }), assign("eg-role-readers", "r-security-reader", { principalType: "group" }),
    assign("ga-riley", "g-responder"), assign("ga-harper", "g-helpdesk"), assign("ga-morgan", "g-groups-admin"), assign("ga-alex", "g-user-admin"), assign("ga-alex", "g-groups-admin"),
    assign("ga-dana", "g-ou-admin"), assign("ga-taylor", "g-user-admin", { scopeId: "ou-students" }), assign("ga-casey", "g-investigator"),
  ];

  const sessions: Session[] = [];
  const session = (accountId: string, kind: Session["kind"], label: string, ageH: number, lifeMin: number, auth: Session["auth"] = "password") =>
    sessions.push({ id: `ss-${sessions.length + 1}`, accountId, provider: accountId.startsWith("ea") ? "entra" : "google", kind, label, auth, issuedAt: addMinutes(anchor, -ageH * 60), expiresAt: addMinutes(anchor, lifeMin) });
  for (const p of people) {
    if (p.key.startsWith("emergency")) continue;
    const cast = CAST.includes(p);
    session(`ea-${p.key}`, "entraRefresh", "Edge on Windows", 40, 80 * 1440);
    session(`ga-${p.key}`, "googleCookie", "Chrome on ChromeOS", 30, 13 * 1440);
    if (!cast) continue;
    session(`ea-${p.key}`, "entraRefresh", "Safari on a phone, signed in with a passkey", 90, 70 * 1440, "passwordless");
    session(`ea-${p.key}`, "entraAccess", "Outlook access token", 0.25, 45);
    session(`ea-${p.key}`, "appIndependent", "Library Catalogue app session", 2, 6 * 60);
    session(`ga-${p.key}`, "googleCookie", "Chrome on Windows", 10, 12 * 1440);
    session(`ga-${p.key}`, "appIndependent", "Drive for desktop", 48, 20 * 1440);
  }

  const devices: LabState["devices"] = people.filter((p) => p.kind === "staff" && !p.key.startsWith("emergency")).map((p, i) => ({
    id: `dv-${p.key}`, name: `EVL-LT-${String(i + 101)}`, ownerAccountId: `ea-${p.key}`, os: "Windows", managed: true, compliant: true,
  }));
  if (spec.students) for (let i = 1; i <= 100; i += 1) devices.push({ id: `dv-lab${i}`, name: `EVL-LAB-${String(i).padStart(3, "0")}`, os: i % 4 ? "Windows" : "ChromeOS", managed: true, compliant: i % 23 !== 0 });

  let state: LabState = {
    meta: { schemaVersion: SCHEMA_VERSION, fixtureVersion: FIXTURE_VERSION, fixtureId, seed },
    now: anchor, seq: 0, schools: SCHOOLS, persons: people.map((p) => ({ id: `p-${p.key}`, displayName: p.name })), accounts, groups, orgUnits: ORG_UNITS,
    roles: ROLES, assignments,
    pimMemberships: [{ id: "el-riley-groupops", accountId: "ea-riley", groupId: "eg-role-groupops", kind: "eligible", startsAt: created, endsAt: until, status: "enabled" }],
    pimPolicies: [
      { targetId: "r-helpdesk", maxMinutes: 240, requireJustification: true, requireMfa: true, requireApproval: false },
      { targetId: "r-user-admin", maxMinutes: 120, requireJustification: true, requireMfa: true, requireApproval: true },
      { targetId: "r-global-admin", maxMinutes: 60, requireJustification: true, requireMfa: true, requireApproval: true },
      { targetId: "eg-role-groupops", maxMinutes: 120, requireJustification: true, requireMfa: true, requireApproval: true },
    ],
    requests: [], sessions, grants: [], devices,
    namedLocations: [
      { id: "loc-schools", name: "School networks", type: "cidr", values: ["192.0.2.0/24", "2001:db8:10::/48"] },
      { id: "loc-canada", name: "Canada", type: "country", values: ["CA"] },
    ],
    caPolicies: [], rules: [], alerts: [], batches: [], ingestLog: [], queryRuns: [], ...exchangeBase(accounts, anchor), switch: buildSwitch(spec.switch ?? "fresh", anchor),
    ticket: { status: "open", evidenceIds: [], notes: "", residual: "notAssessed", answers: {} },
    features: { investigationTool: true, activityRules: true }, commands: {}, events: [], audit: [],
  };
  state.events = [...castHistory(anchor), ...noise(people.slice(CAST.length, CAST.length + spec.students + spec.staff), spec.eventsPerDay, rand, anchor)];
  for (const id of spec.overlays) state = OVERLAYS[id](state);
  return { ...state, events: [...state.events].sort(byTimeThenId) };
}

export const schoolIp = (schoolId: string): string => `192.0.2.${10 + SCHOOLS.findIndex((s) => s.id === schoolId)}`;

/** Quiet, ordinary history for named people: token refreshes, Google sign-ins and their own laptops. */
function castHistory(anchor: string): EventRow[] {
  const out: EventRow[] = [];
  CAST.forEach((p, i) => {
    for (const day of [12, 9, 6, 3, 1]) {
      const time = addMinutes(anchor, -day * 1440 + i * 7 - 30);
      const base = { time, ip: schoolIp(p.school), country: "CA", provenance: "baseline" as const, outcome: "success" };
      out.push({
        ...base, id: `ev-${p.key}-ni${day}`, provider: "entra", source: "signin", accountId: `ea-${p.key}`, action: "Token refresh", browser: "Edge", os: "Windows", app: "Microsoft 365 portal",
        ...(p.kind === "staff" ? { deviceId: `dv-${p.key}` } : {}), details: { resultType: "0", resultDescription: "", interactive: false, authRequirement: "singleFactorAuthentication", caStatus: "notApplied" },
      });
      out.push({ ...base, id: `ev-${p.key}-gl${day}`, provider: "google", source: "login", accountId: `ga-${p.key}`, action: "login_success", browser: "Chrome", os: "ChromeOS", details: {} });
      if (p.kind === "staff") out.push({ ...base, id: `ev-${p.key}-dv${day}`, provider: "entra", source: "device", accountId: `ea-${p.key}`, action: "LogonSuccess", os: "Windows", deviceId: `dv-${p.key}`, details: { logonType: "Interactive" } });
    }
  });
  return out;
}

const DOCS = ["Unit 3 outline", "Lab safety checklist", "Field trip form", "Essay draft", "Band schedule", "Reading log", "Math review", "Staff meeting notes"];
function noise(people: CastMember[], perDay: number, rand: () => number, anchor: string): EventRow[] {
  if (!people.length) return [];
  const out: EventRow[] = [];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const start = ms(anchor) - 14 * 86_400_000;
  for (let i = 0; i < perDay * 14; i += 1) {
    const p = pick(people);
    const time = iso(Math.min(start + Math.floor(rand() * 14) * 86_400_000 + (rand() < 0.85 ? 0 : 8 * 3_600_000) + Math.floor(rand() * 8 * 3600) * 1000, ms(anchor) - 60_000));
    const atSchool = rand() < 0.75;
    const base = { id: `ev-n${String(i).padStart(5, "0")}`, time, ip: atSchool ? schoolIp(p.school) : `198.51.100.${1 + Math.floor(rand() * 200)}`, country: "CA", os: pick(["Windows", "ChromeOS", "iOS"]), provenance: "baseline" as const };
    const r = rand();
    const failed = rand() < 0.08;
    if (r < 0.55) {
      const interactive = r < 0.35;
      const fail = interactive && failed;
      out.push({
        ...base, provider: "entra", source: "signin", accountId: `ea-${p.key}`, action: interactive ? "Sign-in" : "Token refresh", outcome: fail ? "failure" : "success", browser: pick(["Edge", "Chrome", "Safari"]),
        app: pick(["Microsoft 365 portal", "Student Records", "Library Catalogue"]), ...(atSchool ? { deviceId: `dv-lab${1 + Math.floor(rand() * 100)}` } : {}),
        details: { resultType: fail ? "50126" : "0", resultDescription: fail ? "Invalid username or password." : "", interactive, authRequirement: p.kind === "staff" && !atSchool ? "multiFactorAuthentication" : "singleFactorAuthentication", caStatus: "notApplied" },
      });
    } else if (r < 0.7) out.push({ ...base, provider: "google", source: "login", accountId: `ga-${p.key}`, action: failed ? "login_failure" : "login_success", outcome: failed ? "failure" : "success", browser: "Chrome", details: {} });
    else if (r < 0.87) out.push({ ...base, provider: "google", source: "drive", accountId: `ga-${p.key}`, action: pick(["view", "edit", "download", "view"]), outcome: "success", details: { docTitle: pick(DOCS), visibility: pick(["private", "shared_internally"]) } });
    else if (r < 0.89) out.push({ ...base, provider: "google", source: "oauth", accountId: `ga-${p.key}`, action: "authorize", outcome: "success", app: "Quiz Builder", details: { scopes: "userinfo.email classroom.courses.readonly", appId: "app-quiz" } });
    else if (r < 0.98) out.push({ ...base, provider: "entra", source: "device", accountId: `ea-${p.key}`, action: failed ? "LogonFailed" : "LogonSuccess", outcome: failed ? "failure" : "success", deviceId: `dv-lab${1 + Math.floor(rand() * 100)}`, details: { logonType: "Interactive" } });
    else {
      const google = rand() < 0.5;
      out.push({ ...base, provider: google ? "google" : "entra", source: "audit", accountId: `${google ? "ga" : "ea"}-${p.key}`, actorId: `${google ? "ga" : "ea"}-harper`, action: google ? "CHANGE_PASSWORD" : "Reset password (by admin)", outcome: "success", details: {} });
    }
  }
  return out;
}
