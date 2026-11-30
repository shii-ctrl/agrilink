/** Daily carry-forward is a read model; actual saved price events remain unchanged. */
type PriceEvent = {
  id: string;
  listingId: string;
  date: string;
  price: number;
  sellingUnit: string;
  createdAt: string;
  status: "Published" | "Hidden";
  currentVisible: boolean;
};

export function procyPriceDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function dayTimestamp(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const timestamp = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === day
    ? timestamp
    : null;
}

export function dailyPriceHistory<T extends PriceEvent>(events: T[], today = procyPriceDay()) {
  type DailyEntry = T & {
    entrySource: "updated" | "carried_forward";
    sourcePriceDate: string;
    priceUpdatedAt: string;
    priceChange: number | null;
  };
  const todayAt = dayTimestamp(today);
  if (todayAt === null) return [] as DailyEntry[];
  const groups = new Map<string, Map<string, T>>();
  for (const event of events) {
    const at = dayTimestamp(event.date);
    if (at === null || at > todayAt) continue;
    const key = `${event.listingId}:${event.sellingUnit}`;
    const group = groups.get(key) ?? new Map<string, T>();
    const prior = group.get(event.date);
    // Legacy duplicate daily rows are read deterministically, never rewritten or deleted.
    if (!prior || `${event.createdAt}:${event.id}` > `${prior.createdAt}:${prior.id}`)
      group.set(event.date, event);
    groups.set(key, group);
  }
  const output: DailyEntry[] = [];
  for (const group of groups.values()) {
    const sorted = [...group.values()].sort((a, b) => a.date.localeCompare(b.date));
    let previousPrice: number | null = null;
    sorted.forEach((event, index) => {
      const validPrice =
        event.status === "Published" && Number.isFinite(event.price) && event.price > 0;
      const base = {
        ...event,
        status: validPrice ? ("Published" as const) : ("Hidden" as const),
        entrySource: "updated" as const,
        sourcePriceDate: event.date,
        priceUpdatedAt: event.createdAt,
        priceChange:
          validPrice && previousPrice !== null
            ? Math.round((event.price - previousPrice) * 100) / 100
            : null,
      };
      output.push(base);
      if (!validPrice) return;
      previousPrice = event.price;
      const next = sorted[index + 1];
      // Do not extend a currently hidden/removed listing beyond its last known saved event.
      if (!next && !event.currentVisible) return;
      const end = next ? dayTimestamp(next.date)! - 86400000 : todayAt;
      for (let at = dayTimestamp(event.date)! + 86400000; at <= end; at += 86400000) {
        const date = new Date(at).toISOString().slice(0, 10);
        output.push({
          ...base,
          id: `${event.id}:carry:${date}`,
          date,
          entrySource: "carried_forward",
          priceChange: 0,
        });
      }
    });
  }
  return output.sort(
    (a, b) => a.date.localeCompare(b.date) || a.listingId.localeCompare(b.listingId),
  );
}

export function dailyPriceSourceLabel(
  source: "updated" | "carried_forward",
  date: string,
  today = procyPriceDay(),
) {
  return source === "carried_forward"
    ? "Carried forward"
    : date === today
      ? "Updated today"
      : "Recorded price";
}
