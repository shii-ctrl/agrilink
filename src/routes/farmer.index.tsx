import { createFileRoute, Link } from "@tanstack/react-router";
import { PackageCheck, PiggyBank, WalletCards } from "lucide-react";
import { useCallback, useMemo } from "react";
import { FarmerLayout, FarmerPageHeader } from "@/components/workspaces/farmer-layout";
import { Button } from "@/components/ui/button";
import { WorkspaceLoadState } from "@/components/data/workspace-load-state";
import { useWorkspaceData } from "@/hooks/use-workspace-data";
import { getFarmerProductStatuses } from "@/services/operations/receiving-server-functions";
import { getFarmerSettlementWorkspace } from "@/services/settlements/farmer-settlement-server-functions";
import { settlementMoney } from "@/features/settlements/policy";
export const Route = createFileRoute("/farmer/")({ component: FarmerDashboard });
const emptyStatuses: Awaited<ReturnType<typeof getFarmerProductStatuses>> = [];
function FarmerDashboard() {
  const request = useCallback(async () => {
    const [statuses, settlement] = await Promise.all([
      getFarmerProductStatuses(),
      getFarmerSettlementWorkspace(),
    ]);
    return { statuses, settlement };
  }, []);
  const { data, loading, error, reload } = useWorkspaceData(request);
  const statuses = data?.statuses ?? emptyStatuses;
  const availableKg = useMemo(
    () => statuses.reduce((sum, item) => sum + item.availableKg, 0),
    [statuses],
  );
  const listedCount = statuses.filter((item) => item.status.startsWith("Listed")).length;
  return (
    <FarmerLayout>
      <FarmerPageHeader
        title="Farmer Dashboard"
        description="Check your deliveries, money ready to collect, and farming costs in one place."
      />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
        <WorkspaceLoadState
          loading={loading}
          error={error}
          onRetry={() => void reload()}
          label="farmer dashboard"
        />
        {!loading && !error && (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <Tile
                icon={PackageCheck}
                title="Receiving History"
                action="View Receiving History"
                text={`${availableKg} kg of your classified product stock is currently available.`}
                to="/farmer/receiving"
              />
              <Tile
                icon={WalletCards}
                title="Money ready to collect"
                action="View Earnings"
                text={`${settlementMoney(data?.settlement.availableTotal ?? 0)} ready from Accounting. ${settlementMoney(data?.settlement.summary.awaitingPayment ?? 0)} still awaits buyer payment.`}
                to="/farmer/earnings"
              />
              <Tile
                icon={PiggyBank}
                title="My IPON savings"
                action="View IPON"
                text={`${settlementMoney(data?.settlement.iponBalance ?? 0)} is currently saved for your December release.`}
                to="/farmer/earnings"
              />
            </section>
            <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">Costs &amp; Profit</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Planting expenses and sales performance.
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {statuses.length
                    ? `${listedCount} of ${statuses.length} product records listed for buyers.`
                    : "No receiving records yet."}
                </p>
              </div>
              <Button asChild variant="outline" className="w-full shrink-0 sm:w-auto">
                <Link to="/farmer/plantings">View Costs &amp; Profit</Link>
              </Button>
            </section>
          </>
        )}
      </main>
    </FarmerLayout>
  );
}
function Tile({
  icon: Icon,
  title,
  text,
  action,
  to,
}: {
  icon: typeof PackageCheck;
  title: string;
  text: string;
  action: string;
  to: "/farmer/receiving" | "/farmer/earnings";
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" />
        </span>
        <h2 className="text-lg font-semibold">{title}</h2>
      </div>
      <p className="mt-3 mb-4 flex-1 text-sm text-muted-foreground">{text}</p>
      <Button asChild variant="outline" className="w-full">
        <Link to={to}>{action}</Link>
      </Button>
    </article>
  );
}
