import { expect, test, type Page } from "@playwright/test";

const unusual = {
  dataset: "unusual",
  name: "Team Captain",
  variant: "Blizzardy Storm",
  price: "166 keys",
  snapshot: "2026-12-11T18:04:47Z",
  changes: ["21 Jul 2026", "3 Oct 2026"],
  confirmed: "2026-12-11T18:04:47Z",
};
const community = {
  dataset: "community",
  name: "Tour of Duty Ticket",
  variant: "Unique",
  price: "0.47 keys",
  snapshot: "2026-12-11T15:50:05",
  changes: ["7 Aug 2026", "16 Sept 2026", "13 Nov 2026", "24 Nov 2026"],
  confirmed: "2026-12-11T15:50:05Z",
};

async function openMarket(page: Page, market: typeof unusual) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Item or effect" }).fill(market.name);
  await page.getByRole("combobox", { name: "Dataset" }).selectOption(market.dataset);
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

test("item pages display the Unusual guide estimate and both trust scores", async ({ page }) => {
  await openMarket(page, unusual);
  const estimate = page.getByRole("article", { name: "Fair-value estimate" });
  const trust = page.getByRole("article", { name: "Guide trust score" });
  await expect(estimate.locator("strong")).toHaveText(/^[\d,.]+ keys$/);
  await expect(estimate).toContainText(/other items with this effect/);
  await expect(trust.locator("strong")).toHaveText(/\d+\/100 · Review/);
  await expect(trust).toContainText("3 days old");
  await openMarket(page, community);
  await expect(estimate).toContainText("available for Unusuals only");
  await expect(trust.locator("strong")).toHaveText("100/100 · Recent");
  await expect(trust).toContainText("1 day old");
});

test("pilot item pages show the newest listing snapshot and gap from its guide quote", async ({ page }) => {
  const cases = [
    { market: unusual, bid: "150 keys", ask: "160 keys", gap: "6 keys below" },
    { market: community, bid: "0.42 keys", ask: "0.48 keys", gap: "0.01 keys above" },
  ];
  for (const { market, bid, ask, gap } of cases) {
    await openMarket(page, market);
    const listings = page.getByRole("region", { name: "backpack.tf listings" });
    await expect(listings.getByRole("article", { name: "Best buy order" })).toContainText(bid);
    await expect(listings.getByRole("article", { name: "Lowest asking price" })).toContainText(ask);
    await expect(listings.getByRole("article", { name: "Guide-price gap" })).toContainText(gap);
    await expect(listings.locator("p time")).toHaveAttribute("datetime", "2026-12-11T19:00:00.000Z");
  }
});

for (const market of [unusual, community]) {
  test(`${market.name} ${market.variant} has a current quote and step history`, async ({ page }) => {
    await openMarket(page, market);
    const chart = page.getByRole("img", { name: /Price history from/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator("path.trend")).toHaveAttribute("d", /^M .+ H /);
    // One mark for the first price and one for each change; the line runs on to the latest snapshot.
    const marks = chart.locator("circle.mark");
    await expect(marks).toHaveCount(market.changes.length);
    await expect(marks.locator("title").first()).toContainText(market.changes[0]);
    const lastX = Number(await marks.last().getAttribute("cx"));
    const endX = Number(await chart.locator("circle.end-mark").getAttribute("cx"));
    expect(endX).toBeGreaterThan(lastX);
    await expect(page.locator(".chart figcaption time").last()).toHaveAttribute("datetime", new Date(market.confirmed).toISOString());
  });
}

test("the homepage lists the biggest price changes with item pictures", async ({ page }) => {
  await page.goto("/");
  const mover = page.getByRole("region", { name: "Biggest price changes" }).getByRole("link", { name: /Team Captain Burning Flames/ });
  await expect(mover).toContainText("+50%");
  await expect(mover).toContainText("was 100 keys");
  await expect(mover.locator("img")).toHaveAttribute("src", /^https:\/\/media\.steampowered\.com\//);
});

test("search matches words across item and effect in any order", async ({ page }) => {
  await page.goto("/?q=storm+team+captain");
  await expect(page.getByRole("link", { name: /Team Captain Blizzardy Storm/ })).toBeVisible();
  await page.goto("/?q=storm+captain+nothing");
  await expect(page.getByText(/No markets matched/)).toBeVisible();
});

test("the homepage shows highlights and opens the catalog only on request", async ({ page }) => {
  for (const [dataset, heading] of [["unusual", "All Unusual markets"], ["community", "All community prices"]]) {
    await page.goto(`/?dataset=${dataset}`);
    await expect(page.getByRole("region", { name: "Biggest price changes" })).toBeVisible();
    await expect(page.locator("#results")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Result pages" })).toHaveCount(0);
    await page.getByRole("link", { name: "Browse all markets" }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("#results .row").first()).toBeVisible();
    await page.getByRole("link", { name: "Back to price highlights" }).click();
    const highlights = page.getByRole("region", { name: "Biggest price changes" });
    await expect(highlights).toBeVisible();
    await expect(highlights.getByRole("link", { name: dataset === "unusual" ? "Unusual" : "Community" }))
      .toHaveAttribute("aria-current", "page");
    await expect(page.locator("#results")).toHaveCount(0);
  }
});

test("a result on page two opens the exact market with its current quote and history", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Item or effect" }).fill("Blizzardy Storm");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const result = page.getByRole("link", { name: /Team Captain Blizzardy Storm/ });
  await expect(result).toHaveCount(0);
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await expect(result).toContainText(unusual.price);
  await expect(result.locator("time")).toHaveAttribute("datetime", unusual.snapshot);
  await result.click();
  const id = encodeURIComponent("tf2:unusual:378:30:tradable:craftable");
  await expect(page).toHaveURL(new RegExp(`/markets/${id}$`));
  const payload = await request.get(`/api/markets/${id}/history`);
  expect(payload.ok()).toBeTruthy();
  const { data } = await payload.json();
  expect(data.currentPrice).toMatchObject({ collectedAt: unusual.snapshot, priceKeys: expect.closeTo(166) });
  expect(data.history[0]).toMatchObject({ collectedAt: "2026-07-21T00:59:16", priceKeys: expect.closeTo(178.90) });
  await expect(page.locator(".current")).toContainText(unusual.price);
  const chart = page.getByRole("img", { name: /Price history from/ });
  await expect(chart.locator("circle.mark")).toHaveCount(unusual.changes.length);
  await expect(chart.locator("circle.mark title").first()).toContainText(unusual.changes[0]);
  await expect(page.locator(".chart figcaption time").last()).toHaveAttribute("datetime", new Date(unusual.confirmed).toISOString());
});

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
