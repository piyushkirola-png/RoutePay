import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, RefreshCw, Power } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { dt } from "@/lib/format";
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

const noCloseClass = "[&>button[type='button']:last-child]:hidden";

const schema = z.object({
  name: z.string().min(2, "Enter the business name"),
  code: z
    .string()
    .regex(/^[A-Za-z0-9_-]{2,20}$/, "2-20 letters, digits, - or _"),
  email: z.string().email("Enter a valid login email"),
  password: z.string().min(10, "Use at least 10 characters"),
  businessEmail: z.string().email("Enter a valid email").or(z.literal("")),
  contactNumber: z.string().max(30),
  address: z.string().max(300),
});

function CreateDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>(
    {
      resolver: zodResolver(schema),
      defaultValues: { businessEmail: "", contactNumber: "", address: "" },
    },
  );
  const create = useMutation({
    mutationFn: (v: z.infer<typeof schema>) => api.post("/admin/merchants", v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "merchants"] });
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const e = formState.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={noCloseClass}>
        <DialogHeader>
          <DialogTitle>Create merchant</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={handleSubmit((v) => create.mutate(v))}
        >
          <Field label="Business name" error={e.name?.message}>
            <Input {...register("name")} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Merchant code"
              error={e.code?.message}
              hint="Short and unique, e.g. MER001"
            >
              <Input {...register("code")} />
            </Field>
            <Field label="Contact number" error={e.contactNumber?.message}>
              <Input {...register("contactNumber")} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Login email" error={e.email?.message}>
              <Input type="email" autoComplete="off" {...register("email")} />
            </Field>
            <Field label="Password" error={e.password?.message}>
              <Input
                type="password"
                autoComplete="new-password"
                {...register("password")}
              />
            </Field>
          </div>
          <Field label="Business email" error={e.businessEmail?.message}>
            <Input type="email" {...register("businessEmail")} />
          </Field>
          <Field label="Address" error={e.address?.message}>
            <Input {...register("address")} />
          </Field>
          {error && <ErrorBox message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Create merchant
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ToggleStatusDialog({
  merchant,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  merchant: any;
  pending: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const activating = merchant.status !== "ACTIVE";
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className={`max-w-md ${noCloseClass}`}>
        <DialogHeader>
          <DialogTitle>
            {activating ? "Activate" : "Deactivate"} "{merchant.name}"?
          </DialogTitle>
          <DialogDescription>
            {activating
              ? "The merchant will regain access to their dashboard and QR inventory."
              : "The merchant will lose access to their dashboard. Their QR codes and data are preserved."}
          </DialogDescription>
        </DialogHeader>
        {error && <ErrorBox message={error} />}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={activating ? "default" : "destructive"}
            onClick={onConfirm}
            disabled={pending}
          >
            <Power className="h-4 w-4" />{" "}
            {pending
              ? activating
                ? "Activating…"
                : "Deactivating…"
              : activating
                ? "Activate"
                : "Deactivate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Merchants() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState<any>(null);
  const [toggleError, setToggleError] = useState("");
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "merchants", page],
    queryFn: async () =>
      (await api.get("/admin/merchants", { params: { page, pageSize: 20 } }))
        .data,
  });
  const toggle = useMutation({
    mutationFn: (m: any) =>
      api.patch(`/admin/merchants/${m.id}`, {
        status: m.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "merchants"] });
      setToggling(null);
      setToggleError("");
    },
    onError: (e) => setToggleError(errMsg(e)),
  });

  return (
    <>
      <PageHeader
        title="Merchants"
        description="Create merchants and manage their access"
        actions={
          <>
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
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Create merchant
            </Button>
          </>
        }
      />
      <Card className="overflow-hidden">
        {error && (
          <div className="p-3">
            <ErrorBox message="Could not load merchants." />
          </div>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Merchant</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Login</TableHead>
              <TableHead>QR codes</TableHead>
              <TableHead>Transactions</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.items ?? []).map((m: any) => (
              <TableRow key={m.id}>
                <TableCell>
                  <Link
                    className="font-medium text-primary hover:underline"
                    to={`/admin/merchants/${m.id}`}
                  >
                    {m.name}
                  </Link>
                </TableCell>
                <TableCell className="font-mono text-xs">{m.code}</TableCell>
                <TableCell>{m.user?.email}</TableCell>
                <TableCell>{m._count.qrs}</TableCell>
                <TableCell>{m._count.transactions}</TableCell>
                <TableCell>
                  <StatusBadge status={m.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {dt(m.createdAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setToggleError("");
                      setToggling(m);
                    }}
                  >
                    {m.status === "ACTIVE" ? "Deactivate" : "Activate"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!data?.items?.length && (
              <EmptyRow
                cols={8}
                loading={isLoading}
                text="No merchants yet. Create the first one."
              />
            )}
          </TableBody>
        </Table>
        <Pager
          page={page}
          pageSize={20}
          total={data?.total ?? 0}
          onPage={setPage}
        />
      </Card>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
      {toggling && (
        <ToggleStatusDialog
          merchant={toggling}
          pending={toggle.isPending}
          error={toggleError}
          onCancel={() => {
            setToggling(null);
            setToggleError("");
          }}
          onConfirm={() => toggle.mutate(toggling)}
        />
      )}
    </>
  );
}