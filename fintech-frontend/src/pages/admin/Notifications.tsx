import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { api, errMsg } from '@/lib/api';
import { dt, inr } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyRow, ErrorBox, PageHeader, Pager, StatusBadge, useDebounced } from '@/components/common';

const PAGE = 20;
const STATUSES = ['RECEIVED', 'PROCESSING', 'MATCHED', 'UNMATCHED', 'NEEDS_REVIEW', 'DUPLICATE', 'IGNORED', 'PARSE_FAILED'];
const label = (c: string) => (c === 'SMS' ? 'SMS' : 'Email');
const canReprocess = (s: string) => ['PARSE_FAILED', 'UNMATCHED', 'NEEDS_REVIEW'].includes(s);

function Row({ k, v }: { k: string; v?: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right font-medium">{v ?? '-'}</span>
    </div>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const { data } = useQuery({ queryKey: ['admin', 'notification', id], queryFn: async () => (await api.get(`/admin/notifications/${id}`)).data });
  const re = useMutation({
    mutationFn: () => api.post(`/admin/notifications/${id}/reprocess`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
      qc.invalidateQueries({ queryKey: ['admin', 'notification', id] });
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Notification details</DialogTitle></DialogHeader>
        {!data ? <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p> : (
          <div>
            <Row k="Status" v={<StatusBadge status={data.status} />} />
            <Row k="Source" v={`${label(data.channel)} · ${data.source?.name}`} />
            <Row k="Sender" v={data.sender} />
            <Row k="Received" v={dt(data.receivedAt)} />
            <Row k="Parser" v={data.parser?.name} />
            <Row k="Amount" v={data.amount ? inr(data.amount) : null} />
            <Row k="UPI reference" v={data.upiRef} />
            <Row k="Payer UPI ID" v={data.payerVpa} />
            <Row k="Payer name" v={data.payerName} />
            <Row k="Receiving UPI ID" v={data.paymentSource?.vpa ?? data.receivingVpa} />
            <Row k="Match confidence" v={data.confidence?.toLowerCase()} />
            <Row k="Attempts" v={data.attempts} />
            {data.errorCode && <div className="mt-3"><ErrorBox message={`${data.errorCode}: ${data.errorMessage}`} /></div>}
            {data.matchDetail && <pre className="mt-3 overflow-x-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(data.matchDetail, null, 2)}</pre>}
            <p className="mb-1 mt-4 text-sm font-semibold">Message (first 1,500 characters)</p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{data.rawPreview}</pre>
            {error && <div className="mt-3"><ErrorBox message={error} /></div>}
            {canReprocess(data.status) && (
              <Button className="mt-4" disabled={re.isPending} onClick={() => re.mutate()}><RefreshCw className="h-4 w-4" /> Reprocess</Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Notifications() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q);
  const params = { page, pageSize: PAGE, status: status || undefined, channel: channel || undefined, q: dq || undefined };
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'notifications', params], queryFn: async () => (await api.get('/admin/notifications', { params })).data, refetchInterval: 15000 });
  const sources = useQuery({ queryKey: ['admin', 'notif-sources'], queryFn: async () => (await api.get('/admin/notification-sources')).data });
  const src = sources.data?.[0];

  return (
    <>
      <PageHeader title="Notifications" description="Bank alerts as they arrive and what happened to each one" />
      {src && (
        <p className="mb-4 text-sm text-muted-foreground">
          Mailbox last checked: <span className="font-medium text-foreground">{src.lastSyncAt ? dt(src.lastSyncAt) : 'never'}</span>
          {src.lastError && <span className="ml-2 text-destructive">Last error: {src.lastError}</span>}
        </p>
      )}
      <Card>
        <div className="grid gap-2 border-b p-3 sm:grid-cols-3">
          <Input placeholder="Search UPI ref, sender, payer…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All processing states</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
          </Select>
          <Select value={channel} onChange={(e) => { setChannel(e.target.value); setPage(1); }}>
            <option value="">Email and SMS</option><option value="EMAIL">Email</option><option value="SMS">SMS</option>
          </Select>
        </div>
        {error && <div className="p-3"><ErrorBox message="Could not load notifications." /></div>}
        <Table>
          <TableHeader>
            <TableRow><TableHead>Received</TableHead><TableHead>Source</TableHead><TableHead>Sender</TableHead><TableHead>Amount</TableHead><TableHead>UPI reference</TableHead><TableHead>Receiving UPI ID</TableHead><TableHead>Result</TableHead><TableHead>Issue</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {(data?.items ?? []).map((n: any) => (
              <TableRow key={n.id} className="cursor-pointer" onClick={() => setOpen(n.id)}>
                <TableCell className="whitespace-nowrap">{dt(n.receivedAt)}</TableCell>
                <TableCell>{label(n.channel)}</TableCell>
                <TableCell className="max-w-[180px] truncate">{n.sender ?? '-'}</TableCell>
                <TableCell className="font-medium">{n.amount ? inr(n.amount) : '-'}</TableCell>
                <TableCell className="font-mono text-xs">{n.upiRef ?? '-'}</TableCell>
                <TableCell>{n.paymentSource?.vpa ?? '-'}</TableCell>
                <TableCell><StatusBadge status={n.status} /></TableCell>
                <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">{n.errorCode ?? ''}</TableCell>
              </TableRow>
            ))}
            {!data?.items?.length && <EmptyRow cols={8} loading={isLoading} text="No notifications yet. They appear here once the mailbox is connected." />}
          </TableBody>
        </Table>
        <Pager page={page} pageSize={PAGE} total={data?.total ?? 0} onPage={setPage} />
      </Card>
      {open && <Detail id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
