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

const REASON = "Requested on the ticket";
const go = async (p: Page, route: string) => { await p.evaluate((r) => { location.hash = r; }, route); };
const start = async (p: Page, id: string, mode = "practice") => {
  await p.goto("#/learn");
  await p.getByLabel("Mode for new exercises").selectOption(mode);
  await p.getByRole("button", { name: `Start ${id} ` }).click();
  await expect(p.getByText(`${id}, ${mode} mode. Open.`)).toBeVisible();
};
const dialog = (p: Page) => p.getByRole("dialog");
const act = async (p: Page, open: string, submit = open) => {
  await p.getByRole("main").getByRole("button", { name: open, exact: true }).click();
  await dialog(p).getByLabel("Reason").fill(REASON);
  await dialog(p).getByRole("button", { name: submit, exact: true }).click();
};
const activate = async (p: Page) => {
  await go(p, "/entra/pim");
  await p.getByRole("row", { name: /Helpdesk Administrator/ }).getByRole("button", { name: "Activate" }).click();
  await dialog(p).getByLabel("Justification").fill("Password help for the ticket");
  await dialog(p).getByLabel(/simulated MFA/).check();
  await dialog(p).getByRole("button", { name: "Activate" }).click();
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
  await go(page, "/entra/users/ea-noah?tab=security");
  await act(page, "Reset password");
  await expect(dialog(page).getByRole("alert")).toContainText("no active Entra role");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await activate(page);
  await go(page, "/entra/users/ea-noah?tab=security");
  await act(page, "Reset password");
  await expect(page.getByText(/Password reset recorded/)).toBeVisible();
  await advance(page, "4 hours");
  await act(page, "Reset password");
  await expect(dialog(page).getByRole("alert")).toContainText("no active Entra role");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await close(page, "L03", "fulfilled");
  await expect(page.getByRole("heading", { name: "Passed" })).toBeVisible();
  await expect(page.locator(".score")).toHaveText("100");
  await page.reload();
  await expect(page.locator(".score")).toHaveText("100");
});

test("2. L08: build, test, replay, triage and resolve one alert", async ({ page }) => {
  await start(page, "L08");
  await go(page, "/google/security/rules");
  await page.getByRole("button", { name: "New rule" }).click();
  const d = dialog(page);
  await d.getByLabel("Name").fill("Exposed class roster");
  await d.getByRole("button", { name: "Add condition" }).click();
  await d.getByLabel("Value 2").fill("roster");
  await d.getByRole("button", { name: "Add condition" }).click();
  await d.getByLabel("Operator 3").selectOption("in");
  await d.getByRole("group", { name: "Values 3" }).getByLabel("private").uncheck();
  for (const v of ["shared_externally", "people_with_link", "public_on_the_web"]) await d.getByRole("group", { name: "Values 3" }).getByLabel(v).check();
  await d.getByRole("button", { name: "Test on past events" }).click();
  await expect(d.getByText("0 past events match")).toBeVisible();
  await d.getByRole("button", { name: "Save rule" }).click();
  await page.getByRole("button", { name: /^Replay events/ }).click();
  await expect(page.getByText("5 events received. 1 alert created.")).toBeVisible();
  await page.getByRole("button", { name: /^Replay same events/ }).click();
  await expect(page.getByText(/already received/)).toBeVisible();
  await go(page, "/google/security/alerts");
  await expect(page.getByText("1 alert", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Exposed class roster" }).click();
  await d.getByRole("button", { name: "Add to ticket" }).click();
  await d.getByRole("button", { name: "Assign to me" }).click();
  await expect(d.getByText("Casey Nguyen")).toBeVisible();
  await d.getByLabel("Status").selectOption("resolved");
  await d.getByLabel("Finding").selectOption("truePositive");
  await d.getByLabel("Notes").fill("The roster was public on the web.");
  await d.getByRole("button", { name: "Save" }).click();
  await expect(d.getByText("Closed").first()).toBeVisible();
  await d.getByRole("button", { name: "Close", exact: true }).click();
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
  await go(page, "/entra/users/ea-jordan?tab=security");
  await act(page, "Reset password");
  await expect(dialog(page)).toBeHidden();
  await act(page, "Revoke sessions");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("row", { name: /Outlook access token.*Still usable/ })).toBeVisible();
  await page.getByRole("button", { name: "Test sign-in" }).click();
  await expect(page.getByText(/50173/)).toBeVisible();
  await page.getByRole("link", { name: "Open Google account" }).click();
  await page.getByRole("link", { name: "Security", exact: true }).click();
  await act(page, "Reset password");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("row", { name: /FreeNotes Sync.*Has access/ })).toBeVisible();
  await page.getByRole("row", { name: /FreeNotes Sync/ }).getByRole("button", { name: "Revoke" }).click();
  await dialog(page).getByLabel("Reason").fill(REASON);
  await dialog(page).getByRole("button", { name: "Revoke access" }).click();
  await expect(page.getByRole("row", { name: /FreeNotes Sync.*Revoked/ })).toBeVisible();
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
  await page.goto("#/entra/groups/eg-science");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Science Teachers");
  await page.getByRole("button", { name: /Working as/ }).click();
  await dialog(page).getByRole("button", { name: "Switch Alex Romero" }).click();
  await page.getByRole("button", { name: "Add member" }).click();
  await dialog(page).getByLabel("Login").fill("avery.lindqvist@staff.example.org");
  await dialog(page).getByRole("button", { name: "Add member" }).click();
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
  for (const key of ["Tab", "Tab"]) await page.keyboard.press(key);
  if (browserName === "chromium") await expect(dialog(page).getByLabel("Justification")).toBeFocused();
  await dialog(page).getByLabel("Justification").focus();
  await page.keyboard.type("Working without a mouse");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/is active until/)).toBeVisible();
});

test("every page renders for each workspace at desktop and phone widths without sideways scrolling", async ({ page }) => {
  await page.goto("#/");
  const routes = ["/", "/learn", "/tickets", "/tickets/L01", "/entra/users", "/entra/users/ea-riley", "/entra/users/ea-riley?tab=security", "/entra/users/ea-riley?tab=groups", "/entra/users/ea-riley?tab=activity", "/entra/groups", "/entra/groups/eg-all-staff", "/entra/roles", "/entra/pim", "/entra/pim?tab=assign", "/entra/conditional-access", "/entra/conditional-access?tab=whatif",
    "/entra/sign-ins", "/entra/audit", "/google/users", "/google/users/ga-jordan?tab=security", "/google/groups", "/google/groups/gg-it", "/google/organizational-units", "/google/security/rules", "/google/security/alerts", "/google/investigate", "/soc/query", "/activity", "/settings", "/nope"];
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 850 });
    for (const r of routes) {
      await go(page, r);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${r} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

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
