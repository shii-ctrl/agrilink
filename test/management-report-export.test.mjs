import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import ExcelJS from "exceljs";

const source = await readFile("src/features/management/report-export.ts", "utf8");
const context = { exports: {}, require: createRequire(import.meta.url), Intl, Date };
runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  context,
);
const {
  managementExportRows,
  managementReportCsv,
  csvCell,
  reportFilename,
  buildManagementWorkbook,
} = context.exports;
const generatedAt = new Date("2026-11-30T17:00:00Z");
const data = {
  report: {
    exportData: {
      quantities: [
        {
          metric: "Classified stock",
          value: 210,
          unit: "kg",
          description: "Stock after reservations",
        },
        {
          metric: "Classified stock",
          value: 4,
          unit: "tray",
          description: "Stock after reservations",
        },
      ],
      stock: [
        {
          product: 'Eggs, "Large"',
          quality: "Good",
          onHand: 5,
          reserved: 1,
          available: 4,
          unit: "tray",
          visibility: "published",
        },
      ],
    },
    summaries: [
      {},
      {},
      {},
      { label: "Demand", value: "4 orders", detail: "Pending or confirmed orders" },
    ],
  },
  feedback: {
    totals: { feedbackCount: 0, averageProduct: null, averageService: null, averageRider: null },
    products: [{ productName: '=HYPERLINK("bad")', averageRating: 4.5, ratingCount: 2 }],
    riders: [],
  },
  closings: [
    {
      businessDate: "2026-11-29",
      grossSales: 1100,
      serviceFeeIncome: 25,
      pendingCod: 0,
      adjustedExpectedCash: 1052,
      actualCash: 1052,
      adjustedVariance: 0,
      closedByName: "Accountant",
      notes: "Balanced",
    },
    {
      businessDate: "2026-11-30",
      grossSales: 1150,
      serviceFeeIncome: 27,
      pendingCod: 59,
      adjustedExpectedCash: 1052,
      actualCash: 1042,
      adjustedVariance: -10,
      closedByName: "Accountant",
      notes: "Cash shortage\nRecorded",
    },
  ],
};

test("export keeps quantities separate, zero counts numeric, and missing ratings explicit", () => {
  const rows = managementExportRows(data);
  assert.equal(rows[0].unit, "kg");
  assert.equal(rows[1].unit, "tray");
  assert.equal(rows.find((row) => row.metric === "Feedback responses").value, 0);
  assert.equal(rows.find((row) => row.metric === "Average product rating").value, "No ratings yet");
  assert.equal(rows.filter((row) => row.metric === "Actual cash").length, 2);
  assert.equal(
    rows.find((row) => row.metric === "Variance" && row.date === "2026-11-30").value,
    -10,
  );
  assert.equal(reportFilename(generatedAt, "xlsx"), "agrilink-management-report-2026-12-01.xlsx");
});

test("CSV escapes fields, uses UTF-8 BOM and blocks formula injection without changing negative numeric amounts", () => {
  assert.equal(csvCell('Eggs, "Large"'), '"Eggs, ""Large"""');
  assert.equal(csvCell(-10), '"-10"');
  assert.equal(csvCell(" =SUM(A1:A2)"), '"\' =SUM(A1:A2)"');
  const csv = managementReportCsv(data, generatedAt);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")"'));
  assert.ok(csv.includes('"2026-11-30"'));
});

test("Excel round-trip preserves worksheets, numeric cash cells, filters, widths, freeze panes and literal product names", async () => {
  const workbook = await buildManagementWorkbook(data, generatedAt);
  const bytes = await workbook.xlsx.writeBuffer();
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(bytes);
  assert.deepEqual(
    loaded.worksheets.map((sheet) => sheet.name),
    ["Overview", "Stock & Orders", "Payments & Cash Closing", "Buyer Feedback"],
  );
  const cash = loaded.getWorksheet("Payments & Cash Closing");
  assert.equal(cash.getCell("E6").value, 1052);
  assert.equal(cash.getCell("F7").value, 1042);
  assert.equal(cash.getCell("G7").value, -10);
  assert.ok(cash.getCell("G7").numFmt.includes("₱"));
  assert.equal(cash.getCell("H7").value, "Shortage");
  assert.equal(cash.views[0].ySplit, 5);
  assert.equal(cash.getColumn(1).width, 17);
  assert.equal(cash.getTable("DailyCashClosings").table.columns[0].filterButton, true);
  assert.equal(loaded.getWorksheet("Buyer Feedback").getCell("B7").value, "No ratings yet");
  assert.equal(loaded.getWorksheet("Buyer Feedback").getCell("A13").value, '=HYPERLINK("bad")');
  assert.equal(loaded.getWorksheet("Stock & Orders").getCell("A6").value, 'Eggs, "Large"');
});

test("an empty report exports valid tables and no fabricated closing balances", async () => {
  const empty = {
    report: { exportData: { stock: [], quantities: [] }, summaries: [] },
    feedback: { ...data.feedback, products: [], riders: [] },
    closings: [],
  };
  const workbook = await buildManagementWorkbook(empty, generatedAt);
  assert.equal(
    workbook.getWorksheet("Payments & Cash Closing").getCell("A6").value,
    "No records yet",
  );
  assert.equal(workbook.getWorksheet("Payments & Cash Closing").getCell("E6").value, "");
  assert.ok((await workbook.xlsx.writeBuffer()).byteLength > 0);
});
