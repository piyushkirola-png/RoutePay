import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, download } from '@/lib/api';
import { dt, inr } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyRow, ErrorBox, Pager, PageHeader, StatusBadge, useDebounced } from '@/components/common';
import { Download } from 'lucide-react';

const PAGE = 20;
const channelLabel = (c?: string) => (c === 'SMS' ? 'SMS' : c === 'EMAIL' ? 'Email' : '-');

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children ?? '-'}</span>
    </div>
  );
}

function Detail({ scope, id, onClose }: { scope: 'admin' | 'merchant'; id: string; onClose: () => void }) {
  const { data } = useQuery({ queryKey: [scope, 'txn', id], queryFn: async () => (await api.get(`/${scope}/transactions/${id}`)).data });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Transaction details</DialogTitle>
        </DialogHeader>
        {!data ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div>
            <Row label="Transaction ID"><span className="font-mono text-xs">{data.publicId}</span></Row>
            {scope === 'admin' && <Row label="Merchant">{data.merchant?.name}</Row>}
            <Row label="Amount">{inr(data.amount)}</Row>
            <Row label="Status"><StatusBadge status={data.status} /></Row>
            <Row label="Payer name">{data.payerName}</Row>
            <Row label="Payer UPI ID">{data.payerVpa}</Row>
            <Row label="UPI reference">{data.upiRef}</Row>
            <Row label="Merchant QR">{data.merchantQr?.name ?? 'Not determinable'}</Row>
            <Row label="Paid at">{dt(data.paidAt)}</Row>
            <Row label="Notification source">{channelLabel(data.firstChannel)}</Row>
            {scope === 'admin' && (
              <>
                <Row label="Receiving UPI ID">{data.paymentSource?.vpa}</Row>
                <Row label="Merchant attribution">{`${data.attributionMethod?.replace('_', ' ').toLowerCase()} (${data.attributionConfidence?.toLowerCase()})`}</Row>
                <Row label="Duplicate check">{`${data.dedupStrength?.toLowerCase()} confidence key`}</Row>
                <div className="pt-3">
                  <p className="mb-2 text-sm font-semibold">Linked notifications ({data.notifications?.length ?? 0})</p>
                  {(data.notifications ?? []).map((n: any) => (
                    <div key={n.id} className="mb-2 rounded-md border p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{channelLabel(n.channel)} from {n.sender ?? 'unknown'}</span>
                        <StatusBadge status={n.status} />
                      </div>
                      <p className="mt-1 text-muted-foreground">{dt(n.receivedAt)} · parser: {n.parser?.name ?? '-'}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Transactions({ scope, merchantId }: { scope: 'admin' | 'merchant'; merchantId?: string }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [merchant, setMerchant] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q);
  const admin = scope === 'admin';
  const mid = merchantId ?? merchant;
  const params = { page, pageSize: PAGE, q: dq || undefined, status: status || undefined, from: from || undefined, to: to || undefined, merchantId: admin ? mid || undefined : undefined };

  const { data, isLoading, error } = useQuery({ queryKey: [scope, 'txns', params], queryFn: async () => (await api.get(`/${scope}/transactions`, { params })).data });
  const merchants = useQuery({ queryKey: ['admin', 'merchant-options'], enabled: admin && !merchantId, queryFn: async () => (await api.get('/admin/merchants', { params: { pageSize: 100 } })).data.items });
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      {!merchantId && (
        <PageHeader
          title={admin ? 'All transactions' : 'All transactions'}
          description={admin ? 'Every payment recorded across merchants' : 'Payments received on your QR codes'}
          actions={
            <Button variant="outline" onClick={() => download(`/${scope}/reports/export`, { ...params, page: undefined, pageSize: undefined, q: undefined }, 'transactions.csv')}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          }
        />
      )}
      <Card>
        <div className="grid gap-2 border-b p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input placeholder="Search ID, UPI ref, payer…" value={q} onChange={(e) => reset(setQ)(e.target.value)} />
          <Select value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">All statuses</option>
            <option value="SUCCESS">Success</option>
            <option value="FAILED">Failed</option>
          </Select>
          <Input type="date" aria-label="From date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
          <Input type="date" aria-label="To date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
          {admin && !merchantId && (
            <Select value={merchant} onChange={(e) => reset(setMerchant)(e.target.value)}>
              <option value="">All merchants</option>
              {(merchants.data ?? []).map((m: any) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </Select>
          )}
        </div>
        {error && <div className="p-3"><ErrorBox message="Could not load transactions." /></div>}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Transaction ID</TableHead>
              {admin && <TableHead>Merchant</TableHead>}
              <TableHead>Amount</TableHead>
              <TableHead>Payer</TableHead>
              <TableHead>UPI reference</TableHead>
              <TableHead>QR</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.items ?? []).map((t: any) => (
              <TableRow key={t.id} className="cursor-pointer" onClick={() => setOpen(t.id)}>
                <TableCell className="font-mono text-xs">{t.publicId}</TableCell>
                {admin && <TableCell>{t.merchant?.name}</TableCell>}
                <TableCell className="font-medium">{inr(t.amount)}</TableCell>
                <TableCell>
                  <div>{t.payerName ?? '-'}</div>
                  <div className="text-xs text-muted-foreground">{t.payerVpa ?? ''}</div>
                </TableCell>
                <TableCell className="font-mono text-xs">{t.upiRef ?? '-'}</TableCell>
                <TableCell>{t.merchantQr?.name ?? '-'}</TableCell>
                <TableCell className="whitespace-nowrap">{dt(t.paidAt)}</TableCell>
                <TableCell><StatusBadge status={t.status} /></TableCell>
                <TableCell>{channelLabel(t.firstChannel)}</TableCell>
              </TableRow>
            ))}
            {!data?.items?.length && <EmptyRow cols={admin ? 9 : 8} loading={isLoading} text="No transactions match these filters" />}
          </TableBody>
        </Table>
        <Pager page={page} pageSize={PAGE} total={data?.total ?? 0} onPage={setPage} />
      </Card>
      {open && <Detail scope={scope} id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
