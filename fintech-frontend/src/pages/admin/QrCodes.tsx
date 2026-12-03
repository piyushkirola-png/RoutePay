import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Eye,
  Pencil,
  Plus,
  Upload,
  Filter,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { dt, duration } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  Pager,
  StatusBadge,
} from "@/components/common";

const PAGE = 20;
const posInt = z.string().regex(/^[1-9]\d*$/, "Enter a whole number above 0");
const schema = z.object({
  merchantId: z.string().uuid("Choose a merchant"),
  name: z
    .string()
    .regex(/^[A-Za-z0-9_-]{3,50}$/, "3-50 letters, digits, - or _"),
  durationSeconds: posInt,
  maxTransactions: posInt,
  routingPriority: posInt,
  paymentSourceId: z.string(),
});

// Hides the auto-rendered close (X) button inside DialogContent.
const noCloseClass = "[&>button[type='button']:last-child]:hidden";

function useOptions(enabled: boolean) {
  const merchants = useQuery({
    queryKey: ["admin", "merchant-options"],
    enabled,
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { pageSize: 100 } })).data
        .items,
  });
  const sources = useQuery({
    queryKey: ["admin", "sources"],
    queryFn: async () => (await api.get("/admin/payment-sources")).data,
  });
  return { merchants: merchants.data ?? [], sources: sources.data ?? [] };
}

function UploadDialog({
  merchantId,
  onClose,
}: {
  merchantId?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const { merchants, sources } = useOptions(!merchantId);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>(
    {
      resolver: zodResolver(schema),
      defaultValues: {
        merchantId: merchantId ?? "",
        paymentSourceId: "",
        routingPriority: "100",
      },
    },
  );
  const e = formState.errors;
  const upload = useMutation({
    mutationFn: (fd: FormData) => api.post("/admin/qrs", fd),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "qrs"] });
      onClose();
    },
    onError: (err) => setError(errMsg(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>Upload QR code</DialogTitle>
          <DialogDescription>
            The UPI QR itself never expires. Duration and limit only control how
            the platform allocates it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={handleSubmit((v) => {
            setError("");
            if (!file) return setError("Choose the QR image to upload");
            const fd = new FormData();
            Object.entries(v).forEach(([k, val]) => val && fd.append(k, val));
            fd.append("image", file);
            upload.mutate(fd);
          })}
        >
          {/* Row 1: Merchant | Unique QR name (50:50) */}
          <div className="grid gap-3 sm:grid-cols-2">
            {!merchantId ? (
              <Field label="Merchant" error={e.merchantId?.message}>
                <Select {...register("merchantId")}>
                  <option value="">Choose a merchant</option>
                  {merchants.map((m: any) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div /> /* keeps the 50:50 grid alignment */
            )}
            <Field
              label="Unique QR name"
              error={e.name?.message}
              hint="For example QR_MER_001"
            >
              <Input {...register("name")} />
            </Field>
          </div>

          {/* Row 2: Duration | Max transactions (50:50) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Duration (seconds)"
              error={e.durationSeconds?.message}
            >
              <Input inputMode="numeric" {...register("durationSeconds")} />
            </Field>
            <Field
              label="Maximum transactions"
              error={e.maxTransactions?.message}
            >
              <Input inputMode="numeric" {...register("maxTransactions")} />
            </Field>
          </div>

          {/* Row 3: Routing priority | UPI ID (30:70) */}
          <div className="grid gap-3 sm:grid-cols-[3fr_7fr]">
            <Field
              label="Routing priority"
              error={e.routingPriority?.message}
              hint="Lower number is used first"
            >
              <Input inputMode="numeric" {...register("routingPriority")} />
            </Field>
            <Field
              label="UPI ID on this QR"
              hint="Needed to attribute payments to this exact QR"
            >
              <Select {...register("paymentSourceId")}>
                <option value="">Not set</option>
                {sources.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.vpa}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {/* Row 4: QR image (full width) */}
          <Field label="QR image" hint="PNG, JPG or WebP, up to 2 MB">
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(ev) => setFile(ev.target.files?.[0] ?? null)}
            />
          </Field>

          {error && <ErrorBox message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={upload.isPending}>
              <Upload className="h-4 w-4" />{" "}
              {upload.isPending ? "Uploading…" : "Upload"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ qr, onClose }: { qr: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const { sources } = useOptions(false);
  const [f, setF] = useState({
    name: qr.name,
    status: qr.status,
    durationSeconds: String(qr.config?.durationSeconds ?? ""),
    maxTransactions: String(qr.config?.maxTransactions ?? ""),
    routingPriority: String(qr.config?.routingPriority ?? 100),
    paymentSourceId: qr.paymentSource?.id ?? "",
  });
  const save = useMutation({
    mutationFn: () => {
      if (
        !/^[1-9]\d*$/.test(f.durationSeconds) ||
        !/^[1-9]\d*$/.test(f.maxTransactions)
      )
        throw new Error(
          "Duration and maximum transactions must be whole numbers above 0",
        );
      return api.patch(`/admin/qrs/${qr.id}`, {
        name: f.name,
        status: f.status,
        durationSeconds: Number(f.durationSeconds),
        maxTransactions: Number(f.maxTransactions),
        routingPriority: Number(f.routingPriority),
        paymentSourceId: f.paymentSourceId || null,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "qrs"] });
      onClose();
    },
    onError: (e) =>
      setError(
        e instanceof Error && !("response" in e) ? e.message : errMsg(e),
      ),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>Edit {qr.name}</DialogTitle>
          <DialogDescription>
            Changes apply to future allocations only.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="QR name">
            <Input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Status">
            <Select
              value={f.status}
              onChange={(e) => setF({ ...f, status: e.target.value })}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Duration (seconds)">
              <Input
                inputMode="numeric"
                value={f.durationSeconds}
                onChange={(e) =>
                  setF({ ...f, durationSeconds: e.target.value })
                }
              />
            </Field>
            <Field label="Maximum transactions">
              <Input
                inputMode="numeric"
                value={f.maxTransactions}
                onChange={(e) =>
                  setF({ ...f, maxTransactions: e.target.value })
                }
              />
            </Field>
          </div>
          <Field label="Routing priority" hint="Lower number is used first">
            <Input
              inputMode="numeric"
              value={f.routingPriority}
              onChange={(e) => setF({ ...f, routingPriority: e.target.value })}
            />
          </Field>
          <Field label="UPI ID on this QR">
            <Select
              value={f.paymentSourceId}
              onChange={(e) => setF({ ...f, paymentSourceId: e.target.value })}
            >
              <option value="">Not set</option>
              {sources.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.vpa}
                </option>
              ))}
            </Select>
          </Field>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImageDialog({ qr, onClose }: { qr: any; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["admin", "qr-image", qr.id],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get(`/admin/qrs/${qr.id}/image`, { responseType: "blob" }))
          .data,
      ),
    staleTime: Infinity,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={`max-w-sm ${noCloseClass}`}>
        <DialogHeader>
          <DialogTitle>{qr.name}</DialogTitle>
        </DialogHeader>
        {data ? (
          <img
            src={data}
            alt={`QR ${qr.name}`}
            className="mx-auto max-h-80 rounded-md border"
          />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  qr,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  qr: any;
  pending: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className={`max-w-md ${noCloseClass}`}>
        <DialogHeader>
          <DialogTitle>Delete this "{qr.name}"?</DialogTitle>
          <DialogDescription>
            This action cannot be undone. The QR code will be removed from the
            merchant's inventory.
          </DialogDescription>
        </DialogHeader>
        {error && <ErrorBox message={error} />}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
          >
            <Trash2 className="h-4 w-4" />{" "}
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function QrCodes({ merchantId }: { merchantId?: string }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [viewing, setViewing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const [deleteError, setDeleteError] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const { merchants } = useOptions(!merchantId);
  const mid = merchantId ?? filter;
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "qrs", mid, statusFilter, search, page],
    queryFn: async () =>
      (
        await api.get("/admin/qrs", {
          params: {
            merchantId: mid || undefined,
            status: statusFilter || undefined,
            q: search || undefined,
            page,
            pageSize: PAGE,
          },
        })
      ).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/qrs/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "qrs"] });
      setDeleting(null);
      setDeleteError("");
    },
    onError: (e) => setDeleteError(errMsg(e)),
  });

  const hasFilters = Boolean(filter || statusFilter || search);

  const clearAll = () => {
    setFilter("");
    setStatusFilter("");
    setSearch("");
    setPage(1);
  };

  const table = (
    <Card className={merchantId ? "border-0 shadow-none" : "overflow-hidden"}>
      {merchantId && (
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowFilters(!showFilters)}
          >
            <Filter className="h-4 w-4" /> Filter
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
            />{" "}
            {isFetching ? "Refreshing…" : "Refresh"}
          </Button>
          <Button size="sm" onClick={() => setUploading(true)}>
            <Plus className="h-4 w-4" /> Upload QR
          </Button>
        </div>
      )}
      <Dialog open={showFilters} onOpenChange={setShowFilters}>
        <DialogContent className={`max-w-xl ${noCloseClass}`}>
          <DialogHeader>
            <DialogTitle>Filter QR codes</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {!merchantId ? (
              <Select
                className="w-64"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All merchants</option>
                {merchants.map((m: any) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm text-muted-foreground">
                This list is already limited to the current merchant.
              </p>
            )}
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
            <Input
              placeholder="Search UPI ID"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={clearAll}
              disabled={!hasFilters}
            >
              Clear all
            </Button>
            <Button onClick={() => setShowFilters(false)}>Apply filters</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {error && (
        <div className="p-3">
          <ErrorBox message="Could not load QR codes." />
        </div>
      )}
      <div className="table-scroll">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>QR name</TableHead>
              {!merchantId && <TableHead>Merchant</TableHead>}
              <TableHead>UPI ID</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Max transactions</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Used</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.items ?? []).map((q: any) => (
              <TableRow key={q.id}>
                <TableCell className="font-mono text-xs font-semibold">
                  {q.name}
                </TableCell>
                {!merchantId && <TableCell>{q.merchant?.name}</TableCell>}
                <TableCell>{q.paymentSource?.vpa ?? "-"}</TableCell>
                <TableCell>{duration(q.config?.durationSeconds)}</TableCell>
                <TableCell>{q.config?.maxTransactions}</TableCell>
                <TableCell>{q.config?.routingPriority ?? 100}</TableCell>
                <TableCell>{q.usageCount}</TableCell>
                <TableCell>
                  <StatusBadge status={q.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {dt(q.updatedAt)}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="View QR image"
                      onClick={() => setViewing(q)}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Edit QR"
                      onClick={() => setEditing(q)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Delete QR"
                      onClick={() => {
                        setDeleteError("");
                        setDeleting(q);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!data?.items?.length && (
              <EmptyRow
                cols={merchantId ? 9 : 10}
                loading={isLoading}
                text="No QR codes yet"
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
  );

  return (
    <>
      {!merchantId && (
        <PageHeader
          title="QR codes"
          description="Each merchant has a separate QR inventory"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setShowFilters(!showFilters)}
              >
                <Filter className="h-4 w-4" /> Filter
                {hasFilters && (
                  <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                    {[filter, statusFilter, search].filter(Boolean).length}
                  </span>
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
                />{" "}
                {isFetching ? "Refreshing…" : "Refresh"}
              </Button>
              <Button onClick={() => setUploading(true)}>
                <Plus className="h-4 w-4" /> Upload QR
              </Button>
            </>
          }
        />
      )}
      {table}
      {uploading && (
        <UploadDialog
          merchantId={merchantId}
          onClose={() => setUploading(false)}
        />
      )}
      {editing && <EditDialog qr={editing} onClose={() => setEditing(null)} />}
      {viewing && <ImageDialog qr={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <DeleteDialog
          qr={deleting}
          pending={remove.isPending}
          error={deleteError}
          onCancel={() => {
            setDeleting(null);
            setDeleteError("");
          }}
          onConfirm={() => remove.mutate(deleting.id)}
        />
      )}
    </>
  );
}