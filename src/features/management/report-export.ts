import type { Workbook, Worksheet } from "exceljs";
import type { getManagementReport } from "@/services/marketplace/marketplace-server-functions";
import type { getManagementFeedbackSummary } from "@/services/marketplace/order-feedback-server-functions";
import type { getDailyCashClosingHistory } from "@/services/accounting/daily-closing-server-functions";

export type ManagementExportData = {
  report: Awaited<ReturnType<typeof getManagementReport>>;
  feedback: Awaited<ReturnType<typeof getManagementFeedbackSummary>>;
  closings: Awaited<ReturnType<typeof getDailyCashClosingHistory>>;
};
type Value = string | number;
type ExportRow = {
  category: string;
  metric: string;
  value: Value;
  unit: string;
  date: string;
  description: string;
};
const moneyFormat = '"₱"#,##0.00;[Red]("₱"#,##0.00);"₱"0.00';
const manilaDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export const reportFilename = (date: Date, extension: string) =>
  `agrilink-management-report-${manilaDate(date)}.${extension}`;

export function managementExportRows(data: ManagementExportData): ExportRow[] {
  const rows: ExportRow[] = data.report.exportData.quantities.map((item) => ({
    category: "Stock & supply",
    metric: item.metric,
    value: item.value,
    unit: item.unit,
    date: item.metric === "Total received" ? "All recorded history" : "Current stock snapshot",
    description: item.description,
  }));
  for (const item of data.report.summaries.slice(3)) {
    const match = item.value.match(/^([\d.,]+)\s*(.*)$/);
    rows.push({
      category: "Orders & payments",
      metric: item.label,
      value: match ? Number(match[1]!.replaceAll(",", "")) : item.value,
      unit: match?.[2] ?? "",
      date: "All recorded history",
      description: item.detail,
    });
  }
  rows.push({
    category: "Feedback",
    metric: "Feedback responses",
    value: data.feedback.totals.feedbackCount,
    unit: "responses",
    date: "All recorded history",
    description: "Completed-order feedback",
  });
  for (const [metric, value] of [
    ["Average product rating", data.feedback.totals.averageProduct],
    ["Average PROCY service rating", data.feedback.totals.averageService],
    ["Average Rider rating", data.feedback.totals.averageRider],
  ] as const) {
    rows.push({
      category: "Feedback",
      metric,
      value: value ?? "No ratings yet",
      unit: "out of 5",
      date: "All recorded history",
      description: "Completed-order ratings",
    });
  }
  for (const item of data.closings) {
    for (const [metric, value] of [
      ["Gross sales", item.grossSales],
      ["Service fee income", item.serviceFeeIncome],
      ["Pending COD", item.pendingCod],
      ["Expected cash", item.adjustedExpectedCash],
      ["Actual cash", item.actualCash],
      ["Variance", item.adjustedVariance],
    ] as const) {
      rows.push({
        category: "Daily cash closing",
        metric,
        value,
        unit: "PHP",
        date: item.businessDate,
        description: "Expected cash and variance include Accounting adjustments",
      });
    }
  }
  return rows;
}

// Quoting preserves commas, quotes and line breaks; prefixing prevents spreadsheet formula execution.
export function csvCell(value: Value): string {
  const safe =
    typeof value === "string" && /^[\s\uFEFF]*[=+\-@]/.test(value) ? `'${value}` : String(value);
  return `"${safe.replaceAll('"', '""')}"`;
}
export function managementReportCsv(data: ManagementExportData, generatedAt: Date): string {
  const rows: Value[][] = [
    ["AgriLink Management Report"],
    ["Generated (Asia/Manila)", generatedAt.toLocaleString("en-PH", { timeZone: "Asia/Manila" })],
    ["Scope", "Current stock snapshot; all recorded orders, feedback and cash closings"],
    [],
    ["Category", "Metric", "Value", "Unit", "Date / scope", "Description"],
  ];
  rows.push(
    ...managementExportRows(data).map((item) => [
      item.category,
      item.metric,
      item.value,
      item.unit,
      item.date,
      item.description,
    ]),
  );
  rows.push(
    [],
    ["Stock detail"],
    ["Product", "Quality", "On hand", "Reserved", "Available", "Unit", "Visibility"],
  );
  rows.push(
    ...data.report.exportData.stock.map((item) => [
      item.product,
      item.quality,
      item.onHand,
      item.reserved,
      item.available,
      item.unit,
      item.visibility,
    ]),
  );
  rows.push([], ["Product feedback"], ["Product", "Average rating", "Responses"]);
  rows.push(
    ...data.feedback.products.map((item) => [
      item.productName,
      item.averageRating,
      item.ratingCount,
    ]),
  );
  rows.push([], ["Rider feedback"], ["Rider", "Average rating", "Responses"]);
  rows.push(
    ...data.feedback.riders.map((item) => [item.riderName, item.averageRating, item.ratingCount]),
  );
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function sheet(
  workbook: Workbook,
  name: string,
  subtitle: string,
  generatedAt: Date,
  widths: number[],
): Worksheet {
  const result = workbook.addWorksheet(name, {
    properties: { defaultRowHeight: 22 },
    views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
  });
  result.columns = widths.map((width) => ({ width }));
  result.mergeCells(1, 1, 1, widths.length);
  result.getCell(1, 1).value = "AgriLink | Management Report";
  result.getRow(1).height = 34;
  result.getCell(1, 1).font = {
    name: "Calibri",
    size: 18,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  result.getCell(1, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF14532D" } };
  for (const [row, text] of [
    [2, subtitle],
    [
      3,
      `Generated: ${generatedAt.toLocaleString("en-PH", { timeZone: "Asia/Manila" })} (Asia/Manila)`,
    ],
    [4, "Scope: current stock snapshot; all recorded orders, feedback and cash closings."],
  ] as const) {
    result.mergeCells(row, 1, row, widths.length);
    result.getCell(row, 1).value = text;
    result.getCell(row, 1).font = { name: "Calibri", size: 11, color: { argb: "FF475569" } };
    result.getCell(row, 1).alignment = { wrapText: true, vertical: "middle" };
    result.getRow(row).height = row === 4 ? 30 : 25;
  }
  result.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: "1:5",
  };
  result.headerFooter.oddFooter = "&LAgriLink&C&D&RPage &P of &N";
  return result;
}

function table(
  sheet: Worksheet,
  name: string,
  headers: string[],
  rows: Value[][],
  numericColumns: number[] = [],
  format = "#,##0.##",
  start = 5,
) {
  sheet.addTable({
    name,
    ref: `A${start}`,
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleMedium4", showRowStripes: true },
    columns: headers.map((name) => ({ name, filterButton: true })),
    rows: rows.length ? rows : [headers.map((_, i) => (i === 0 ? "No records yet" : ""))],
  });
  sheet.getRow(start).height = 32;
  sheet.getRow(start).eachCell((cell) => {
    cell.alignment = { wrapText: true, vertical: "middle" };
  });
  for (let i = start + 1; i <= start + Math.max(rows.length, 1); i++) {
    const row = sheet.getRow(i);
    let lines = 1;
    row.eachCell((cell, column) => {
      const width = Math.max((sheet.getColumn(column).width ?? 20) - 3, 8);
      lines = Math.max(
        lines,
        ...String(cell.value ?? "")
          .split("\n")
          .map((line) => Math.max(1, Math.ceil(line.length / width))),
      );
    });
    row.height = Math.max(30, lines * 15 + 10);
    row.eachCell((cell, column) => {
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF1E293B" } };
      cell.alignment = {
        wrapText: true,
        vertical: "middle",
        indent: 1,
        horizontal:
          numericColumns.includes(column) && typeof cell.value === "number" ? "right" : "left",
      };
      if (numericColumns.includes(column) && typeof cell.value === "number") {
        cell.numFmt =
          format === "#,##0.##" || format === "0.##"
            ? Number.isInteger(cell.value)
              ? "#,##0"
              : "#,##0.00"
            : format;
      }
    });
  }
}

export async function buildManagementWorkbook(
  data: ManagementExportData,
  generatedAt = new Date(),
) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  workbook.creator = "AgriLink";
  workbook.created = generatedAt;
  workbook.modified = generatedAt;
  const overview = sheet(
    workbook,
    "Overview",
    "Operational summary • quantities separated by selling unit",
    generatedAt,
    [25, 29, 22, 18, 31, 55],
  );
  table(
    overview,
    "OverviewMetrics",
    ["Category", "Metric", "Value", "Unit", "Date / scope", "Description"],
    managementExportRows(data)
      .filter((item) => item.category !== "Daily cash closing")
      .map((item) => [
        item.category,
        item.metric,
        item.value,
        item.unit,
        item.date,
        item.description,
      ]),
    [3],
  );
  const stock = sheet(
    workbook,
    "Stock & Orders",
    "Stock by product and quality • all-time order counts are on Overview",
    generatedAt,
    [34, 16, 16, 16, 16, 14, 20],
  );
  table(
    stock,
    "StockAvailability",
    ["Product", "Quality", "On hand", "Reserved", "Available", "Unit", "Visibility"],
    data.report.exportData.stock.map((item) => [
      item.product,
      item.quality,
      item.onHand,
      item.reserved,
      item.available,
      item.unit,
      item.visibility,
    ]),
    [3, 4, 5],
  );
  const cash = sheet(
    workbook,
    "Payments & Cash Closing",
    "Daily closing • PHP • expected cash and variance include adjustments",
    generatedAt,
    [17, 20, 20, 20, 20, 20, 20, 16, 24, 44],
  );
  table(
    cash,
    "DailyCashClosings",
    [
      "Business date",
      "Gross sales",
      "Service fee",
      "Pending COD",
      "Expected cash",
      "Actual cash",
      "Variance",
      "Status",
      "Closed by",
      "Notes",
    ],
    data.closings.map((item) => [
      item.businessDate,
      item.grossSales,
      item.serviceFeeIncome,
      item.pendingCod,
      item.adjustedExpectedCash,
      item.actualCash,
      item.adjustedVariance,
      item.adjustedVariance === 0 ? "Balanced" : item.adjustedVariance > 0 ? "Overage" : "Shortage",
      item.closedByName,
      item.notes ?? "",
    ]),
    [2, 3, 4, 5, 6, 7],
    moneyFormat,
  );
  if (data.closings.length)
    cash.addConditionalFormatting({
      ref: `G6:G${data.closings.length + 5}`,
      rules: [
        {
          type: "expression",
          formulae: ["G6<>0"],
          priority: 1,
          style: {
            font: { color: { argb: "FFB91C1C" }, bold: true },
            fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEE2E2" } },
          },
        },
      ],
    });
  const feedback = sheet(
    workbook,
    "Buyer Feedback",
    "Ratings out of 5 • missing ratings are shown explicitly",
    generatedAt,
    [38, 24, 22, 35],
  );
  table(
    feedback,
    "FeedbackSummary",
    ["Metric", "Value", "Unit", "Scope"],
    managementExportRows(data)
      .filter((item) => item.category === "Feedback")
      .map((item) => [item.metric, item.value, item.unit, item.date]),
    [2],
    "0.##",
  );
  table(
    feedback,
    "ProductFeedback",
    ["Product", "Average rating", "Responses", "Scale"],
    data.feedback.products.map((item) => [
      item.productName,
      item.averageRating,
      item.ratingCount,
      "Out of 5",
    ]),
    [2],
    "0.00",
    12,
  );
  table(
    feedback,
    "RiderFeedback",
    ["Rider", "Average rating", "Responses", "Scale"],
    data.feedback.riders.map((item) => [
      item.riderName,
      item.averageRating,
      item.ratingCount,
      "Out of 5",
    ]),
    [2],
    "0.00",
    16 + Math.max(data.feedback.products.length, 1),
  );
  return workbook;
}

export function downloadReportFile(content: BlobPart, mime: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
