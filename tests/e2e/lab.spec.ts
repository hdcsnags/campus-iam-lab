import { expect, test as base, type Page } from "@playwright/test";

/** Fails any test that calls another origin, breaks the content policy or logs an error. */
const test = base.extend<{ guard: void }>({
  guard: [async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    const origin = new URL(baseURL!).origin;
    page.on("request", (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) problems.push(`external request ${r.url()}`); });
    page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
    page.on("pageerror", (e) => problems.push(e.message));
    await use();
    expect(problems).toEqual([]);
  }, { auto: true }],
});

const go = async (p: Page, route: string) => { await p.evaluate((r) => { location.hash = r; }, route); };
const start = async (p: Page, id: string, mode = "practice") => {
  await p.goto("#/learn");
  await p.getByLabel("Mode for new exercises").selectOption(mode);
  await p.getByRole("button", { name: `Start ${id} ` }).click();
  await expect(p.getByText(`${id}, ${mode} mode. Open.`)).toBeVisible();
};
const dialog = (p: Page) => p.getByRole("dialog");
const main = (p: Page) => p.getByRole("main");
const cmd = (p: Page, name: string) => main(p).getByRole("group", { name: "Commands" }).getByRole("button", { name, exact: true });
/** Entra: command bar, Reset password, then the button in the pane. */
const resetEntra = async (p: Page) => {
  await cmd(p, "Reset password").click();
  await dialog(p).getByRole("button", { name: "Reset password", exact: true }).click();
};
const shut = async (p: Page) => { await dialog(p).last().getByRole("button", { name: "Close", exact: true }).click(); };
const activate = async (p: Page) => {
  await go(p, "/entra/pim?tab=mine");
  await p.getByRole("row", { name: /Helpdesk Administrator/ }).getByRole("button", { name: "Activate" }).click();
  await dialog(p).getByRole("button", { name: /Additional verification required/ }).click();
  await dialog(p).getByLabel(/^Reason/).fill("Password help for the ticket");
  await dialog(p).getByRole("button", { name: "Activate", exact: true }).click();
  await expect(dialog(p)).toBeHidden();
};
const advance = async (p: Page, label: string) => {
  await p.getByRole("button", { name: /^Simulated time/ }).click();
  await p.getByRole("button", { name: `Forward ${label}` }).click();
  await dialog(p).getByRole("button", { name: "Close" }).click();
};
const close = async (p: Page, id: string, finding: string, residual?: string) => {
  await go(p, `/tickets/${id}`);
  await p.getByLabel("Notes").fill("Reviewed the evidence, acted and checked the result.");
  await p.getByLabel("Finding").selectOption(finding);
  if (residual) await p.getByLabel("Access that may remain").selectOption(residual);
  await p.getByRole("button", { name: "Close ticket and see results" }).click();
};
const addEvent = async (p: Page, row: RegExp) => {
  await p.getByRole("row", { name: row }).first().getByRole("button").first().click();
  await dialog(p).getByRole("button", { name: "Add to ticket" }).click();
  await expect(dialog(p).getByRole("button", { name: "Remove from ticket" })).toBeVisible();
  await dialog(p).getByRole("button", { name: "Close" }).click();
};

test("1. L03: refused, activated, used, expired, scored and kept after reload", async ({ page }) => {
  await start(page, "L03");
  await go(page, "/entra/users");
  await page.getByLabel("Search", { exact: true }).fill("noah");
  await main(page).getByRole("link", { name: /^Noah/ }).click();
  await resetEntra(page);
  await expect(dialog(page).getByRole("alert")).toContainText("no active Entra role");
  await shut(page);
  await activate(page);
  await go(page, "/entra/users/ea-noah");
  await resetEntra(page);
  await expect(dialog(page).getByText("Password has been reset")).toBeVisible();
  await expect(dialog(page).getByLabel("Temporary password")).toHaveValue(/Not-A-Password/);
  await shut(page);
  await advance(page, "4 hours");
  await resetEntra(page);
  await expect(dialog(page).getByRole("alert")).toContainText("no active Entra role");
  await shut(page);
  await close(page, "L03", "fulfilled");
  await expect(page.getByRole("heading", { name: "Passed" })).toBeVisible();
  await expect(page.locator(".score")).toHaveText("100");
  await page.reload();
  await expect(page.locator(".score")).toHaveText("100");
});

test("2. L08: build, test, replay, triage and resolve one alert", async ({ page }) => {
  await start(page, "L08");
  await go(page, "/google/security/rules");
  await page.getByRole("button", { name: "Create rule" }).click();
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  const d = dialog(page);
  await d.getByLabel(/Rule name/).fill("Exposed class roster");
  await d.getByRole("button", { name: "Continue" }).click();
  await d.getByRole("button", { name: "Add condition" }).click();
  await d.getByLabel("Value 2").fill("roster");
  await d.getByRole("button", { name: "Add condition" }).click();
  await d.getByLabel("Operator 3").selectOption("in");
  await d.getByRole("group", { name: "Values 3" }).getByLabel("private").uncheck();
  for (const v of ["shared_externally", "people_with_link", "public_on_the_web"]) await d.getByRole("group", { name: "Values 3" }).getByLabel(v).check();
  await d.getByRole("button", { name: "Test on past events" }).click();
  await expect(d.getByText("0 past events match")).toBeVisible();
  await d.getByRole("button", { name: "Continue" }).click();
  await d.getByRole("button", { name: "Create rule" }).click();
  await page.getByRole("button", { name: /^Replay events/ }).click();
  await expect(page.getByText("5 events received. 1 alert created.")).toBeVisible();
  await page.getByRole("button", { name: /^Replay same events/ }).click();
  await expect(page.getByText(/already received/)).toBeVisible();
  await go(page, "/google/security/alerts");
  await expect(page.getByText("1 alert", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Exposed class roster" }).click();
  const m = main(page);
  await m.getByRole("button", { name: "Add to ticket" }).click();
  await m.getByRole("button", { name: "Assign to me" }).click();
  await expect(m.locator("dd").getByText("Casey Nguyen")).toBeVisible();
  await m.getByLabel("Status").selectOption("resolved");
  await m.getByLabel("Finding").selectOption("truePositive");
  await m.getByLabel("Notes").fill("The roster was public on the web.");
  await m.getByRole("button", { name: "Save" }).click();
  await expect(m.locator("dd").getByText("Closed")).toBeVisible();
  await close(page, "L08", "truePositive");
  await expect(page.locator(".score")).toHaveText("100");
});

test("3. L10: both platforms contained, residual access visible, and an incomplete attempt fails", async ({ page }) => {
  await start(page, "L10");
  await go(page, "/entra/sign-ins");
  await page.getByLabel("User", { exact: true }).fill("jordan.miller");
  await addEvent(page, /Success.*203\.0\.113\.77/);
  await go(page, "/google/investigate");
  await page.getByLabel("Data source").selectOption("oauth");
  await page.getByLabel("Value 1").fill("jordan.miller");
  await addEvent(page, /FreeNotes Sync/);
  await close(page, "L10", "truePositive", "accessTokens");
  await expect(page.getByRole("heading", { name: "Not passed yet" })).toBeVisible();
  await page.getByRole("button", { name: "Reopen and keep working" }).click();
  await activate(page);
  await go(page, "/entra/users/ea-jordan");
  await resetEntra(page);
  await expect(dialog(page).getByText("Password has been reset")).toBeVisible();
  await shut(page);
  await cmd(page, "Revoke sessions").click();
  await dialog(page).getByRole("button", { name: "Yes" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("row", { name: /Outlook access token.*Still usable/ })).toBeVisible();
  await page.getByRole("button", { name: "Test sign-in" }).click();
  await expect(page.getByText(/50173/)).toBeVisible();
  await page.getByRole("link", { name: "Open Google account" }).click();
  await page.getByRole("link", { name: "Security", exact: true }).click();
  await main(page).getByRole("complementary").getByRole("button", { name: "Reset password" }).click();
  await dialog(page).getByRole("button", { name: "Reset", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("row", { name: /FreeNotes Sync.*Has access/ })).toBeVisible();
  await page.getByRole("row", { name: /FreeNotes Sync/ }).getByRole("button", { name: "Remove" }).click();
  await dialog(page).getByRole("button", { name: "Remove", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("row", { name: /FreeNotes Sync.*Removed/ })).toBeVisible();
  await page.getByRole("button", { name: "Test sign-in" }).click();
  await close(page, "L10", "truePositive", "accessTokens");
  await expect(page.getByRole("heading", { name: "Passed" })).toBeVisible();
  await expect(page.locator(".score")).toHaveText("100");
});

test("4. L11: new queries run, and mistakes are explained", async ({ page }) => {
  await start(page, "L11");
  await go(page, "/soc/query");
  const q = page.getByLabel("Query", { exact: true });
  await q.fill('SigninLogs\n| where ResultType = "0"');
  await q.press("Control+Enter");
  await expect(page.getByRole("alert")).toContainText("Line 2");
  await q.fill('SigninLogs\n| where TimeGenerated > ago(1d) and ResultType != "0"\n| summarize Tries = count(), Users = dcount(UserPrincipalName) by IPAddress\n| sort by Users');
  await q.press("Control+Enter");
  await expect(page.getByRole("row").nth(1)).toContainText("203.0.113.2002412");
  await q.fill('SigninLogs | where IPAddress == "203.0.113.200" and ResultType == "0" | project UserPrincipalName, IPAddress');
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(page.getByRole("cell", { name: "theo.banks@students.example.org" })).toBeVisible();
  await go(page, "/entra/sign-ins");
  await page.getByLabel("IP address starts with").fill("203.0.113.200");
  await addEvent(page, /Theo Banks.*Success/);
  await go(page, "/tickets/L11");
  await page.getByLabel("Which IP address is behind the pattern?").fill("203.0.113.200");
  await page.getByLabel("Which login did it get into?").fill("theo.banks@students.example.org");
  await close(page, "L11", "truePositive");
  await expect(page.locator(".score")).toHaveText("100");
});

test("5. deep link from the subpath, reload and reset", async ({ page }) => {
  await page.goto("#/entra/groups/eg-science?tab=members");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Science Teachers");
  await page.getByRole("button", { name: /Working as/ }).click();
  await dialog(page).getByRole("button", { name: "Switch Alex Romero" }).click();
  await cmd(page, "Add members").click();
  await dialog(page).getByLabel("Search").fill("avery");
  await dialog(page).getByRole("button", { name: /^Avery Lindqvist/ }).click();
  await dialog(page).getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.getByRole("link", { name: "Avery Lindqvist" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Avery Lindqvist" })).toBeVisible();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Reset the sandbox" }).click();
  await expect(page.getByRole("link", { name: "Avery Lindqvist" })).toBeHidden();
});

test("6. keyboard only: open, dismiss, act, and keep focus in a sensible place", async ({ page, browserName }) => {
  await page.goto("#/entra/pim");
  const button = page.getByRole("row", { name: /Helpdesk Administrator/ }).getByRole("button", { name: "Activate" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  if (browserName === "chromium") await expect(dialog(page).getByRole("button", { name: /Additional verification/ })).toBeFocused();
  await dialog(page).getByRole("button", { name: /Additional verification/ }).focus();
  await page.keyboard.press("Enter");
  await dialog(page).getByLabel(/^Reason/).focus();
  await page.keyboard.type("Working without a mouse");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/is active until/)).toBeVisible();
});

const ROUTES = ["/", "/learn", "/guide", "/tickets", "/tickets/L01", "/entra", "/entra/users", "/entra/users/new", "/entra/users/ea-riley", ...["groups", "roles", "licenses", "devices", "authentication", "sign-ins", "audit"].map((t) => `/entra/users/ea-riley?tab=${t}`), "/entra/users/ea-riley?edit=1",
    "/entra/groups", "/entra/groups/new", "/entra/groups/eg-all-staff", "/entra/groups/eg-all-staff?tab=members", "/entra/roles", "/entra/pim", "/entra/pim?tab=requests", "/entra/pim?tab=approve&kind=groups", "/entra/pim?tab=roles", "/entra/conditional-access", "/entra/conditional-access/new", "/entra/conditional-access?tab=whatif", "/entra/conditional-access?tab=locations", "/entra/sign-ins", "/entra/audit",
    "/exchange", "/exchange/mailboxes", "/exchange/groups", "/exchange/message-trace", "/exchange/rules", "/google", "/google/users", "/google/users/new", "/google/users/ga-jordan", "/google/users/ga-jordan?tab=security", "/google/users/ga-jordan?tab=groups", "/google/groups", "/google/groups/gg-it", "/google/organizational-units", "/google/security/rules", "/google/security/alerts", "/google/investigate", "/soc/query", "/activity", "/settings", "/nope"];
for (const width of [1440, 820, 390]) {
  test(`every page renders at ${width}px without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("#/");
    for (const r of ROUTES) {
      await go(page, r);
      await expect(page.getByRole("heading", { level: 1 }), r).toHaveCount(1);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect.soft(over, `${r} at ${width}`).toBeLessThanOrEqual(0);
    }
  });
}

test("progress survives an export and import", async ({ page }) => {
  await start(page, "L07");
  await go(page, "/entra/sign-ins");
  await page.getByLabel("User", { exact: true }).fill("rowan");
  await addEvent(page, /Portugal/);
  await addEvent(page, /Canada/);
  await close(page, "L07", "benign");
  await expect(page.locator(".score")).toHaveText("100");
  await go(page, "/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export 1 result" }).click();
  const file = await (await download).path();
  await page.getByRole("button", { name: "Clear all data" }).click();
  await dialog(page).getByRole("button", { name: "Clear all data" }).click();
  await expect(page.getByRole("button", { name: "Export 0 results" })).toBeVisible();
  await page.getByLabel("Choose an export file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByRole("alert")).toContainText("Nothing was imported");
  await page.getByLabel("Choose an export file").setInputFiles(file);
  await dialog(page).getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("button", { name: "Export 1 result" })).toBeVisible();
});

test("7. the address bar follows the page, and typing a real address opens it", async ({ page }) => {
  await page.goto("#/entra/users");
  const bar = page.getByLabel("Address", { exact: true });
  await expect(bar).toHaveValue(/^https:\/\/entra\.microsoft\.com\//);
  await bar.fill("admin.google.com/ac/orgunits");
  await bar.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Organizational units");
  await expect(page.getByText("Directory > Organizational units", { exact: true })).toBeVisible();
  await bar.fill("https://admin.exchange.microsoft.com/#/messagetrace");
  await bar.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Message trace");
  await bar.fill("example.com");
  await bar.press("Enter");
  await expect(page.getByRole("alert")).toContainText("not one of the consoles");
  await page.getByRole("navigation", { name: "Exchange admin center menu" }).getByRole("button", { name: "Connectors" }).click();
  await expect(page.getByText(/Connectors is in the real product but is not part of this lab/)).toBeVisible();
});

test("8. Exchange: shared mailbox, delegation, forwarding, trace and a mail flow rule", async ({ page }) => {
  await page.goto("#/exchange/mailboxes");
  await page.getByRole("button", { name: /Working as/ }).click();
  await dialog(page).getByRole("button", { name: "Switch Morgan Blake" }).click();
  await cmd(page, "Add a shared mailbox").click();
  await dialog(page).getByLabel(/Display name/).fill("Science Fair");
  await dialog(page).getByLabel(/Email address/).fill("science.fair");
  await dialog(page).getByRole("button", { name: "Create" }).click();
  await dialog(page).getByRole("button", { name: "Add users to this mailbox" }).click();
  await dialog(page).getByRole("button", { name: "Delegation" }).click();
  await dialog(page).getByRole("button", { name: /^Edit Read and manage/ }).click();
  await dialog(page).last().getByRole("button", { name: "Add permissions" }).click();
  await dialog(page).last().getByLabel("Search").fill("avery");
  await dialog(page).last().getByRole("button", { name: /^Avery Lindqvist/ }).click();
  await dialog(page).last().getByRole("button", { name: "Add", exact: true }).click();
  await dialog(page).last().getByRole("button", { name: "Save" }).click();
  await dialog(page).last().getByRole("button", { name: "Confirm" }).click();
  await expect(dialog(page).getByText("Read and manage (Full Access) (1)")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Mailbox", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Manage email forwarding" }).click();
  await dialog(page).last().getByRole("switch").check();
  await dialog(page).last().getByLabel(/Forwarding address/).fill("avery.lindqvist@staff.example.org");
  await dialog(page).last().getByRole("button", { name: "Save" }).click();
  await expect(dialog(page).getByText(/Enabled, to avery/)).toBeVisible();
  await go(page, "/exchange/message-trace");
  await cmd(page, "Start a trace").click();
  await dialog(page).getByLabel("Time range").selectOption("10");
  await dialog(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Message trace search results");
  await expect(page.getByRole("row").nth(1)).toBeVisible();
  await go(page, "/exchange/rules");
  await cmd(page, "Add a rule").click();
  await dialog(page).getByLabel(/^Name/).fill("Label outside mail");
  await dialog(page).getByLabel("Value 1").selectOption("NotInOrganization");
  await dialog(page).getByLabel("Text").fill("[External]");
  await dialog(page).getByRole("button", { name: "Next" }).click();
  await dialog(page).getByRole("button", { name: "Next" }).click();
  await dialog(page).getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("row", { name: /Disabled.*Label outside mail/ })).toBeVisible();
  await dialog(page).getByRole("switch").click();
  await expect(page.getByRole("row", { name: /Enabled.*Label outside mail/ })).toBeVisible();
});

test("9. L01: new accounts in Entra and Google, by the real click paths", async ({ page }) => {
  await start(page, "L01");
  await go(page, "/entra/users");
  await cmd(page, "New user").click();
  await page.getByRole("button", { name: "Create new user" }).click();
  await page.getByLabel(/User principal name/).fill("priya.nand");
  await page.getByLabel(/Display name/).fill("Priya Nand");
  await page.getByRole("button", { name: /^Next: Properties/ }).click();
  await page.getByLabel("Job title").fill("Teacher");
  await page.getByLabel("Company name").selectOption({ label: "Lakeside Secondary" });
  await page.getByLabel("Department").selectOption("Science");
  await page.getByRole("button", { name: /^Next: Assignments/ }).click();
  await page.getByRole("button", { name: "Add group" }).click();
  for (const g of ["Lakeside Secondary Staff", "Science Teachers"]) await dialog(page).getByRole("button", { name: new RegExp(`^${g}`) }).click();
  await dialog(page).getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Review + create" }).last().click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Priya Nand");
  await go(page, "/google/users");
  await main(page).getByRole("button", { name: "Add new user" }).click();
  await page.getByLabel(/First name/).fill("Priya");
  await page.getByLabel(/Last name/).fill("Nand");
  await page.getByLabel(/Primary email/).fill("priya.nand");
  await page.getByRole("button", { name: "Edit organizational unit" }).click();
  await dialog(page).getByRole("button", { name: "Teachers" }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await page.getByLabel("School").selectOption({ label: "Lakeside Secondary" });
  await page.getByLabel("Department").selectOption("Science");
  await page.getByLabel("Job title").fill("Teacher");
  await page.getByRole("button", { name: "Add New User" }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await close(page, "L01", "fulfilled");
  await expect(page.locator(".score")).toHaveText("100");
});

test("10. L05: a Conditional Access policy built on the two-column page and tested with What if", async ({ page }) => {
  await start(page, "L05");
  await go(page, "/entra/conditional-access");
  await cmd(page, "New policy").click();
  await page.getByLabel("Name *").fill("Payroll needs MFA");
  await page.getByLabel("Select users and groups").check();
  await page.getByRole("button", { name: "0 users and groups selected", exact: true }).click();
  await dialog(page).getByRole("button", { name: /^Finance Staff/ }).click();
  await dialog(page).getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: /^Target resources/ }).click();
  await page.getByLabel("Select resources").check();
  await page.getByLabel("Payroll Portal").check();
  await page.getByRole("button", { name: /^Grant/ }).click();
  await dialog(page).getByLabel("Require multifactor authentication").check();
  await dialog(page).getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("row", { name: /Payroll needs MFA.*Report-only/ })).toBeVisible();
  await cmd(page, "What if").click();
  await page.getByRole("button", { name: "Select user" }).click();
  await dialog(page).getByRole("button", { name: /^Fiona Grant/ }).click();
  await dialog(page).getByRole("button", { name: "Select", exact: true }).click();
  await page.getByLabel(/Cloud apps/).selectOption("Payroll Portal");
  await main(page).getByRole("button", { name: "What if", exact: true }).click();
  await expect(page.getByRole("row", { name: /Payroll needs MFA/ })).toBeVisible();
});

test("11. console guide: drill mode hides the answer until asked", async ({ page }) => {
  await page.goto("#/guide");
  await expect(page.getByText("Clear Account enabled")).toBeVisible();
  await page.getByLabel(/Drill mode/).check();
  await expect(page.getByText("Clear Account enabled")).toBeHidden();
  await page.getByRole("button", { name: "Show the answer for Block a user from signing in" }).click();
  await expect(page.getByText("Clear Account enabled")).toBeVisible();
});
