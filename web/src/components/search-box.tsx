"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { ItemSlot } from "@/components/item-slot";
import { itemHref, keys, variantName } from "@/lib/format";
import type { Suggestions } from "@/lib/types";

type Option = { id: string; href: string; label: string; detail: string; image?: string | null; quality?: string | null };

function toOptions({ items, effects, markets }: Suggestions): Option[] {
  return [
    ...items.map(item => ({ id: `item-${item.name}`, href: itemHref(item.name), label: item.name, detail: `Item, ${item.count} ${item.count === 1 ? "price" : "prices"}`, image: item.imageUrl, quality: null })),
    ...effects.map(effect => ({ id: `effect-${effect.name}`, href: `/?${new URLSearchParams({ dataset: "unusual", variant: effect.name })}#results`, label: effect.name, detail: `Effect on ${effect.count} ${effect.count === 1 ? "item" : "items"}` })),
    ...markets.map(market => ({ id: market.stableId, href: `/markets/${encodeURIComponent(market.stableId)}`, label: market.itemName, detail: `${variantName(market)}, ${keys(market.priceKeys)}`, image: market.imageUrl, quality: market.quality })),
  ];
}

/** The search field with suggestions. Without scripts it is a plain form input. */
export function SearchBox({ defaultValue }: { defaultValue: string }) {
  const router = useRouter();
  const [request, setRequest] = useState<{ q: string; dataset: string } | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);

  // Wait for a pause in typing, and drop answers to text that has since changed.
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/suggest?${new URLSearchParams(request)}`, { signal: controller.signal });
        if (!response.ok) return;
        setOptions(toOptions(await response.json()));
        setActive(-1);
      } catch {
        // Suggestions are optional: the form still searches.
      }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);

  function ask() {
    const field = input.current;
    if (!field) return;
    const dataset = field.form?.elements.namedItem("dataset");
    const q = field.value.trim();
    setOpen(q.length >= 2);
    setActive(-1);
    if (q.length < 2) { setOptions([]); setRequest(null); return; }
    setRequest({ q, dataset: dataset instanceof HTMLSelectElement ? dataset.value : "unusual" });
  }

  const shown = open && options.length > 0;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setOpen(false); setActive(-1); return; }
    if (!shown) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      // -1 is the typed text itself, so the arrows can return to it.
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(current => (current + 1 + step + options.length + 1) % (options.length + 1) - 1);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      setOpen(false);
      router.push(options[active].href);
    }
  }

  return (
    <div className="suggest">
      <input ref={input} id="q" name="q" type="search" defaultValue={defaultValue} placeholder="Try Team Captain or Burning Flames"
        role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls="suggestions"
        aria-activedescendant={shown && active >= 0 ? `suggestion-${active}` : undefined} autoComplete="off"
        onInput={ask} onKeyDown={onKeyDown} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} />
      <ul id="suggestions" role="listbox" aria-label="Suggestions" hidden={!shown}>
        {options.map((option, index) => (
          <li key={option.id} id={`suggestion-${index}`} role="option" aria-selected={index === active}
            // Keep the field focused so that the list does not close before the click lands.
            onMouseDown={event => event.preventDefault()} onClick={() => { setOpen(false); router.push(option.href); }}>
            {option.image !== undefined ? <ItemSlot src={option.image} quality={option.quality ?? null} /> : <span className="slot-gap" />}
            <span><strong>{option.label}</strong><small>{option.detail}</small></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
