import type { CaPolicy, LabState, NamedLocation } from "../contracts";
import { memberIds } from "../permissions";

/** Parse IPv4 or IPv6 into a family and integer, or undefined when malformed. */
export function parseIp(raw: string): { bits: 32 | 128; value: bigint } | undefined {
  const s = raw.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
    const parts = s.split(".").map(Number);
    if (parts.some((p) => p > 255)) return undefined;
    return { bits: 32, value: parts.reduce((acc, p) => (acc << 8n) + BigInt(p), 0n) };
  }
  if (!s.includes(":") || !/^[0-9a-fA-F:]+$/.test(s)) return undefined;
  const halves = s.split("::");
  if (halves.length > 2) return undefined;
  const words = (h: string | undefined) => (h ? h.split(":") : []);
  const head = words(halves[0]);
  const tail = words(halves[1]);
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return undefined;
  const all = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (all.some((w) => !/^[0-9a-fA-F]{1,4}$/.test(w))) return undefined;
  return { bits: 128, value: all.reduce((acc, w) => (acc << 16n) + BigInt(`0x${w}`), 0n) };
}

export function parseCidr(raw: string): { bits: 32 | 128; value: bigint; prefix: number } | undefined {
  const m = /^([^/]+)\/(\d{1,3})$/.exec(raw.trim());
  if (!m) return undefined;
  const ip = parseIp(m[1]!);
  const prefix = Number(m[2]);
  if (!ip || prefix > ip.bits) return undefined;
  return { ...ip, prefix };
}

export function cidrContains(cidr: string, ip: string): boolean {
  const c = parseCidr(cidr);
  const i = parseIp(ip);
  if (!c || !i || c.bits !== i.bits) return false;
  const shift = BigInt(c.bits - c.prefix);
  return c.value >> shift === i.value >> shift;
}

export type SignInContext = { accountId: string; app: string; ip: string; country: string; deviceCompliant: boolean };
export type PolicyEvaluation = {
  policyId: string; name: string; state: CaPolicy["state"];
  match: "applies" | "excluded" | "notApplicable";
  reason: string; grant: CaPolicy["grant"]; enforced: boolean;
};
export type CaResult = { outcome: "blocked" | "mfaRequired" | "granted"; reportOnlyOutcome: "blocked" | "mfaRequired" | "granted"; policies: PolicyEvaluation[] };

const inLocation = (l: NamedLocation, ctx: SignInContext) =>
  l.type === "country" ? l.values.some((v) => v.toLowerCase() === ctx.country.trim().toLowerCase()) : l.values.some((v) => cidrContains(v, ctx.ip));

function matchPolicy(state: LabState, p: CaPolicy, ctx: SignInContext): Pick<PolicyEvaluation, "match" | "reason"> {
  const inGroups = (ids: string[]) =>
    state.groups.find((g) => ids.includes(g.id) && g.provider === "entra" && memberIds(state, g).includes(ctx.accountId));
  const no = (reason: string) => ({ match: "notApplicable" as const, reason });

  // An exclusion always wins over an inclusion.
  if (p.excludeAccountIds.includes(ctx.accountId)) return { match: "excluded", reason: "The user is excluded by name." };
  const ex = inGroups(p.excludeGroupIds);
  if (ex) return { match: "excluded", reason: `Excluded through the group ${ex.name}.` };

  if (!p.includeAllUsers && !p.includeAccountIds.includes(ctx.accountId) && !inGroups(p.includeGroupIds)) return no("The user is not targeted.");
  if (p.apps.length && !p.apps.includes(ctx.app)) return no(`The policy does not target ${ctx.app}.`);
  const locs = (ids: string[]) => state.namedLocations.filter((l) => ids.includes(l.id));
  const exLoc = locs(p.excludeLocationIds).find((l) => inLocation(l, ctx));
  if (exLoc) return no(`The location ${exLoc.name} is excluded.`);
  if (p.includeLocationIds.length && !locs(p.includeLocationIds).some((l) => inLocation(l, ctx))) return no("The sign-in is outside the targeted locations.");
  if (p.device === "notCompliant" && ctx.deviceCompliant) return no("The policy targets noncompliant devices and this one is compliant.");
  return { match: "applies", reason: "Every condition matches." };
}

const combine = (ps: PolicyEvaluation[]): CaResult["outcome"] =>
  ps.some((p) => p.grant === "block") ? "blocked" : ps.some((p) => p.grant === "requireMfa") ? "mfaRequired" : "granted";

/** Every applicable policy contributes; there is no priority order. Block wins. */
export function evaluateConditionalAccess(state: LabState, ctx: SignInContext): CaResult {
  const policies = state.caPolicies.map((p): PolicyEvaluation => {
    const base = { policyId: p.id, name: p.name, state: p.state, grant: p.grant };
    if (p.state === "off") return { ...base, match: "notApplicable", reason: "The policy is off.", enforced: false };
    const m = matchPolicy(state, p, ctx);
    return { ...base, ...m, enforced: m.match === "applies" && p.state === "on" };
  });
  const applies = policies.filter((p) => p.match === "applies");
  return { policies, outcome: combine(applies.filter((p) => p.enforced)), reportOnlyOutcome: combine(applies) };
}
