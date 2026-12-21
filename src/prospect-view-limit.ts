/** Per server process, like tryTooMany: a person opening their private link needs a handful of loads an hour, not hundreds. */
const views = new Map<string, number[]>();
export function prospectViewTooMany(ip: string, now = Date.now(), limit = 60, windowMs = 60 * 60_000): boolean {
  const times = (views.get(ip) ?? []).filter((t) => now - t < windowMs);
  times.push(now);
  views.set(ip, times);
  if (views.size > 10_000) views.clear();
  return times.length > limit;
}
export function resetProspectViewLimitForTests() { views.clear(); }
