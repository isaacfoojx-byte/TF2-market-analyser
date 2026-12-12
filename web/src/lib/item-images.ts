import catalogue from "@/lib/item-images.json";

const byDefindex: Record<string, number | undefined> = catalogue.byDefindex;
const byName: Record<string, number | undefined> = catalogue.byName;

/** Steam's picture of the base item, or null if the catalogue has none. */
export function itemImage(defindex: number | null, itemName: string): string | null {
  // Numbered crates and cases share the unnumbered picture.
  const name = itemName.toLowerCase().replace(/ (series )?#\d+$/, "");
  const position = (defindex === null ? undefined : byDefindex[String(defindex)])
    ?? byName[name] ?? byName[name.replace(/^the /, "")];
  return position === undefined ? null : `https://media.steampowered.com/apps/440/icons/${catalogue.files[position]}`;
}
