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

function RateDialog({
  merchant,
  onClose,
}: {
  merchant: any;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rateType, setRateType] = useState(
    merchant.rate?.rateType ?? "PERCENTAGE",
  );
  const [rateValue, setRateValue] = useState(
    String(merchant.rate?.rateValue ?? ""),
  );
  const [description, setDescription] = useState(
    merchant.rate?.description ?? "",
  );
  const [minimumAmount, setMinimumAmount] = useState(String(merchant.rate?.minimumAmount ?? 0));
  const [maximumAmount, setMaximumAmount] = useState(String(merchant.rate?.maximumAmount ?? ""));
  const [taxRate, setTaxRate] = useState(String(merchant.rate?.taxRate ?? 0));
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api.put(`/admin/merchant-rates/${merchant.id}`, {
        rateType,
        rateValue: Number(rateValue),
        minimumAmount: Number(minimumAmount || 0),
        maximumAmount: maximumAmount ? Number(maximumAmount) : undefined,
        taxRate: Number(taxRate || 0),
        description,
      }),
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
            {merchant.rate ? "Edit" : "Set"} rate for {merchant.name}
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
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Minimum amount (₹)"><Input type="number" min="0" step="0.01" value={minimumAmount} onChange={(e) => setMinimumAmount(e.target.value)} /></Field>
            <Field label="Maximum amount (₹)" hint="Leave empty for no limit"><Input type="number" min="0.01" step="0.01" value={maximumAmount} onChange={(e) => setMaximumAmount(e.target.value)} /></Field>
            <Field label="Tax (%)"><Input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>
          </div>
          <Field label="Internal note (optional)">
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={save.isPending || !Number(rateValue) || Number(minimumAmount || 0) < 0 || (maximumAmount !== '' && Number(maximumAmount) < Number(minimumAmount || 0))}
            onClick={() => save.mutate()}
          >
            Save rate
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
  const [error, setError] = useState("");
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
          <DialogTitle>Add merchant rate</DialogTitle>
        </DialogHeader>
        <Field
          label="Merchant"
          hint="Pick a merchant to set its commercial rate."
        >
          <Select
            value={merchantId}
            onChange={(e) => {
              setMerchantId(e.target.value);
              setError("");
            }}
          >
            <option value="">
              {isLoading ? "Loading…" : "Choose a merchant"}
            </option>
            {merchants.map((m: any) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.code})
              </option>
            ))}
          </Select>
        </Field>
        {error && <ErrorBox message={error} />}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!merchantId}
            onClick={() => {
              if (chosen) onPick(chosen);
              else setError("Choose a merchant");
            }}
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MerchantRates() {
  const [editing, setEditing] = useState<any>(null);
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "merchant-rates"],
    queryFn: async () =>
      (await api.get("/admin/merchant-rates", { params: { pageSize: 100 } }))
        .data,
  });
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/merchant-rates/${id}`),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["admin", "merchant-rates"] }),
  });

  return (
    <>
      <PageHeader
        title="Merchant rates"
        description="Commercial rates are managed by administrators only."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add merchant rate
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
                <TableHead>Current rate</TableHead>
                <TableHead>Min amount</TableHead>
                <TableHead>Max amount</TableHead>
                <TableHead>Tax</TableHead>
                <TableHead>Note</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((rate: any) => {
                const m = { ...rate.merchant, rate };
                return <TableRow key={rate.id}>
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell className="font-mono text-xs">{m.code}</TableCell>
                  <TableCell>
                    <StatusBadge status={m.status} />
                  </TableCell>
                  <TableCell>{Number(rate.minimumAmount ?? 0) ? `₹${rate.minimumAmount}` : '—'}</TableCell>
                  <TableCell>{rate.maximumAmount ? `₹${rate.maximumAmount}` : 'No limit'}</TableCell>
                  <TableCell>{Number(rate.taxRate ?? 0) ? `${rate.taxRate}%` : '—'}</TableCell>
                  <TableCell>
                    {m.rate ? (
                      `${m.rate.rateValue}${m.rate.rateType === "PERCENTAGE" ? "%" : " ₹ fixed"}`
                    ) : (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-64 truncate">
                    {m.rate?.description ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(m)}
                      >
                        <Pencil className="h-4 w-4" />{" "}
                        {m.rate ? "Edit" : "Set rate"}
                      </Button>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label="Delete rate"
                        disabled={!m.rate || del.isPending}
                        onClick={() => {
                          if (confirm(`Delete the rate for ${m.name}?`))
                            del.mutate(m.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>;
              })}
              {!data?.items?.length && (
                <EmptyRow
                  cols={9}
                  loading={isLoading}
                  text="No merchants yet"
                />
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
            setEditing(m);
          }}
        />
      )}
      {editing && (
        <RateDialog merchant={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
