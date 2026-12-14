/** A backpack slot: the item's picture inside a border in its quality colour. */
export function ItemSlot({ src, quality, size = "small" }: { src: string | null; quality: string | null; size?: "small" | "medium" | "large" }) {
  const tone = (quality ?? "Unusual").toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <span className={`slot slot-${size}`} data-quality={tone} aria-hidden="true">
      {/* Steam already serves small icons, so they skip Next's image optimiser. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" loading="lazy" decoding="async" />}
    </span>
  );
}
