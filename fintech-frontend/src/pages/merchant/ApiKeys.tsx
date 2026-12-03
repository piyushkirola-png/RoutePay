import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, Trash2 } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { dt } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  StatusBadge,
} from "@/components/common";

export default function ApiKeys() {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [secret, setSecret] = useState("");
  const {
    data,
    isLoading,
    error: loadErr,
  } = useQuery({
    queryKey: ["merchant", "api-keys"],
    queryFn: async () => (await api.get("/merchant/api-keys")).data,
    retry: false,
  });
  const refresh = () =>
    qc.invalidateQueries({ queryKey: ["merchant", "api-keys"] });
  const create = useMutation({
    mutationFn: async () =>
      (await api.post("/merchant/api-keys", { name })).data,
    onSuccess: (d) => {
      setCreating(false);
      setName("");
      setSecret(d.secret);
      refresh();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const regen = useMutation({
    mutationFn: async (id: string) =>
      (await api.post(`/merchant/api-keys/${id}/regenerate`)).data,
    onSuccess: (d) => {
      setSecret(d.secret);
      refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (k: any) =>
      api.patch(`/merchant/api-keys/${k.id}/status`, {
        status: k.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      }),
    onSuccess: refresh,
  });
  const del = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/merchant/api-keys/${id}`)).data,
    onSuccess: refresh,
  });
  const [deleting, setDeleting] = useState<string | null>(null);

  const disabled =
    (loadErr as any)?.response?.data?.error?.code === "FEATURE_DISABLED";
  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys let your own systems read your transactions"
        actions={
          !disabled && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Create key
            </Button>
          )
        }
      />
      {disabled ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            API keys are not enabled yet. Contact your administrator when you
            need them.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data ?? []).map((k: any) => (
                <TableRow key={k.id}>
                  <TableCell className="font-medium">{k.name}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {k.maskedKey}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={k.status} />
                  </TableCell>
                  <TableCell>{dt(k.createdAt)}</TableCell>
                  <TableCell>
                    {k.lastUsedAt ? dt(k.lastUsedAt) : "Never"}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggle.mutate(k)}
                      >
                        {k.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          window.confirm(
                            "Regenerating stops the old key from working. Continue?",
                          ) && regen.mutate(k.id)
                        }
                      >
                        Regenerate
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleting(k.id)}
                      >
                        <Trash2 className="h-4 w-4" /> Delete
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!data?.length && (
                <EmptyRow cols={6} loading={isLoading} text="No API keys yet" />
              )}
            </TableBody>
          </Table>
        </Card>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create API key</DialogTitle>
          </DialogHeader>
          <Field label="Key name" hint="For example, Accounting system">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {error && <ErrorBox message={error} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button
              disabled={name.length < 2 || create.isPending}
              onClick={() => create.mutate()}
            >
              Create key
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!secret} onOpenChange={(o) => !o && setSecret("")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your key now</DialogTitle>
            <DialogDescription>
              This is the only time the full key is shown. Store it somewhere
              safe.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-md bg-muted p-3">
            <code className="min-w-0 flex-1 break-all text-xs">{secret}</code>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Copy key"
              onClick={() => navigator.clipboard.writeText(secret)}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setSecret("")}>I have saved it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete API key</DialogTitle>
            <DialogDescription>
              This permanently removes the API key. Any systems using it will stop
              working immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={del.isPending}
              onClick={() => deleting && del.mutate(deleting)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
