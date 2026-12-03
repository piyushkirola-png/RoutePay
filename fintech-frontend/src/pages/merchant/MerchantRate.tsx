import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { EmptyRow, ErrorBox, PageHeader } from "@/components/common";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";

const inr = (v: any) =>
  `₹${Number(v).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function MerchantRate() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["merchant", "rate"],
    queryFn: async () => (await api.get("/merchant/rate/me")).data,
  });
  const items: any[] = data?.items ?? [];
  return (
    <>
      <PageHeader
        title="Your rates"
        description="Your fee depends on the payment amount. These terms are set by RoutePay administration."
      />
      <Card className="max-w-3xl overflow-hidden">
        {error && (
          <div className="p-4">
            <ErrorBox message="Could not load your rates." />
          </div>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Payment amount</TableHead>
              <TableHead>Fee type</TableHead>
              <TableHead>Fee</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead>Note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">
                  {inr(r.minimumAmount)} –{" "}
                  {r.maximumAmount == null ? "no limit" : inr(r.maximumAmount)}
                </TableCell>
                <TableCell>
                  {r.rateType === "PERCENTAGE" ? "Percentage" : "Fixed"}
                </TableCell>
                <TableCell className="font-medium">
                  {r.rateType === "PERCENTAGE"
                    ? `${r.rateValue}%`
                    : inr(r.rateValue)}
                </TableCell>
                <TableCell>
                  {Number(r.taxRate ?? 0) ? `${r.taxRate}%` : "—"}
                </TableCell>
                <TableCell>{r.description ?? "—"}</TableCell>
              </TableRow>
            ))}
            {!items.length && (
              <EmptyRow
                cols={5}
                loading={isLoading}
                text="Your rates have not been configured yet. Please contact RoutePay support."
              />
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}