// Builds the compact item picture lookup the web app ships with.
// Run `pnpm images` after generated/item_images.json changes, and commit the result.
import { readFileSync, writeFileSync } from "node:fs";

const source = JSON.parse(readFileSync(new URL("../../generated/item_images.json", import.meta.url), "utf8"));
const prefix = "http://media.steampowered.com/apps/440/icons/";
const files = [];
const positions = new Map();

function position(url) {
  if (!url.startsWith(prefix)) return undefined;
  const file = url.slice(prefix.length);
  if (!positions.has(file)) positions.set(file, files.push(file) - 1);
  return positions.get(file);
}

const compact = entries => Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, position(entry.image_url)]));
const result = { byDefindex: compact(source.by_defindex), byName: compact(source.by_name), files };
writeFileSync(new URL("../src/lib/item-images.json", import.meta.url), JSON.stringify(result));
console.log(`${files.length} pictures`);
