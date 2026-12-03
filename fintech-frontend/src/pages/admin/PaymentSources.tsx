import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  Field,
  PageHeader,
  StatusBadge,
} from "@/components/common";

const noCloseClass = "[&>button[type='button']:last-child]:hidden";

function useAct(invalidate: string[]) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const done = (close?: () => void) => () => {
    invalidate.forEach((k) => qc.invalidateQueries({ queryKey: ["admin", k] }));
    setError("");
    close?.();
  };
  return { error, setError, done };
}

function BankDialog({
  edit,
  onClose,
}: {
  edit?: any;
  onClose: () => void;
}) {
  const { error, setError, done } = useAct(["banks"]);
  const [f, setF] = useState({
    label: edit?.label ?? "",
    bankName: edit?.bankName ?? "",
    accountLast4: edit?.accountLast4 ?? "",
  });
  const m = useMutation({
    mutationFn: () =>
      edit
        ? api.patch(`/admin/bank-accounts/${edit.id}`, f)
        : api.post("/admin/bank-accounts", f),
    onSuccess: done(onClose),
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>
            {edit ? "Edit bank account" : "Add bank account"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Label">
            <Input
              placeholder="Main collection account"
              value={f.label}
              onChange={(e) => setF({ ...f, label: e.target.value })}
            />
          </Field>
          <Field label="Bank name">
            <Input
              value={f.bankName}
              onChange={(e) => setF({ ...f, bankName: e.target.value })}
            />
          </Field>
          <Field
            label="Last 4 digits of account number"
            hint="Only the last 4 digits are ever stored"
          >
            <Input
              maxLength={4}
              inputMode="numeric"
              value={f.accountLast4}
              onChange={(e) => setF({ ...f, accountLast4: e.target.value })}
            />
          </Field>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={m.isPending} onClick={() => m.mutate()}>
            {edit ? "Save changes" : "Add account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SourceDialog({
  banks,
  edit,
  onClose,
}: {
  banks: any[];
  edit?: any;
  onClose: () => void;
}) {
  const { error, setError, done } = useAct(["sources"]);
  const [f, setF] = useState({
    bankAccountId: edit?.bankAccount?.id ?? "",
    vpa: edit?.vpa ?? "",
    displayName: edit?.displayName ?? "",
  });
  const m = useMutation({
    mutationFn: () =>
      edit
        ? api.patch(`/admin/payment-sources/${edit.id}`, f)
        : api.post("/admin/payment-sources", f),
    onSuccess: done(onClose),
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>{edit ? "Edit UPI ID" : "Add UPI ID"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Bank account">
            <Select
              value={f.bankAccountId}
              onChange={(e) => setF({ ...f, bankAccountId: e.target.value })}
            >
              <option value="">Choose an account</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label} ({b.bankName} ••{b.accountLast4})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="UPI ID">
            <Input
              placeholder="shop@bank"
              value={f.vpa}
              onChange={(e) => setF({ ...f, vpa: e.target.value })}
            />
          </Field>
          <Field label="Display name (optional)">
            <Input
              value={f.displayName}
              onChange={(e) => setF({ ...f, displayName: e.target.value })}
            />
          </Field>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={m.isPending} onClick={() => m.mutate()}>
            {edit ? "Save changes" : "Add UPI ID"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkDialog({ source, onClose }: { source: any; onClose: () => void }) {
  const { error, setError, done } = useAct(["sources", "merchant"]);
  const [merchantId, setMerchantId] = useState("");
  const merchants = useQuery({
    queryKey: ["admin", "merchant-options"],
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { pageSize: 100 } })).data
        .items,
  });
  const m = useMutation({
    mutationFn: () =>
      api.post(`/admin/payment-sources/${source.id}/merchants`, { merchantId }),
    onSuccess: done(onClose),
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>Link merchant to {source.vpa}</DialogTitle>
        </DialogHeader>
        <Field
          label="Merchant"
          hint="Payments to this UPI ID will be recorded for the linked merchant. Linking several merchants makes attribution need allocation evidence."
        >
          <Select
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
          >
            <option value="">Choose a merchant</option>
            {(merchants.data ?? []).map((x: any) => (
              <option key={x.id} value={x.id}>
                {x.name}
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
            disabled={!merchantId || m.isPending}
            onClick={() => m.mutate()}
          >
            Link merchant
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function PaymentSources() {
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<"bank" | "source" | null>(null);
  const [editingBank, setEditingBank] = useState<any>(null);
  const [editingSource, setEditingSource] = useState<any>(null);
  const [linking, setLinking] = useState<any>(null);
  const banks = useQuery({
    queryKey: ["admin", "banks"],
    queryFn: async () => (await api.get("/admin/bank-accounts")).data,
  });
  const sources = useQuery({
    queryKey: ["admin", "sources"],
    queryFn: async () => (await api.get("/admin/payment-sources")).data,
  });
  const end = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/merchant-links/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "sources"] }),
  });

  return (
    <>
      <PageHeader
        title="Payment sources"
        description="Bank accounts, the UPI IDs on them, and which merchants receive payments on each"
      />
      <Card className="mb-6">
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle>Bank accounts</CardTitle>
            <CardDescription>
              Used to identify which account a bank alert is about
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setDlg("bank")}>
            <Plus className="h-4 w-4" /> Add account
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Label</TableHead>
                <TableHead>Bank</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>UPI IDs</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(banks.data ?? []).map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.label}</TableCell>
                  <TableCell>{b.bankName}</TableCell>
                  <TableCell>••{b.accountLast4}</TableCell>
                  <TableCell>{b._count.sources}</TableCell>
                  <TableCell>
                    <StatusBadge status={b.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Edit bank account"
                      onClick={() => setEditingBank(b)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!banks.data?.length && (
                <EmptyRow
                  cols={6}
                  loading={banks.isLoading}
                  text="No bank accounts yet"
                />
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle>UPI IDs</CardTitle>
            <CardDescription>
              Bank alerts are matched to a merchant through these links
            </CardDescription>
          </div>
          <Button
            size="sm"
            disabled={!banks.data?.length}
            onClick={() => setDlg("source")}
          >
            <Plus className="h-4 w-4" /> Add UPI ID
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>UPI ID</TableHead>
                <TableHead>Bank account</TableHead>
                <TableHead>Linked merchants</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(sources.data ?? []).map((s: any) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.vpa}</TableCell>
                  <TableCell>
                    {s.bankAccount.label} ••{s.bankAccount.accountLast4}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {s.merchantLinks.map((l: any) => (
                        <span
                          key={l.id}
                          className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs"
                        >
                          {l.merchant.name}
                          <button
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Unlink ${l.merchant.name}`}
                            onClick={() => end.mutate(l.id)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {!s.merchantLinks.length && (
                        <span className="text-xs text-muted-foreground">
                          None
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={s.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit UPI ID"
                        onClick={() => setEditingSource(s)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setLinking(s)}
                      >
                        Link merchant
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!sources.data?.length && (
                <EmptyRow
                  cols={5}
                  loading={sources.isLoading}
                  text="No UPI IDs yet. Add a bank account first."
                />
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {dlg === "bank" && <BankDialog onClose={() => setDlg(null)} />}
      {dlg === "source" && (
        <SourceDialog banks={banks.data ?? []} onClose={() => setDlg(null)} />
      )}
      {editingBank && (
        <BankDialog edit={editingBank} onClose={() => setEditingBank(null)} />
      )}
      {editingSource && (
        <SourceDialog
          banks={banks.data ?? []}
          edit={editingSource}
          onClose={() => setEditingSource(null)}
        />
      )}
      {linking && (
        <LinkDialog source={linking} onClose={() => setLinking(null)} />
      )}
    </>
  );
}