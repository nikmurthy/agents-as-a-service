// One list of services and prices. Before Dec 2026 a business had Services and a separate Price guide; the guide's
// items are really services with a price range, so they are folded into the services list (HWB-069).

type Service = { name: string; durationMinutes?: number; price?: string };
type GuideItem = { item: string; range: string };

/** Services first, then price-guide items. No duplicates by name (case-insensitive): a matching service keeps its own price, or takes the range if it has none. */
export function mergeServicesAndPrices<T extends Service>(services: T[] | undefined, priceGuide: GuideItem[] | undefined): (T | Service)[] {
  const out: (T | Service)[] = [];
  const at = new Map<string, number>();
  const key = (n: string) => n.trim().toLowerCase();
  for (const s of services ?? []) {
    if (!s.name?.trim() || at.has(key(s.name))) continue;
    at.set(key(s.name), out.length);
    out.push(s);
  }
  for (const g of priceGuide ?? []) {
    const i = at.get(key(g.item));
    if (i === undefined) { at.set(key(g.item), out.length); out.push({ name: g.item.trim(), price: g.range.trim() }); }
    else if (!out[i].price) out[i] = { ...out[i], price: g.range.trim() };
  }
  return out;
}
