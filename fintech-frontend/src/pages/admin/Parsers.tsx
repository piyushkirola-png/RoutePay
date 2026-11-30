import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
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
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, ErrorBox, Field, PageHeader } from "@/components/common";

const TEMPLATE = {
  creditPattern: "credited|received",
  failurePattern: "",
  amountPattern: "(?:Rs\\.?|INR|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)",
  upiRefPattern:
    "(?:UPI\\s*Ref(?:erence)?\\s*(?:No\\.?|Number)?|RRN|UTR)\\s*[:\\-]?\\s*(\\d{9,18})",
  payerVpaPattern: "(?:from|by)\\s+(?:VPA\\s+)?([a-z0-9._-]+@[a-z0-9]+)",
  payerNamePattern: "",
  receivingVpaPattern: "",
  receivingAccountLast4Pattern:
    "(?:A/c|account)\\s*(?:no\\.?\\s*)?[xX*]+(\\d{4})",
  dateTimePattern: "",
};

function clean(rules: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(rules).filter(([, v]) => v && v.trim()),
  );
}

function ParserDialog({
  parser,
  onClose,
}: {
  parser?: any;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [sample, setSample] = useState("");
  const [result, setResult] = useState<any>(null);
  const [f, setF] = useState({
    name: parser?.name ?? "",
    bankProvider: parser?.bankProvider ?? "",
    channel: parser?.channel ?? "EMAIL",
    senderPattern: parser?.senderPattern ?? "",
    subjectPattern: parser?.subjectPattern ?? "",
    priority: String(parser?.priority ?? 100),
    isActive: parser?.isActive ?? false,
    rules: JSON.stringify({ ...TEMPLATE, ...(parser?.rules ?? {}) }, null, 2),
  });
  const set =
    (k: keyof typeof f) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setF({ ...f, [k]: e.target.value });

  const rules = () => {
    try {
      return clean(JSON.parse(f.rules));
    } catch {
      throw new Error("Rules must be valid JSON");
    }
  };
  const fail = (e: unknown) =>
    setError(e instanceof Error && !("response" in e) ? e.message : errMsg(e));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...f,
        priority: Number(f.priority),
        subjectPattern: f.subjectPattern || undefined,
        rules: rules(),
      };
      return parser
        ? api.put(`/admin/parsers/${parser.id}`, body)
        : api.post("/admin/parsers", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "parsers"] });
      onClose();
    },
    onError: fail,
  });
  const test = useMutation({
    mutationFn: async () =>
      (await api.post("/admin/parsers/test", { rules: rules(), text: sample }))
        .data,
    onSuccess: (d) => {
      setResult(d);
      setError("");
    },
    onError: fail,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{parser ? "Edit parser" : "Add parser"}</DialogTitle>
          <DialogDescription>
            Each rule is a regular expression. The first bracketed group is the
            value to extract.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={f.name} onChange={set("name")} />
            </Field>
            <Field label="Bank or provider">
              <Input value={f.bankProvider} onChange={set("bankProvider")} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Message type" hint="Email, or forwarded SMS">
              <Select value={f.channel} onChange={set("channel")}>
                <option value="EMAIL">Email</option>
                <option value="SMS">SMS (forwarded)</option>
              </Select>
            </Field>
            <Field label="Priority" hint="Lower runs first">
              <Input
                inputMode="numeric"
                value={f.priority}
                onChange={set("priority")}
              />
            </Field>
            <Field label="State">
              <Select
                value={String(f.isActive)}
                onChange={(e) =>
                  setF({ ...f, isActive: e.target.value === "true" })
                }
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Sender pattern"
              hint="Matched against the From address"
            >
              <Input value={f.senderPattern} onChange={set("senderPattern")} />
            </Field>
            <Field label="Subject pattern (optional)">
              <Input
                value={f.subjectPattern}
                onChange={set("subjectPattern")}
              />
            </Field>
          </div>
          <Field
            label="Rules (JSON)"
            hint="Required: creditPattern, amountPattern. Add failurePattern only if the bank sends reliable failure alerts."
          >
            <Textarea
              className="min-h-[220px] font-mono text-xs"
              value={f.rules}
              onChange={set("rules")}
            />
          </Field>
          <div className="rounded-md border p-3">
            <Field
              label="Test with a real alert"
              hint="Paste the text of a bank alert. Nothing is saved."
            >
              <Textarea
                className="min-h-[90px] text-xs"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
              />
            </Field>
            <Button
              className="mt-2"
              size="sm"
              variant="outline"
              disabled={!sample || test.isPending}
              onClick={() => test.mutate()}
            >
              Test parser
            </Button>
            {result && (
              <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">
                {JSON.stringify(result, null, 2)}
              </pre>
            )}
          </div>
          {error && <ErrorBox message={error} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Save parser
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Parsers() {
  const [editing, setEditing] = useState<any>(undefined);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "parsers"],
    queryFn: async () => (await api.get("/admin/parsers")).data,
  });
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/parsers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "parsers"] }),
  });
  return (
    <>
      <PageHeader
        title="Parsers"
        description="Rules that read each bank's alert format. Add one per bank or message style."
        actions={
          <Button onClick={() => setEditing(null)}>
            <Plus className="h-4 w-4" /> Add parser
          </Button>
        }
      />
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Bank</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Sender pattern</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>State</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data ?? []).map((p: any) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{p.bankProvider}</TableCell>
                <TableCell>
                  {p.channel === "SMS" ? "SMS (forwarded)" : "Email"}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {p.senderPattern}
                </TableCell>
                <TableCell>{p.priority}</TableCell>
                <TableCell>v{p.version}</TableCell>
                <TableCell>
                  <Badge variant={p.isActive ? "success" : "muted"}>
                    {p.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(p)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label="Delete parser"
                      disabled={del.isPending}
                      onClick={() => {
                        if (confirm(`Delete parser ${p.name}?`))
                          del.mutate(p.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <EmptyRow cols={8} loading={isLoading} text="No parsers yet" />
            )}
          </TableBody>
        </Table>
      </Card>
      {editing !== undefined && (
        <ParserDialog
          parser={editing ?? undefined}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}
