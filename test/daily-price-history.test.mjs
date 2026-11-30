import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const context = { exports: {}, Intl, Date };
runInNewContext(
  ts.transpileModule(await readFile("src/features/marketplace/daily-price-history.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  context,
);
const { dailyPriceHistory, procyPriceDay, dailyPriceSourceLabel } = context.exports;
const event = (overrides = {}) => ({
  id: "saved",
  listingId: "ampalaya-good",
  sellingUnit: "kg",
  date: "2026-11-28",
  price: 50,
  status: "Published",
  createdAt: "2026-11-28T03:00:00Z",
  currentVisible: true,
  availableQuantity: 0,
  ...overrides,
});

test("carry-forward fills missing days without changing saved events or actual update time", () => {
  const input = [
    event(),
    event({ id: "new", date: "2026-11-30", price: 55, createdAt: "2026-11-30T04:00:00Z" }),
  ];
  const before = JSON.stringify(input);
  const rows = dailyPriceHistory(input, "2026-12-02");
  assert.deepEqual(
    Array.from(rows, (row) => row.price),
    [50, 50, 55, 55, 55],
  );
  assert.deepEqual(
    Array.from(rows, (row) => row.priceChange),
    [null, 0, 5, 0, 0],
  );
  assert.equal(rows[1].entrySource, "carried_forward");
  assert.equal(rows[1].priceUpdatedAt, input[0].createdAt);
  assert.equal(rows[4].sourcePriceDate, "2026-11-30");
  assert.equal(JSON.stringify(input), before);
  assert.equal(JSON.stringify(dailyPriceHistory(input, "2026-12-02")), JSON.stringify(rows));
});
test("repeated same-day saves use the latest event without duplicate listing days", () => {
  const rows = dailyPriceHistory(
    [
      event(),
      event({ id: "latest", price: 65, createdAt: "2026-11-28T12:00:00Z" }),
      event({ id: "early", price: 40, createdAt: "2026-11-28T01:00:00Z" }),
    ],
    "2026-11-30",
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[0].id, "latest");
  assert.equal(rows[2].price, 65);
  assert.equal(new Set(rows.map((row) => `${row.listingId}:${row.date}`)).size, 3);
});
test("removed, invalid and zero prices stop carry-forward instead of inventing a price", () => {
  for (const removed of [{ status: "Hidden" }, { price: 0 }, { price: NaN }, { price: -1 }]) {
    const rows = dailyPriceHistory(
      [event(), event({ id: "removed", date: "2026-11-30", ...removed })],
      "2026-12-03",
    );
    assert.equal(rows.length, 3);
    assert.equal(rows[2].status, "Hidden");
    assert.equal(
      rows.some((row) => row.date === "2026-12-01"),
      false,
    );
  }
  assert.equal(dailyPriceHistory([], "2026-11-30").length, 0);
});
test("removed price gaps remain empty after a price is restored", () => {
  const rows = dailyPriceHistory(
    [
      event(),
      event({ id: "off", date: "2026-11-29", status: "Hidden" }),
      event({ id: "back", date: "2026-12-01", price: 48 }),
    ],
    "2026-12-02",
  );
  assert.equal(
    rows.some((row) => row.date === "2026-11-30"),
    false,
  );
  assert.equal(rows.find((row) => row.date === "2026-12-01").priceChange, -2);
  assert.equal(rows.at(-1).price, 48);
});
test("movement comparisons keep qualities and selling units separate", () => {
  const rows = dailyPriceHistory(
    [
      event(),
      event({ id: "semi", listingId: "ampalaya-semi", price: 30 }),
      event({ id: "tray", sellingUnit: "tray", date: "2026-11-30", price: 200 }),
    ],
    "2026-12-01",
  );
  assert.equal(rows.find((row) => row.id === "tray").priceChange, null);
  assert.equal(rows.find((row) => row.id === "semi").priceChange, null);
  assert.equal(
    rows
      .filter((row) => row.entrySource === "carried_forward")
      .every((row) => row.priceChange === 0),
    true,
  );
});
test("sold-out listings keep prices while currently hidden listings are not extended", () => {
  const rows = dailyPriceHistory([event({ availableQuantity: 0 })], "2026-12-01");
  assert.equal(rows.length, 4);
  assert.equal(
    rows.every((row) => row.availableQuantity === 0),
    true,
  );
  assert.equal(dailyPriceHistory([event({ currentVisible: false })], "2026-12-01").length, 1);
});
test("Manila midnight, leap days and invalid or future dates are handled", () => {
  assert.equal(procyPriceDay(new Date("2026-11-30T15:59:59Z")), "2026-11-30");
  assert.equal(procyPriceDay(new Date("2026-11-30T16:00:00Z")), "2026-12-01");
  assert.equal(dailyPriceHistory([event({ date: "2024-02-28" })], "2024-03-01").length, 3);
  assert.equal(dailyPriceHistory([event({ date: "2026-02-30" })], "2026-03-01").length, 0);
  assert.equal(dailyPriceHistory([event({ date: "2026-12-01" })], "2026-11-30").length, 0);
  assert.equal(dailyPriceHistory([event()], "invalid").length, 0);
});
test("source labels distinguish carried prices, today's saves and historical saves", () => {
  assert.equal(
    dailyPriceSourceLabel("carried_forward", "2026-11-30", "2026-11-30"),
    "Carried forward",
  );
  assert.equal(dailyPriceSourceLabel("updated", "2026-11-30", "2026-11-30"), "Updated today");
  assert.equal(dailyPriceSourceLabel("updated", "2026-11-28", "2026-11-30"), "Recorded price");
});
