import { createFileRoute } from "@tanstack/react-router";
import {
  BarChart3,
  Download,
  FileBarChart,
  LockKeyhole,
  LoaderCircle,
  MessageSquareText,
  Star,
} from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "@/lib/ui/toast";
import { ManagementLayout, ManagementPageHeader } from "@/components/workspaces/management-layout";
import { Button } from "@/components/ui/button";
import { WorkspaceLoadState } from "@/components/data/workspace-load-state";
import { EmptyState } from "@/components/data/empty-state";
import { useWorkspaceData } from "@/hooks/use-workspace-data";
import { getManagementReport } from "@/services/marketplace/marketplace-server-functions";
import { getManagementFeedbackSummary } from "@/services/marketplace/order-feedback-server-functions";
import { getDailyCashClosingHistory } from "@/services/accounting/daily-closing-server-functions";

export const Route = createFileRoute("/management/reports")({
  head: () => ({
    meta: [
      { title: "Reports & Analytics — Management | AgriLink" },
      {
        name: "description",
        content: "Management report and analytics interface for AgriLink.",
      },
    ],
  }),
  component: ManagementReportsPage,
});

function ManagementReportsPage() {
  const loadReport = useCallback(async () => {
    const [report, feedback, closings] = await Promise.all([
      getManagementReport(),
      getManagementFeedbackSummary(),
      getDailyCashClosingHistory(),
    ]);
    return { report, feedback, closings };
  }, []);
  const { data, loading, error, reload } = useWorkspaceData(loadReport);
  const report = data?.report;
  const feedback = data?.feedback;
  const closings = data?.closings ?? [];
  const highestAvailability = Math.max(
    ...(report?.availability ?? []).map((item) => item.value),
    1,
  );
  const [exporting, setExporting] = useState(false);
  const exportPending = useRef(false);
  async function downloadReport(format: "xlsx" | "csv") {
    if (!data || exportPending.current) return;
    exportPending.current = true;
    setExporting(true);
    const snapshot = data;
    const generatedAt = new Date();
    try {
      const { buildManagementWorkbook, managementReportCsv, downloadReportFile, reportFilename } =
        await import("@/features/management/report-export");
      if (format === "xlsx") {
        const workbook = await buildManagementWorkbook(snapshot, generatedAt);
        const bytes = await workbook.xlsx.writeBuffer();
        downloadReportFile(
          new Uint8Array(bytes).buffer,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          reportFilename(generatedAt, format),
        );
      } else {
        downloadReportFile(
          managementReportCsv(snapshot, generatedAt),
          "text/csv;charset=utf-8",
          reportFilename(generatedAt, format),
        );
      }
      toast.success("Report downloaded");
    } catch {
      toast.error("Could not export report", { description: "Please try again." });
    } finally {
      exportPending.current = false;
      setExporting(false);
    }
  }
  return (
    <ManagementLayout>
      <ManagementPageHeader
        title="Reports / Analytics"
        description="Clear organizational summaries for availability, supply, demand, receiving, sales, payments, and transactions."
      />

      <main className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8">
        <WorkspaceLoadState
          loading={loading}
          error={error}
          onRetry={() => void reload()}
          label="live report"
        />
        {!loading && !error && (
          <>
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <FileBarChart className="size-5" />
                </span>
                <h2 className="font-semibold">Report summary</h2>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button disabled={exporting || !data} onClick={() => void downloadReport("xlsx")}>
                  {exporting ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Download className="size-4" />
                  )}{" "}
                  {exporting ? "Preparing report…" : "Download Excel"}
                </Button>
                <Button
                  variant="outline"
                  disabled={exporting || !data}
                  onClick={() => void downloadReport("csv")}
                >
                  <Download className="size-4" /> Download CSV
                </Button>
              </div>
            </section>

            <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {(report?.summaries ?? []).map((report) => (
                <article
                  key={report.label}
                  className="rounded-3xl border border-border bg-card p-5 shadow-card"
                >
                  <p className="text-sm text-muted-foreground">{report.label}</p>
                  <p className="mt-3 font-display text-3xl font-semibold text-primary">
                    {report.value}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{report.detail}</p>
                </article>
              ))}
            </section>

            <section className="mt-8 overflow-hidden rounded-3xl border border-border bg-card shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
                <div>
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                    <LockKeyhole className="size-4" /> Daily cash closing
                  </p>
                  <h2 className="mt-2 text-xl font-semibold">Accounting reconciliation</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Monitoring only. Accounting counts, closes, and records audited corrections.
                  </p>
                </div>
                <span className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">
                  {closings.length} closed day{closings.length === 1 ? "" : "s"}
                </span>
              </div>
              {closings.length ? (
                <>
                  <div className="grid gap-3 px-4 pb-4 md:hidden">
                    {closings.slice(0, 10).map((item) => (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-border bg-background p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-semibold">{item.businessDate}</p>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.adjustedVariance === 0 ? "bg-primary/10 text-primary" : "bg-amber-100 text-amber-800"}`}
                          >
                            {item.adjustedVariance === 0
                              ? "Balanced"
                              : item.adjustedVariance > 0
                                ? "Overage"
                                : "Shortage"}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                          <ReportCash label="Gross sales" value={item.grossSales} />
                          <ReportCash label="Service fee" value={item.serviceFeeIncome} />
                          <ReportCash label="Expected" value={item.adjustedExpectedCash} />
                          <ReportCash label="Actual" value={item.actualCash} />
                        </div>
                        {item.pendingCod > 0 ? (
                          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                            Pending COD: ₱{item.pendingCod.toFixed(2)}
                          </p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Date</th>
                          <th className="px-5 py-3">Gross sales</th>
                          <th className="px-5 py-3">Service fee</th>
                          <th className="px-5 py-3">Pending COD</th>
                          <th className="px-5 py-3">Expected / actual</th>
                          <th className="px-5 py-3">Variance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {closings.slice(0, 10).map((item) => (
                          <tr key={item.id}>
                            <td className="px-5 py-4 font-medium">{item.businessDate}</td>
                            <td className="px-5 py-4">₱{item.grossSales.toFixed(2)}</td>
                            <td className="px-5 py-4">₱{item.serviceFeeIncome.toFixed(2)}</td>
                            <td className="px-5 py-4">₱{item.pendingCod.toFixed(2)}</td>
                            <td className="px-5 py-4">
                              ₱{item.adjustedExpectedCash.toFixed(2)} / ₱
                              {item.actualCash.toFixed(2)}
                            </td>
                            <td
                              className={`px-5 py-4 font-semibold ${item.adjustedVariance === 0 ? "text-primary" : "text-amber-700"}`}
                            >
                              ₱{item.adjustedVariance.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon={LockKeyhole}
                  title="No closed day yet"
                  description="Accounting's first verified closing will appear here for Management monitoring."
                />
              )}
            </section>

            <section className="mt-8 rounded-3xl border border-border bg-card p-6 shadow-card">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                  <BarChart3 className="size-5" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold">Product availability by classification</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Classified stock after buyer reservations is shown separately for every product
                    classification.
                  </p>
                </div>
              </div>

              <div className="mt-8 space-y-5">
                {(report?.availability ?? []).map((item) => (
                  <div key={item.label}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <p className="font-medium">{item.label}</p>
                      <p className="text-muted-foreground">{item.value} kg</p>
                    </div>
                    <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.round((item.value / highestAvailability) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="mt-8 rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                    <MessageSquareText className="size-4" /> Buyer feedback
                  </p>
                  <h2 className="mt-2 text-xl font-semibold">Completed-order ratings</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Product quality, PROCY service, and Rider performance from fulfilled orders.
                  </p>
                </div>
                <span className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">
                  {feedback?.totals.feedbackCount ?? 0} response
                  {(feedback?.totals.feedbackCount ?? 0) === 1 ? "" : "s"}
                </span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Product quality", feedback?.totals.averageProduct],
                  ["PROCY service", feedback?.totals.averageService],
                  ["Rider service", feedback?.totals.averageRider],
                  ["Low-rating orders", feedback?.totals.lowRatingCount ?? 0],
                ].map(([label, value]) => (
                  <article key={label} className="rounded-2xl border border-border bg-muted/25 p-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {label}
                    </p>
                    <p className="mt-2 flex items-center gap-2 text-2xl font-semibold">
                      {label === "Low-rating orders"
                        ? String(value)
                        : value === null || value === undefined
                          ? "—"
                          : `${Number(value).toFixed(1)} / 5`}
                      {label !== "Low-rating orders" && value !== null && value !== undefined ? (
                        <Star className="size-5 fill-amber-400 text-amber-400" />
                      ) : null}
                    </p>
                  </article>
                ))}
              </div>

              <div className="mt-6 grid gap-5 lg:grid-cols-2">
                <RatingSummary
                  title="Product rating summary"
                  empty="No product ratings yet."
                  rows={(feedback?.products ?? []).slice(0, 8).map((product) => ({
                    id: product.productId,
                    label: product.productName,
                    average: product.averageRating,
                    count: product.ratingCount,
                  }))}
                />
                <RatingSummary
                  title="Rider performance"
                  empty="No Rider ratings yet."
                  rows={(feedback?.riders ?? []).slice(0, 8).map((rider) => ({
                    id: rider.riderId,
                    label: rider.riderName,
                    average: rider.averageRating,
                    count: rider.ratingCount,
                  }))}
                />
              </div>

              <div className="mt-6 overflow-hidden rounded-2xl border border-border">
                <div className="border-b border-border px-4 py-3">
                  <h3 className="font-semibold">Recent Buyer feedback</h3>
                </div>
                <div className="divide-y divide-border">
                  {(feedback?.recent ?? []).map((item) => (
                    <article key={item.id} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{item.orderNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.buyerName} · {new Date(item.updatedAt).toLocaleString("en-PH")}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs">
                          <RatingBadge
                            label="Products"
                            value={item.productAverage?.toFixed(1) ?? "—"}
                          />
                          <RatingBadge label="Service" value={String(item.serviceRating)} />
                          {item.riderRating !== null ? (
                            <RatingBadge label="Rider" value={String(item.riderRating)} />
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {item.products
                          .map((product) => `${product.productName} (${product.rating}★)`)
                          .join(" · ")}
                      </p>
                      {item.comment ? (
                        <p className="mt-3 text-sm leading-relaxed">“{item.comment}”</p>
                      ) : null}
                    </article>
                  ))}
                  {!feedback?.recent.length ? (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      Buyer feedback will appear here after completed orders are rated.
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </ManagementLayout>
  );
}

function RatingSummary({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: Array<{ id: string; label: string; average: number; count: number }>;
}) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-3 space-y-2">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-3 rounded-xl bg-muted/35 px-3 py-2.5 text-sm"
          >
            <span className="min-w-0 truncate font-medium">{row.label}</span>
            <span className="shrink-0 text-muted-foreground">
              {row.average.toFixed(1)} ★ · {row.count}
            </span>
          </div>
        ))}
        {!rows.length ? (
          <p className="py-5 text-center text-sm text-muted-foreground">{empty}</p>
        ) : null}
      </div>
    </div>
  );
}

function RatingBadge({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">
      {label} {value} ★
    </span>
  );
}

function ReportCash({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-semibold">₱{value.toFixed(2)}</p>
    </div>
  );
}
