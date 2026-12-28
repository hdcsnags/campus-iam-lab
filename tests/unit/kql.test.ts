import { describe, expect, it } from "vitest";
import { buildFixture } from "../../src/data/seed";
import { ms } from "../../src/domain/time";
import { KqlError } from "../../src/kql/errors";
import { execute, hasTerm } from "../../src/kql/executor";
import { parse } from "../../src/kql/parser";
import { buildTables } from "../../src/kql/schema";

const s = buildFixture("compact");
const tables = buildTables(s, "sentinel");
const run = (q: string) => execute(q, tables, ms(s.now));
const fail = (q: string): KqlError => {
  try { run(q); } catch (e) { if (e instanceof KqlError) return e; throw e; }
  throw new Error(`Expected an error from: ${q}`);
};
const JORDAN = '"jordan.miller@students.example.org"';

describe("T17 supported queries", () => {
  it("returns Jordan's two failures, newest first", () => {
    const r = run(`SigninLogs\n| where TimeGenerated > ago(7d)\n| where UserPrincipalName == ${JORDAN}\n| where ResultType != "0"\n| project TimeGenerated, IPAddress, Location, ResultType\n| sort by TimeGenerated desc`);
    expect(r.columns.map((c) => c.name)).toEqual(["TimeGenerated", "IPAddress", "Location", "ResultType"]);
    expect(r.rows.map((x) => x.slice(1))).toEqual([["203.0.113.77", "SG", "50126"], ["203.0.113.77", "SG", "50126"]]);
    expect(r.rows[0]![0]! > r.rows[1]![0]!).toBe(true);
  });
  it("accepts equivalent queries", () => {
    const a = run(`SigninLogs | where UserPrincipalName =~ "JORDAN.MILLER@students.example.org" and not(ResultType in ("0")) | count`);
    const b = run(`SigninLogs | summarize n = countif(ResultType != "0") by UserPrincipalName | where UserPrincipalName startswith "jordan.miller" | project n`);
    expect([a.rows, b.rows]).toEqual([[[2]], [[2]]]);
  });
  it("aggregates, sorts and takes", () => {
    const r = run("SigninLogs | where TimeGenerated > ago(7d) | summarize Attempts = count() by UserPrincipalName, IPAddress | sort by Attempts desc | take 10");
    expect(r.rows[0]).toEqual(["noah.field@students.example.org", "192.0.2.12", 9]);
    expect(run("SigninLogs | where IPAddress == '203.0.113.200' | summarize dcount(UserPrincipalName), count(), min(TimeGenerated)").columns.map((c) => c.name)).toEqual(["dcount_UserPrincipalName", "count_", "min_TimeGenerated"]);
  });
  it("supports dynamic properties, bin, extend, distinct, top and comments", () => {
    expect(run(`SigninLogs // comment | where\n| where DeviceDetail.browser == "Firefox" | extend B = tostring(DeviceDetail.browser) | distinct B`).rows).toEqual([["Firefox"]]);
    expect(run("SigninLogs | summarize count() by bin(TimeGenerated, 1d) | top 1 by count_").columns[0]!.name).toBe("TimeGenerated");
    expect(run("SigninLogs | where false | summarize count()").rows).toEqual([[0]]);
  });
  it("separates has from contains", () => {
    expect(hasTerm("jordan.miller@students", "miller")).toBe(true);
    expect(hasTerm("jordan.miller@students", "mill")).toBe(false);
    expect(run('SigninLogs | where UserPrincipalName contains "mill" | distinct UserDisplayName | count').rows).toEqual([[2]]);
  });
  it("keeps environments apart", () => {
    expect(fail("DeviceLogonEvents | take 1").message).toMatch(/no table/i);
    expect(execute('DeviceLogonEvents | where ActionType == "LogonSuccess" | count', buildTables(s, "defender"), ms(s.now)).rows[0]![0]).toBeGreaterThan(0);
  });
});

describe("T18 invalid and unsafe input", () => {
  it("does not split on a quoted pipe, and reads escapes", () => {
    expect(parse('SigninLogs | where AppDisplayName == "a | b" | count').ops).toHaveLength(2);
    expect(run('SigninLogs | where AppDisplayName == "a \\" | b" | count').rows).toEqual([[0]]);
    expect(run('SigninLogs | where AppDisplayName == @"c:\\x" | count').rows).toEqual([[0]]);
  });
  it.each([
    ["SigninLogs | where ResultType = \"0\"", /single =/], ["SigninLogs | where ResultType == 0", /Cannot compare/], ["SigninLogs | where resulttype == \"0\"", /no column/],
    ["signinlogs", /no table/], ["SigninLogs | join x", /join is not supported/], ["let x = 1", /let is not supported/], ["SigninLogs | mv-expand x", /mv-expand/],
    ["SigninLogs | where AppDisplayName == \"x", /closing quote/], ["SigninLogs | where (ResultType == \"0\"", /Expected \)/], ["", /empty/], ["SigninLogs | sort TimeGenerated", /followed by by/],
    ["SigninLogs | take -1", /whole number/], ["SigninLogs | project IPAddress, IPAddress", /used twice/], ["SigninLogs | summarize count() by DeviceDetail", /dynamic/],
    ["SigninLogs | where constructor(\"alert(1)\")", /not supported/], ["AADNonInteractiveUserSignInLogs | where DeviceDetail.browser == \"Edge\"", /Only dynamic/], ["__proto__ | take 1", /no table/],
  ])("explains %s", (q, message) => { expect(fail(q).message).toMatch(message); });
  it("reports a position and enforces limits", () => {
    expect(fail("SigninLogs | where Nope == 1").pos).toBe(19);
    expect(fail(`SigninLogs${" | take 5".repeat(41)}`).message).toMatch(/40 steps/);
    expect(fail(`SigninLogs | where ${"x".repeat(17000)}`).message).toMatch(/16 KiB/);
    expect(fail(`SigninLogs | where ${"(".repeat(100)}true${")".repeat(100)}`).message).toMatch(/nested/);
  });
  it("never changes the state", () => {
    const before = JSON.stringify(s.events.slice(0, 50));
    run("SigninLogs | extend ResultType = \"9\" | sort by TimeGenerated asc");
    expect(JSON.stringify(s.events.slice(0, 50))).toBe(before);
  });
});
