import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { dt } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ErrorBox, Field, PageHeader, StatusBadge } from "@/components/common";

function EditDialog({ m, onClose }: { m: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [f, setF] = useState({
    name: m.name,
    businessName: m.profile?.businessName ?? "",
    businessEmail: m.profile?.businessEmail ?? "",
    contactNumber: m.profile?.contactNumber ?? "",
    address: m.profile?.address ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => api.patch(`/admin/merchants/${m.id}`, f),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "merchant", m.id] });
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit merchant</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Merchant name">
            <Input value={f.name} onChange={set("name")} />
          </Field>
          <Field label="Business name">
            <Input value={f.businessName} onChange={set("businessName")} />
          </Field>
          <Field label="Business email">
            <Input
              type="email"
              value={f.businessEmail}
              onChange={set("businessEmail")}
            />
          </Field>
          <Field label="Contact number">
            <Input value={f.contactNumber} onChange={set("contactNumber")} />
          </Field>
          <Field label="Address">
            <Input value={f.address} onChange={set("address")} />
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

export default function MerchantDetail() {
  const { id = "" } = useParams();
  const [editing, setEditing] = useState(false);
  const { data: m, error } = useQuery({
    queryKey: ["admin", "merchant", id],
    queryFn: async () => (await api.get(`/admin/merchants/${id}`)).data,
  });
  if (error) return <ErrorBox message="Merchant not found." />;
  if (!m) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const links = (m.sourceLinks ?? []).filter((l: any) => !l.validTo);

  return (
    <>
      <Link
        to="/admin/merchants"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All merchants
      </Link>
      <PageHeader
        title={m.name}
        description={`Code ${m.code}`}
        actions={
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit details
          </Button>
        }
      />
      <Card className="mb-6">
        <CardContent className="grid gap-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-muted-foreground">Status</p>
            <div className="mt-1">
              <StatusBadge status={m.status} />
            </div>
          </div>
          <div>
            <p className="text-muted-foreground">Login email</p>
            <p className="font-medium">{m.user?.email}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Last sign-in</p>
            <p className="font-medium">{dt(m.user?.lastLoginAt)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Business email</p>
            <p className="font-medium">{m.profile?.businessEmail ?? "-"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Contact number</p>
            <p className="font-medium">{m.profile?.contactNumber ?? "-"}</p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-muted-foreground">Address</p>
            <p className="font-medium">{m.profile?.address ?? "-"}</p>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-muted-foreground">Linked UPI IDs</p>
            <p className="font-medium">
              {links.length
                ? links.map((l: any) => l.paymentSource.vpa).join(", ")
                : "None yet. Link one under Payment sources."}
            </p>
          </div>
        </CardContent>
      </Card>
      {editing && <EditDialog m={m} onClose={() => setEditing(false)} />}
    </>
  );
}
