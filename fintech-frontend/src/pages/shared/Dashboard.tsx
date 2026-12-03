import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { dt, inr } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DailyBars,
  EmptyRow,
  ErrorBox,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

function AdminCharts({ data }: { data: any }) {
  const t = data?.totals ?? {};
  const total = Number(t.total ?? 0);
  const success = Number(t.success ?? 0);
  const failed = Number(t.failed ?? 0);
  const max = Math.max(1, ...(data?.activity ?? []).map((x: any) => x.count));
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Success vs Failed</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center gap-8">
          <div
            className="h-40 w-40 rounded-full"
            style={{
              background: `conic-gradient(hsl(152 62% 28%) 0 ${(success / Math.max(1, total)) * 100}%, hsl(0 70% 45%) 0 100%)`,
            }}
          />
          <div className="space-y-3 text-sm">
            <p>
              <span className="mr-2 inline-block h-3 w-3 rounded-full bg-[hsl(152,62%,28%)]" />
              Success: <b>{success}</b> (
              {total ? ((success / total) * 100).toFixed(1) : 0}%)
            </p>
            <p>
              <span className="mr-2 inline-block h-3 w-3 rounded-full bg-destructive" />
              Failed: <b>{failed}</b> (
              {total ? ((failed / total) * 100).toFixed(1) : 0}%)
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Transaction activity</CardTitle>
          <p className="text-sm font-normal text-muted-foreground">
            Transactions per 2-hour interval today
          </p>
        </CardHeader>
        <CardContent>
          <p className="mb-2 text-xs text-muted-foreground">
            Y-axis: transaction count
          </p>
          <div className="flex h-44 items-end justify-around gap-3 border-b border-l px-4 pb-1">
            {(data?.activity ?? []).map((x: any) => {
              const density = x.count / max;
              return (
                <div
                  key={x.time}
                  className="group flex h-full w-7 flex-none items-end"
                  title={`${new Date(x.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}: ${x.count}`}
                >
                  <div
                    className="w-full rounded-t"
                    style={{
                      height: `${Math.max(4, density * 100)}%`,
                      backgroundColor: `hsl(152 62% ${82 - density * 52}%)`,
                    }}
                  />
                </div>
              );
            })}
            {!(data?.activity ?? []).length && (
              <p className="m-auto text-sm text-muted-foreground">
                No activity today
              </p>
            )}
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            X-axis: time (2-hour intervals)
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function Dashboard({ scope }: { scope: "admin" | "merchant" }) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [scope, "dashboard"],
    queryFn: async () => (await api.get(`/${scope}/dashboard`)).data,
    refetchInterval: scope === "admin" ? 30000 : undefined,
  });
  const t = data?.totals;
  const admin = scope === "admin";

  const stats = [
    { label: "Current balance", value: isLoading ? "…" : inr(t?.currentBalance) },
    {
      label: "Today's collection",
      value: isLoading
        ? "…"
        : inr(admin
          ? t?.collected
          : t?.todayCollected ?? t?.collected),
    },
    { label: "Average collected", value: isLoading ? "…" : inr(t?.averageCollected) },
    { label: "Net charges", value: isLoading ? "…" : inr(t?.netCharges) },
    { label: "Successful transactions", value: isLoading ? "…" : t?.success },
    { label: "Failed transactions", value: isLoading ? "…" : t?.failed },
    { label: "Total transactions", value: isLoading ? "…" : t?.total },
    { label: "Success rate", value: isLoading ? "…" : `${t?.successRate ?? 0}%` },
  ];

  const showAmounts = !admin;
  const recentCols = admin ? 5 : 6;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          admin
            ? "Today's activity across all merchants"
            : "Your collections at a glance"
        }
        actions={
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />
      {error && <ErrorBox message="Could not load the dashboard." />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} label={s.label} value={s.value} />
        ))}
      </div>
      <AdminCharts data={data} />

      {!admin && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Collected per day, last 30 days</CardTitle>
          </CardHeader>
          <CardContent>
            <DailyBars data={data?.daily ?? []} />
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Recent activity</CardTitle>
          {!admin && (
            <Link
              className="text-sm font-medium text-primary hover:underline"
              to={`/${scope}/transactions`}
            >
              View all
            </Link>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Transaction ID</TableHead>
                {admin && <TableHead>Merchant</TableHead>}
                <TableHead>Amount</TableHead>
                {showAmounts && <TableHead>Fees</TableHead>}
                {showAmounts && <TableHead>Final amount</TableHead>}
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.recent ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">
                    {r.publicId}
                  </TableCell>
                  {admin && <TableCell>{r.merchant?.name}</TableCell>}
                  <TableCell className="font-medium">{inr(r.amount)}</TableCell>
                  {showAmounts && (
                    <>
                      <TableCell className="font-medium text-red-600">
                        {inr(r.fees)}
                      </TableCell>
                      <TableCell className="font-medium text-green-600">
                        {inr(Number(r.amount) - Number(r.fees))}
                      </TableCell>
                    </>
                  )}
                  <TableCell>{dt(r.paidAt)}</TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                </TableRow>
              ))}
              {!data?.recent?.length && (
                <EmptyRow
                  cols={recentCols}
                  loading={isLoading}
                  text="No transactions yet"
                />
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
