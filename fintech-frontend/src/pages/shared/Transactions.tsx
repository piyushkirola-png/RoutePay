import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { dt, inr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  EmptyRow,
  ErrorBox,
  Pager,
  PageHeader,
  StatusBadge,
  useDebounced,
} from "@/components/common";
import { Eye, Filter, RefreshCw } from "lucide-react";

const PAGE = 20;
const channelLabel = (c?: string) =>
  c === "SMS" ? "SMS" : c === "EMAIL" ? "Email" : "-";

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children ?? "-"}</span>
    </div>
  );
}

function Detail({
  scope,
  id,
  onClose,
}: {
  scope: "admin" | "merchant";
  id: string;
  onClose: () => void;
}) {
  const { data } = useQuery({
    queryKey: [scope, "txn", id],
    queryFn: async () => (await api.get(`/${scope}/transactions/${id}`)).data,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Transaction details</DialogTitle>
        </DialogHeader>
        {!data ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        ) : (
          <div className="grid gap-x-8 gap-y-0 sm:grid-cols-2">
            <div>
              <Row label="Transaction ID">
                <span className="font-mono text-xs">{data.publicId}</span>
              </Row>
              <Row label="Merchant">{data.merchant?.name}</Row>
              <Row label="Amount">{inr(data.amount)}</Row>
              <Row label="Status">
                <StatusBadge status={data.status} />
              </Row>
              <Row label="Receiving UPI ID">{data.paymentSource?.vpa}</Row>
            </div>
            <div>
              <Row label="Payer name">{data.payerName}</Row>
              <Row label="Payer UPI ID">{data.payerVpa}</Row>
              <Row label="UPI reference">{data.upiRef}</Row>
              <Row label="Merchant QR">{data.merchantQr?.name}</Row>
              <Row label="Paid at">{dt(data.paidAt)}</Row>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Transactions({
  scope,
  merchantId,
}: {
  scope: "admin" | "merchant";
  merchantId?: string;
}) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [merchant, setMerchant] = useState("");
  const [qrId, setQrId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q);
  const admin = scope === "admin";
  const mid = merchantId ?? merchant;
  const params = {
    page,
    pageSize: PAGE,
    q: dq || undefined,
    status: status || undefined,
    from: from || undefined,
    to: to || undefined,
    merchantId: admin ? mid || undefined : undefined,
    qrId: qrId || undefined,
    sourceId: sourceId || undefined,
    minAmount: minAmount || undefined,
    maxAmount: maxAmount || undefined,
  };

  const { data, isLoading, isRefetching, error, refetch } = useQuery({
    queryKey: [scope, "txns", params],
    queryFn: async () =>
      (await api.get(`/${scope}/transactions`, { params })).data,
  });
  const merchants = useQuery({
    queryKey: ["admin", "merchant-options"],
    enabled: admin && !merchantId,
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { pageSize: 100 } })).data
        .items,
  });
  const qrs = useQuery({
    queryKey: ["admin", "qr-options"],
    enabled: admin,
    queryFn: async () =>
      (await api.get("/admin/qrs", { params: { pageSize: 100 } })).data.items,
  });
  const sources = useQuery({
    queryKey: ["admin", "sources"],
    enabled: admin,
    queryFn: async () => (await api.get("/admin/payment-sources")).data,
  });
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <>
      {!merchantId && (
        <PageHeader
          title={admin ? "All transactions" : "All transactions"}
          description={
            admin
              ? "Every payment recorded across merchants"
              : "Payments received on your QR codes"
          }
          actions={
            <>
              <Button variant="outline" onClick={() => setFiltersOpen(true)}>
                <Filter className="h-4 w-4" /> Filter
              </Button>
              <Button
                variant="outline"
                onClick={() => refetch()}
                disabled={isRefetching}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
            </>
          }
        />
      )}
      <Card className="overflow-hidden">
        <div className="flex gap-2 border-b p-3 sm:hidden">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setFiltersOpen(true)}
          >
            <Filter className="h-4 w-4" /> Filter
          </Button>
          <Button
            variant="outline"
            onClick={() => refetch()}
            disabled={isRefetching}
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
        <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Filter transactions</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  value={status}
                  onChange={(e) => reset(setStatus)(e.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="SUCCESS">Success</option>
                  <option value="FAILED">Failed</option>
                </Select>
                {admin && !merchantId && (
                  <Select
                    value={merchant}
                    onChange={(e) => reset(setMerchant)(e.target.value)}
                  >
                    <option value="">All merchants</option>
                    {(merchants.data ?? []).map((m: any) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                )}
                {admin && (
                  <Select
                    value={qrId}
                    onChange={(e) => reset(setQrId)(e.target.value)}
                  >
                    <option value="">All QR codes</option>
                    {(qrs.data ?? []).map((x: any) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {admin && (
                  <Select
                    value={sourceId}
                    onChange={(e) => reset(setSourceId)(e.target.value)}
                  >
                    <option value="">All sources</option>
                    {(sources.data ?? []).map((x: any) => (
                      <option key={x.id} value={x.id}>
                        {x.vpa}
                      </option>
                    ))}
                  </Select>
                )}
                <Input
                  placeholder="Transaction ID"
                  value={q}
                  onChange={(e) => reset(setQ)(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Input
                  type="number"
                  placeholder="Minimum amount"
                  value={minAmount}
                  onChange={(e) => reset(setMinAmount)(e.target.value)}
                />
                <Input
                  type="number"
                  placeholder="Maximum amount"
                  value={maxAmount}
                  onChange={(e) => reset(setMaxAmount)(e.target.value)}
                />
                <Input
                  type="date"
                  aria-label="From date"
                  value={from}
                  onChange={(e) => reset(setFrom)(e.target.value)}
                />
                <Input
                  type="date"
                  aria-label="To date"
                  value={to}
                  onChange={(e) => reset(setTo)(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-between">
              <Button
                variant="outline"
                onClick={() => {
                  setQ("");
                  setStatus("");
                  setFrom("");
                  setTo("");
                  setMerchant("");
                  setQrId("");
                  setSourceId("");
                  setMinAmount("");
                  setMaxAmount("");
                  setPage(1);
                }}
              >
                Clear all
              </Button>
              <Button
                onClick={() => {
                  setPage(1);
                  setFiltersOpen(false);
                }}
              >
                Apply filters
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        {error && (
          <div className="p-3">
            <ErrorBox message="Could not load transactions." />
          </div>
        )}
        <div className="table-scroll">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Transaction ID</TableHead>
                {admin && <TableHead>Merchant</TableHead>}
                <TableHead>Requested amount</TableHead>
                <TableHead>Fees</TableHead>
                <TableHead>Final amount</TableHead>
                <TableHead>UPI reference</TableHead>
                <TableHead>QR</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Source</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((t: any) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">
                    {t.publicId}
                  </TableCell>
                  {admin && <TableCell>{t.merchant?.name}</TableCell>}
                  <TableCell className="font-medium">
                    {inr(t.requestedAmount)}
                  </TableCell>
                  <TableCell className="font-medium text-red-600">
                    {inr(t.fees)}
                  </TableCell>
                  <TableCell className="font-medium text-green-600">
                    {inr(t.finalAmount)}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {t.upiRef ?? "-"}
                  </TableCell>
                  <TableCell>{t.merchantQr?.name ?? "-"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {dt(t.paidAt)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={t.status} />
                  </TableCell>
                  <TableCell>{channelLabel(t.firstChannel)}</TableCell>
                  <TableCell>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="View transaction details"
                      onClick={() => setOpen(t.id)}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!data?.items?.length && (
                <EmptyRow
                  cols={admin ? 11 : 10}
                  loading={isLoading}
                  text="No transactions match these filters"
                />
              )}
            </TableBody>
          </Table>
        </div>
        <Pager
          page={page}
          pageSize={PAGE}
          total={data?.total ?? 0}
          onPage={setPage}
        />
      </Card>
      {open && <Detail scope={scope} id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
