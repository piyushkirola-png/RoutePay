import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  EmptyRow,
  ErrorBox,
  Field,
  PageHeader,
  StatusBadge,
} from "@/components/common";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const inr = (v: any) =>
  v === null || v === undefined || v === ""
    ? "—"
    : `₹${Number(v).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

function rangeLabel(rate: any) {
  const lo = inr(rate.minimumAmount);
  const hi = rate.maximumAmount == null ? "∞" : inr(rate.maximumAmount);
  return `${lo} – ${hi}`;
}

/* ---------- Rate (slab) create/edit dialog ---------- */
function RateDialog({
  merchant,
  rate,
  onClose,
}: {
  merchant: any;
  rate?: any | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rateType, setRateType] = useState(rate?.rateType ?? "PERCENTAGE");
  const [rateValue, setRateValue] = useState(String(rate?.rateValue ?? ""));
  const [minimumAmount, setMinimumAmount] = useState(
    String(rate?.minimumAmount ?? 0),
  );
  const [maximumAmount, setMaximumAmount] = useState(
    rate?.maximumAmount == null ? "" : String(rate.maximumAmount),
  );
  const [taxRate, setTaxRate] = useState(String(rate?.taxRate ?? 0));
  const [description, setDescription] = useState(rate?.description ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        rateType,
        rateValue: Number(rateValue),
        minimumAmount: Number(minimumAmount || 0),
        maximumAmount: maximumAmount === "" ? undefined : Number(maximumAmount),
        taxRate: Number(taxRate || 0),
        description,
      };
      return rate
        ? api.put(`/admin/merchant-rates/rate/${rate.id}`, payload)
        : api.post(`/admin/merchant-rates/${merchant.id}`, payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "merchant-rates"] });
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {rate ? "Edit" : "Add"} rate slab for {merchant.name}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Rate type">
              <Select
                value={rateType}
                onChange={(e) => setRateType(e.target.value)}
              >
                <option value="PERCENTAGE">Percentage</option>
                <option value="FIXED">Fixed fee (₹)</option>
              </Select>
            </Field>
            <Field
              label={
                rateType === "PERCENTAGE"
                  ? "Rate (%)"
                  : "Fee per transaction (₹)"
              }
            >
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={rateValue}
                onChange={(e) => setRateValue(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Minimum amount (₹)">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={minimumAmount}
                onChange={(e) => setMinimumAmount(e.target.value)}
              />
            </Field>
            <Field label="Maximum amount (₹)">
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={maximumAmount}
                onChange={(e) => setMaximumAmount(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tax (%)">
              <Input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
              />
            </Field>
            <Field label="Internal note">
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              save.isPending ||
              !Number(rateValue) ||
              Number(minimumAmount || 0) < 0 ||
              (maximumAmount !== "" &&
                Number(maximumAmount) < Number(minimumAmount || 0))
            }
            onClick={() => save.mutate()}
          >
            Save slab
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddRateDialog({
  onPick,
  onClose,
}: {
  onPick: (m: any) => void;
  onClose: () => void;
}) {
  const [merchantId, setMerchantId] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "merchant-options"],
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { pageSize: 100 } })).data
        .items,
  });
  const merchants: any[] = data ?? [];
  const chosen = merchants.find((m) => m.id === merchantId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add rate slab</DialogTitle>
        </DialogHeader>
        <Field label="Merchant" hint="Pick a merchant to add a commercial slab.">
          <Select
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
          >
            <option value="">
              {isLoading ? "Loading…" : "Choose a merchant"}
            </option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.code})
              </option>
            ))}
          </Select>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!merchantId} onClick={() => chosen && onPick(chosen)}>
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteRateDialog({
  merchant,
  rate,
  onClose,
}: {
  merchant: any;
  rate: any;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const del = useMutation({
    mutationFn: () => api.delete(`/admin/merchant-rates/rate/${rate.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "merchant-rates"] });
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete rate slab?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          This will permanently delete the slab{" "}
          <span className="font-medium text-foreground">
            {rangeLabel(rate)}
          </span>{" "}
          for <span className="font-medium text-foreground">{merchant.name}</span>.
          Payment links for amounts in this range will fail until a new slab
          covers it.
        </p>
        {error && <ErrorBox message={error} />}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={del.isPending}
            onClick={() => del.mutate()}
          >
            Delete slab
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MerchantRates() {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ merchant: any; rate?: any } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<{ merchant: any; rate: any } | null>(
    null,
  );

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "merchant-rates"],
    queryFn: async () =>
      (await api.get("/admin/merchant-rates", { params: { pageSize: 100 } }))
        .data,
  });

  return (
    <>
      <PageHeader
        title="Merchant rates"
        description="Rate slabs per merchant. A slab must cover a transaction amount for a payment link to be created."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add rate slab
          </Button>
        }
      />
      <Card className="overflow-hidden">
        {error && (
          <div className="p-4">
            <ErrorBox message="Could not load merchant rates." />
          </div>
        )}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Merchant</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Amount range</TableHead>
                <TableHead>Rate type</TableHead>
                <TableHead>Rate</TableHead>
                <TableHead>Tax</TableHead>
                <TableHead>Note</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((rate: any) => {
                const m = rate.merchant;
                return (
                  <TableRow key={rate.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell className="font-mono text-xs">{m.code}</TableCell>
                    <TableCell>
                      <StatusBadge status={m.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {rangeLabel(rate)}
                    </TableCell>
                    <TableCell>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs">
                        {rate.rateType === "PERCENTAGE" ? "Percentage" : "Fixed"}
                      </span>
                    </TableCell>
                    <TableCell>
                      {rate.rateType === "PERCENTAGE"
                        ? `${rate.rateValue}%`
                        : inr(rate.rateValue)}
                    </TableCell>
                    <TableCell>
                      {Number(rate.taxRate ?? 0) ? `${rate.taxRate}%` : "—"}
                    </TableCell>
                    <TableCell className="max-w-64 truncate">
                      {rate.description ?? "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditing({ merchant: m, rate })}
                        >
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label="Delete slab"
                          onClick={() => setDeleting({ merchant: m, rate })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!data?.items?.length && (
                <EmptyRow cols={9} loading={isLoading} text="No rate slabs yet" />
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {adding && (
        <AddRateDialog
          onClose={() => setAdding(false)}
          onPick={(m) => {
            setAdding(false);
            setEditing({ merchant: m });
          }}
        />
      )}
      {editing && (
        <RateDialog
          merchant={editing.merchant}
          rate={editing.rate}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DeleteRateDialog
          merchant={deleting.merchant}
          rate={deleting.rate}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}