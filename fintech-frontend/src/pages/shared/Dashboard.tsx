import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { dt, inr } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DailyBars, EmptyRow, ErrorBox, PageHeader, StatCard, StatusBadge } from '@/components/common';

export default function Dashboard({ scope }: { scope: 'admin' | 'merchant' }) {
  const { data, isLoading, error } = useQuery({ queryKey: [scope, 'dashboard'], queryFn: async () => (await api.get(`/${scope}/dashboard`)).data });
  const t = data?.totals;
  const admin = scope === 'admin';

  return (
    <>
      <PageHeader title="Dashboard" description={admin ? 'Activity across all merchants' : 'Your collections at a glance'} />
      {error && <ErrorBox message="Could not load the dashboard." />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {admin && <StatCard label="Merchants" value={isLoading ? '…' : data?.merchants} />}
        <StatCard label="Total transactions" value={isLoading ? '…' : t?.total} />
        <StatCard label="Successful" value={isLoading ? '…' : t?.success} />
        <StatCard label="Failed" value={isLoading ? '…' : t?.failed} hint="Only recorded when the bank reports a failure" />
        <StatCard label="Total collected" value={isLoading ? '…' : inr(t?.collected)} />
        {admin && (
          <>
            <StatCard label="QR codes" value={isLoading ? '…' : `${data?.qr.active} active`} hint={`${data?.qr.total ?? 0} in inventory, ${data?.qr.inactive ?? 0} inactive`} />
            <StatCard label="Notifications needing attention" value={isLoading ? '…' : data?.notificationsNeedingAttention} hint="Unmatched, needs review or parse failed" />
          </>
        )}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Collected per day, last 30 days</CardTitle>
        </CardHeader>
        <CardContent>
          <DailyBars data={data?.daily ?? []} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>{admin ? 'Recent activity' : 'Recent transactions'}</CardTitle>
          <Link className="text-sm font-medium text-primary hover:underline" to={`/${scope}/transactions`}>
            View all
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Transaction ID</TableHead>
                {admin && <TableHead>Merchant</TableHead>}
                <TableHead>Amount</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.recent ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.publicId}</TableCell>
                  {admin && <TableCell>{r.merchant?.name}</TableCell>}
                  <TableCell className="font-medium">{inr(r.amount)}</TableCell>
                  <TableCell>{dt(r.paidAt)}</TableCell>
                  <TableCell><StatusBadge status={r.status} /></TableCell>
                </TableRow>
              ))}
              {!data?.recent?.length && <EmptyRow cols={admin ? 5 : 4} loading={isLoading} text="No transactions yet" />}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
