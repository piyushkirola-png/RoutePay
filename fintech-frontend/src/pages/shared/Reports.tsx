import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api, download } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DailyBars, EmptyRow, PageHeader, StatCard } from "@/components/common";

export default function Reports({ scope }: { scope: "admin" | "merchant" }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [merchant, setMerchant] = useState("");
  const [status, setStatus] = useState("");
  const admin = scope === "admin";
  const params = {
    from: from || undefined,
    to: to || undefined,
    merchantId: admin ? merchant || undefined : undefined,
  };

  const { data, isLoading } = useQuery({
    queryKey: [scope, "report", params],
    queryFn: async () =>
      (await api.get(`/${scope}/reports/summary`, { params })).data,
  });
  const merchants = useQuery({
    queryKey: ["admin", "merchant-options"],
    enabled: admin,
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { pageSize: 100 } })).data
        .items,
  });
  const t = data?.totals;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Collections and transaction counts by date. Leave dates empty for the last 30 days."
        actions={
          <>
            <Select
              className="w-40"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Export status"
            >
              <option value="">Export: all</option>
              <option value="SUCCESS">Export: successful</option>
              <option value="FAILED">Export: failed</option>
            </Select>
            <Button
              onClick={() =>
                download(
                  `/${scope}/reports/export`,
                  { ...params, status: status || undefined },
                  "transactions.csv",
                )
              }
            >
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Input
          type="date"
          aria-label="From date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          type="date"
          aria-label="To date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        {admin && (
          <Select
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
          >
            <option value="">All merchants</option>
            {(merchants.data ?? []).map((m: any) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total collected"
          value={isLoading ? "…" : inr(t?.collected)}
        />
        <StatCard label="Transactions" value={isLoading ? "…" : t?.total} />
        <StatCard label="Successful" value={isLoading ? "…" : t?.success} />
        <StatCard label="Failed" value={isLoading ? "…" : t?.failed} />
      </div>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Collected per day</CardTitle>
        </CardHeader>
        <CardContent>
          <DailyBars data={data?.daily ?? []} />
        </CardContent>
      </Card>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Date-wise report</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Transactions</TableHead>
                <TableHead>Successful</TableHead>
                <TableHead>Failed</TableHead>
                <TableHead>Collected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.daily ?? [])
                .slice()
                .reverse()
                .map((d: any) => (
                  <TableRow key={d.date}>
                    <TableCell>{d.date}</TableCell>
                    <TableCell>{d.count}</TableCell>
                    <TableCell>{d.success}</TableCell>
                    <TableCell>{d.failed}</TableCell>
                    <TableCell className="font-medium">
                      {inr(d.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              {!data?.daily?.length && (
                <EmptyRow
                  cols={5}
                  loading={isLoading}
                  text="No transactions in this period"
                />
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {admin && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Merchant-wise report</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Merchant</TableHead>
                  <TableHead>Transactions</TableHead>
                  <TableHead>Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.byMerchant ?? []).map((m: any) => (
                  <TableRow key={m.merchantId}>
                    <TableCell>{m.name}</TableCell>
                    <TableCell>{m.count}</TableCell>
                    <TableCell className="font-medium">
                      {inr(m.amount)}
                    </TableCell>
                  </TableRow>
                ))}
                {!data?.byMerchant?.length && (
                  <EmptyRow
                    cols={3}
                    loading={isLoading}
                    text="No merchant activity in this period"
                  />
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
