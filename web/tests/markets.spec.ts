import { expect, test, type Page } from "@playwright/test";

const unusual = {
  dataset: "unusual",
  name: "Team Captain",
  variant: "Blizzardy Storm",
  price: "166 keys",
  snapshot: "2026-12-11T18:04:47Z",
  points: ["2026-07-21T00:59:16Z", "2026-10-03T05:17:00Z", "2026-11-13T06:42:16Z", "2026-12-11T17:56:25Z"],
};
const community = {
  dataset: "community",
  name: "Tour of Duty Ticket",
  variant: "Unique",
  price: "0.47 keys",
  snapshot: "2026-12-11T15:50:05",
  points: ["2026-08-07T15:30:49Z", "2026-09-16T05:17:45Z", "2026-11-13T07:20:11Z", "2026-11-24T10:27:12Z"],
};

async function openMarket(page: Page, market: typeof unusual) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Item or effect" }).fill(market.name);
  await page.getByRole("combobox").selectOption(market.dataset);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const result = page.getByRole("link", { name: new RegExp(`${market.name} ${market.variant}`) });
  await expect(result).toContainText(market.price);
  const date = result.locator("time");
  await expect(date).toHaveAttribute("datetime", market.snapshot);
  const visibleDate = await date.innerText();
  await result.click();
  await expect(page.getByRole("heading", { name: market.name })).toBeVisible();
  const current = page.locator(".current");
  await expect(current).toContainText(market.price);
  await expect(current.locator("time")).toHaveAttribute("datetime", market.snapshot);
  await expect(current.locator("time")).toHaveText(visibleDate);
}

test("the homepage shows the latest published snapshot for both feeds", async ({ page }) => {
  await page.goto("/");
  const status = page.getByRole("complementary", { name: "Last successful snapshots" });
  await expect(status.locator("time").nth(0)).toHaveAttribute("datetime", unusual.snapshot);
  await expect(status.locator("time").nth(1)).toHaveAttribute("datetime", community.snapshot);
});

for (const market of [unusual, community]) {
  test(`${market.name} ${market.variant} has a current quote and elapsed-time history`, async ({ page }) => {
    await openMarket(page, market);
    const chart = page.getByRole("img", { name: /Price history from/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator("path.trend")).toHaveAttribute("d", /^M .+ L /);
    await expect(chart.locator("circle")).toHaveCount(market.points.length);
    const marks = await chart.locator("circle").evaluateAll(circles => circles.map(circle => ({
      x: Number(circle.getAttribute("cx")),
      title: circle.querySelector("title")?.textContent ?? "",
    })));
    const dates = market.points.map(point => Date.parse(point));
    const plottedDate = new Intl.DateTimeFormat(undefined, { timeZone: "UTC" });
    expect(marks.at(-1)!.x).toBeGreaterThan(marks[0].x);
    for (const [index, mark] of marks.entries()) {
      const ratio = (mark.x - marks[0].x) / (marks.at(-1)!.x - marks[0].x);
      expect(ratio).toBeCloseTo((dates[index] - dates[0]) / (dates.at(-1)! - dates[0]), 10);
      expect(mark.title).toContain(plottedDate.format(dates[index]));
    }
  });
}

test("the first enabled watchlist click saves on a fresh load with delayed scripts", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  let heldRequests = 0;
  await page.route("**/_next/static/**", async route => {
    if (route.request().resourceType() === "script") {
      heldRequests++;
      await scripts.promise;
    }
    await route.continue();
  });

  const button = page.getByRole("button", { name: /watchlist/i });
  try {
    await page.goto(`/markets/${encodeURIComponent("tf2:unusual:378:30:tradable:craftable")}`, { waitUntil: "commit" });
    await expect(button).toBeVisible();
    await expect.poll(() => heldRequests).toBeGreaterThan(0);
    await expect(button).toBeDisabled();
  } finally {
    scripts.resolve();
  }

  const save = page.getByRole("button", { name: "Save to watchlist", exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  const saved = page.getByRole("button", { name: "Saved to watchlist", exact: true });
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(saved).toHaveAttribute("aria-pressed", "true");
});

test("watchlist keeps targets and distinguishes the confirmation date from the last price change", async ({ page }) => {
  await openMarket(page, unusual);
  await page.getByRole("button", { name: "Save to watchlist" }).click();
  await expect(page.getByRole("button", { name: "Saved to watchlist" })).toHaveAttribute("aria-pressed", "true");
  await openMarket(page, community);
  await page.getByRole("button", { name: "Save to watchlist" }).click();
  await page.getByRole("link", { name: "Watchlist", exact: true }).click();
  const hat = page.getByRole("article", { name: /Team Captain/ });
  const ticket = page.getByRole("article", { name: /Tour of Duty Ticket/ });
  await expect(hat).toContainText("166 keys");
  await expect(hat.locator("time")).toHaveCount(2);
  await expect(hat.locator("time").nth(1)).toHaveAttribute("datetime", "2026-11-13T06:42:16Z");
  await expect(ticket.locator("time").first()).toHaveAttribute("datetime", community.snapshot);
  await expect(ticket.locator("time").nth(1)).toHaveAttribute("datetime", "2026-11-24T10:27:12");

  await hat.getByLabel("Target price in keys").fill("166");
  await hat.getByRole("button", { name: "Save target" }).click();
  await expect(hat.getByRole("status")).toContainText("Target met");
  await ticket.getByLabel("Target price in keys").fill("0.40");
  await ticket.getByRole("button", { name: "Save target" }).click();
  await expect(ticket.getByRole("status")).toContainText("Above target");

  await page.reload();
  await expect(ticket.getByRole("status")).toContainText("Above target");
  await ticket.getByRole("button", { name: "Clear target" }).click();
  await expect(ticket.getByRole("status")).toHaveCount(0);
  await ticket.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(ticket).toHaveCount(0);
  await expect(hat.getByRole("status")).toContainText("Target met");
});
