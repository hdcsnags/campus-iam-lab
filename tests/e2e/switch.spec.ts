import { expect, test as base, type Page } from "@playwright/test";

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
const start = async (p: Page, id: string) => {
  await p.goto("#/learn");
  await p.getByLabel("Mode for new exercises").selectOption("guided");
  await p.getByRole("button", { name: `Start ${id} ` }).click();
  await expect(p.getByText(`${id}, guided mode. Open.`)).toBeVisible();
};
const main = (p: Page) => p.getByRole("main");
const dialog = (p: Page) => p.getByRole("dialog");
const type = async (p: Page, line: string) => { const i = p.getByLabel(/^Command, at prompt/); await i.fill(line); await i.press("Enter"); };
const log = (p: Page) => p.getByRole("log", { name: "Terminal output" });
const ticket = (p: Page) => p.getByRole("complementary", { name: "Current ticket" });

test("S1. N03 in the web interface: gateway, bench, ping, and full marks", async ({ page }) => {
  await start(page, "N03");
  await go(page, "/switch");
  await page.getByRole("navigation", { name: "Switch menu" }).getByText("IPv4 Configuration").click();
  await page.getByRole("link", { name: "IPv4 Interface" }).click();
  await main(page).getByRole("button", { name: "Add..." }).click();
  await dialog(page).getByLabel("IP Address", { exact: true }).fill("10.10.10.1");
  await dialog(page).getByRole("button", { name: "Apply" }).click();
  await expect(main(page).getByRole("row", { name: /VLAN 10 Static 10\.10\.10\.1/ })).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "The same change in the terminal" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Save: unsaved changes" })).toBeVisible();
  await page.getByRole("link", { name: "Bench", exact: true }).click();
  const pc = page.getByRole("region", { name: "Staff PC" });
  await pc.getByRole("button", { name: "Unplug Staff PC" }).click();
  await pc.getByLabel("Port", { exact: true }).selectOption("gi5");
  await pc.getByLabel("Address").fill("10.10.10.50");
  await pc.getByRole("button", { name: "Plug in Staff PC" }).click();
  await pc.getByLabel("Ping", { exact: true }).fill("10.10.10.1");
  await pc.getByRole("button", { name: "Ping from Staff PC" }).click();
  await expect(pc.getByText("Reply", { exact: true })).toBeVisible();
  await go(page, "/tickets/N03");
  await page.getByLabel(/switch address inside a VLAN/).fill("SVI");
  await page.getByLabel("Notes").fill("Added the gateway and tested it with a ping.");
  await page.getByLabel("Finding").selectOption("fulfilled");
  await page.getByRole("button", { name: "Close ticket and see results" }).click();
  await expect(page.getByText("100", { exact: true })).toBeVisible();
});

test("S2. terminal: help, completion, history, ticket commands and a prompt that waits for an answer", async ({ page }) => {
  await start(page, "N02");
  await go(page, "/switch/terminal");
  const input = page.getByLabel(/^Command, at prompt/);
  await input.fill("show v");
  await input.press("?");
  await expect(log(page)).toContainText("vlan");
  await input.fill("conf");
  await input.press("Tab");
  await expect(input).toHaveValue("configure ");
  await input.press("Enter");
  await expect(page.getByLabel(/switch\(config\)#$/)).toBeVisible();
  await type(page, "end");
  await input.press("ArrowUp");
  await expect(input).toHaveValue("end");
  await input.fill("");
  await ticket(page).getByText("Show me how").first().click();
  await ticket(page).getByRole("link", { name: "Put in the terminal" }).first().click();
  await page.getByRole("button", { name: "Run these lines" }).click();
  await type(page, "show vlan");
  await expect(log(page)).toContainText(/20 +Voice/);
  await expect(ticket(page).getByText("Create and name the four VLANs").locator("..")).toContainText("Done");
  await type(page, "copy running-config startup-config");
  await expect(log(page)).toContainText("Overwrite file");
  await type(page, "y");
  await expect(log(page)).toContainText("Copy succeeded");
});

test("S3. locking yourself out and getting back in", async ({ page }) => {
  await page.goto("#/switch/terminal");
  await page.getByRole("button", { name: /Work as Sam Okafor/ }).click();
  await type(page, "configure");
  await type(page, "interface vlan 1");
  await type(page, "ip address 10.9.9.9 255.255.255.0");
  await expect(main(page).getByRole("heading", { name: "This site can’t be reached" })).toBeVisible();
  await page.getByRole("button", { name: "Power-cycle the switch" }).click();
  await expect(page.getByLabel(/^Command, at prompt/)).toBeVisible();
});

test("S4. advanced pages are hidden in Basic mode, and every menu page opens", async ({ page }) => {
  await page.goto("#/switch/port-authentication");
  await page.getByRole("button", { name: /Work as Sam Okafor/ }).click();
  await expect(page.getByText("This page is hidden in Basic display mode")).toBeVisible();
  await page.getByLabel("Display Mode:").selectOption("a");
  await expect(main(page).getByRole("heading", { level: 1, name: "Port Authentication" })).toBeVisible();
  const pages = await page.getByRole("navigation", { name: "Switch menu" }).locator("a").evaluateAll((as) => as.map((a) => [a.getAttribute("href")!.slice(1), a.textContent!] as const));
  expect(pages.length).toBeGreaterThan(50);
  for (const [route, title] of pages) { await go(page, route); await expect(main(page).getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible(); }
});

test("S5. handbook: search, read, and send commands to the terminal", async ({ page }) => {
  await page.goto("#/handbook");
  await page.getByLabel("Search the handbook").fill("wildcard");
  await main(page).getByRole("link", { name: "Access control lists" }).click();
  await expect(page.getByRole("button", { name: "Work ticket N11" })).toBeVisible();
  await page.getByRole("button", { name: "Put in the terminal" }).first().click();
  await page.getByRole("button", { name: /Work as Sam Okafor/ }).click();
  await expect(page.getByLabel(/Read them first/)).toHaveValue(/access-list/);
});
