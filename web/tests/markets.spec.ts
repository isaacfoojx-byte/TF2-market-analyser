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
  await page.getByRole("combobox", { name: "Item or effect" }).fill(market.name);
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

test("changes to prices older than a year are listed apart", async ({ page }) => {
  await page.goto("/");
  const movers = page.getByRole("region", { name: "Biggest price changes" });
  const old = movers.locator(".mover-group", { has: page.getByRole("heading", { name: "Old prices updated" }) });
  await expect(old.getByRole("link", { name: /Team Captain Sunbeams/ })).toContainText("was 20 keys, set Nov 2014");
  // This earlier price has no date in its history row.
  await expect(old.getByRole("link", { name: /A Hat to Kill For/ })).toContainText("was 24 keys, set Dec 2017");
  const rising = movers.locator(".mover-group", { has: page.getByRole("heading", { name: "Going up" }) });
  await expect(rising).not.toContainText("Sunbeams");
});

test("an item page compares every effect of one item", async ({ page }) => {
  await page.goto("/markets/" + encodeURIComponent("tf2:unusual:378:13:tradable:craftable"));
  await page.getByRole("link", { name: "Compare every Team Captain price" }).click();
  const effects = page.getByRole("region", { name: "Unusual effects" }).getByRole("link");
  await expect(effects).toHaveCount(3);
  await expect(effects.first()).toContainText("Sunbeams");
  await page.getByRole("link", { name: "Lowest price" }).click();
  await expect(effects.first()).toContainText("Burning Flames");
});

test("search suggests items while typing and works from the keyboard", async ({ page }) => {
  await page.goto("/");
  const field = page.getByRole("combobox", { name: "Item or effect" });
  await field.pressSequentially("team capt");
  const option = page.getByRole("option", { name: /Team Captain\s*Item, 3 prices/ });
  await expect(option).toBeVisible();
  await field.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await field.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Team Captain" })).toBeVisible();
});

test("search matches words across item and effect in any order", async ({ page }) => {
  await page.goto("/?q=storm+team+captain");
  await expect(page.getByRole("link", { name: /Team Captain Blizzardy Storm/ })).toBeVisible();
  await page.goto("/?q=storm+captain+nothing");
  await expect(page.getByText(/No markets matched/)).toBeVisible();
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
