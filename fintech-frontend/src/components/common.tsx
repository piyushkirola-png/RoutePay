import { ReactNode, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { inr } from "@/lib/format";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap gap-2 sm:justify-end">{actions}</div>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const STATUS_STYLE: Record<
  string,
  {
    label: string;
    variant: "success" | "destructive" | "warning" | "muted" | "outline";
  }
> = {
  SUCCESS: { label: "Success", variant: "success" },
  FAILED: { label: "Failed", variant: "destructive" },
  MATCHED: { label: "Matched", variant: "success" },
  DUPLICATE: { label: "Duplicate", variant: "muted" },
  IGNORED: { label: "Ignored", variant: "muted" },
  RECEIVED: { label: "Received", variant: "outline" },
  PROCESSING: { label: "Processing", variant: "outline" },
  UNMATCHED: { label: "Unmatched", variant: "warning" },
  NEEDS_REVIEW: { label: "Needs review", variant: "warning" },
  PARSE_FAILED: { label: "Parse failed", variant: "destructive" },
  ACTIVE: { label: "Active", variant: "success" },
  INACTIVE: { label: "Inactive", variant: "muted" },
  PAID: { label: "Paid", variant: "success" },
  PENDING: { label: "Pending", variant: "warning" },
  EXPIRED: { label: "Expired", variant: "muted" },
  CANCELLED: { label: "Cancelled", variant: "destructive" },
};
export function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? {
    label: status,
    variant: "outline" as const,
  };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-3 text-sm text-muted-foreground">
      <span>
        {total === 0
          ? "No results"
          : `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total}`}
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </Button>
        <span className="px-2">
          Page {page} of {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function Field({
  label,
  error,
  children,
  hint,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint && !error && (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export const EmptyRow = ({
  cols,
  loading,
  text = "Nothing here yet",
}: {
  cols: number;
  loading?: boolean;
  text?: string;
}) => (
  <tr>
    <td
      colSpan={cols}
      className="px-3 py-10 text-center text-sm text-muted-foreground"
    >
      {loading ? "Loading…" : text}
    </td>
  </tr>
);

export const ErrorBox = ({ message }: { message: string }) => (
  <p className="rounded-md border border-destructive/30 bg-red-50 px-3 py-2 text-sm text-destructive">
    {message}
  </p>
);

export function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function DailyBars({
  data,
}: {
  data: { date: string; amount: string; count: number }[];
}) {
  const max = Math.max(1, ...data.map((d) => Number(d.amount)));
  if (data.length === 0)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No transactions in this period
      </p>
    );
  return (
    <div
      className="flex h-40 items-end gap-1"
      role="img"
      aria-label="Amount collected per day"
    >
      {data.map((d) => (
        <div
          key={d.date}
          className="group relative flex h-full flex-1 items-end"
        >
          <div
            className="w-full rounded-t bg-primary/80 transition-colors group-hover:bg-primary"
            style={{
              height: `${Math.max(4, (Number(d.amount) / max) * 100)}%`,
            }}
          />
          <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-sidebar px-2 py-1 text-xs text-sidebar-foreground group-hover:block">
            {d.date}: {inr(d.amount)} ({d.count})
          </div>
        </div>
      ))}
    </div>
  );
}
