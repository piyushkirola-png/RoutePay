import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, ExternalLink, Link2, RefreshCw } from 'lucide-react';
import { api, errMsg } from '@/lib/api';
import { dt } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ErrorBox, PageHeader, StatusBadge } from '@/components/common';
import { generatePaymentLink, getPaymentLinkStatus } from '@/lib/paymentLinks';
import { useQuery as useRQ } from '@tanstack/react-query';

interface QrRow {
    id: string;
    qrIdentifier: string;
    name: string;
    status: 'ACTIVE' | 'INACTIVE';
    paymentSource?: { id: string; vpa: string } | null;
}

export default function PaymentLinks() {
    const [qrIdentifier, setQrIdentifier] = useState('');
    const [orderId, setOrderId] = useState('');
    const [amount, setAmount] = useState('');
    const [error, setError] = useState('');
    const [rateMissing, setRateMissing] = useState(false);
    const [result, setResult] = useState<{ orderId: string; deepLink: string; expiresAt: string } | null>(null);
    const [polling, setPolling] = useState<boolean>(false);

    // Merchant's own QR codes
    const { data: qrData, isLoading: qrLoading } = useQuery({
        queryKey: ['merchant', 'qrs', 'for-pay-links'],
        queryFn: async () => (await api.get('/merchant/qrs', { params: { page: 1, pageSize: 100 } })).data,
        retry: false,
    });
    const qrList: QrRow[] = useMemo(() => (qrData?.items ?? []).filter((q: QrRow) => q.status === 'ACTIVE'), [qrData]);

    // NEW: know up front whether a rate exists, so we can disable the form.
    const { data: rateData, isLoading: rateLoading } = useQuery({
        queryKey: ['merchant', 'rate'],
        queryFn: async () => (await api.get('/merchant/rate/me')).data,
        retry: false,
    });
    const hasRate = Boolean(rateData?.rate);
    const rateKnown = !rateLoading;

    const create = useMutation({
        mutationFn: async () =>
            generatePaymentLink(qrIdentifier, orderId.trim(), Number(amount)),
        onSuccess: (d) => {
            setError('');
            setRateMissing(false);
            setResult({ orderId: d.orderId, deepLink: d.deepLink, expiresAt: d.expiresAt });
            setPolling(true);
        },
        onError: (e) => {
            const code = (e as any)?.response?.data?.error?.code;
            if (code === 'RATE_NOT_CONFIGURED') {
                setRateMissing(true);
                setError('');
            } else {
                setError(errMsg(e));
            }
        },
    });

    // Poll the status every 5s while on the page
    const { data: statusData } = useRQ({
        queryKey: ['payment-link-status', qrIdentifier, result?.orderId],
        queryFn: () => getPaymentLinkStatus(qrIdentifier, result!.orderId),
        enabled: polling && !!result,
        refetchInterval: 5000,
        retry: false,
    });

    const copy = (text: string) => navigator.clipboard.writeText(text);

    return (
        <>
            <PageHeader
                title="Payment links"
                description="Generate a UPI payment link for an order. The link opens the customer's UPI app with the amount pre-filled."
            />

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Form */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Link2 className="h-4 w-4" /> Create a link</CardTitle>
                        <CardDescription>Choose a QR, enter the order details, then share the link with your customer.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {rateKnown && !hasRate && (
                            <div className="rounded-md border border-destructive/30 bg-red-50 px-3 py-2 text-sm text-destructive">
                                A merchant rate must be configured before you can create payment links. Please contact your administrator.
                            </div>
                        )}
                        {rateMissing && hasRate && (
                            <div className="rounded-md border border-destructive/30 bg-red-50 px-3 py-2 text-sm text-destructive">
                                Payment links are blocked until an administrator sets your rate. Please refresh after your rate is configured.
                            </div>
                        )}
                        <div>
                            <Label htmlFor="qr">QR code</Label>
                            <Select id="qr" value={qrIdentifier} onChange={(e) => setQrIdentifier(e.target.value)} disabled={qrLoading}>
                                <option value="">{qrLoading ? 'Loading…' : 'Select a QR code'}</option>
                                {qrList.map((q) => (
                                    <option key={q.id} value={q.qrIdentifier}>
                                        {q.name} — {q.paymentSource?.vpa ?? 'no payment source'}
                                    </option>
                                ))}
                            </Select>
                            {!qrLoading && qrList.length === 0 && (
                                <p className="mt-1 text-xs text-destructive">No active QR codes. Contact your administrator to create one.</p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="order">Order ID</Label>
                            <Input id="order" value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="ORD-1001" maxLength={64} />
                        </div>
                        <div>
                            <Label htmlFor="amount">Amount (INR)</Label>
                            <Input id="amount" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10.00" />
                        </div>
                        {error && <ErrorBox message={error} />}
                        <Button
                            className="w-full"
                            disabled={!qrIdentifier || orderId.trim().length < 1 || !amount || Number(amount) <= 0 || create.isPending || (rateKnown && !hasRate)}
                            onClick={() => create.mutate()}
                        >
                            {create.isPending ? 'Generating…' : 'Generate payment link'}
                        </Button>
                    </CardContent>
                </Card>

                {/* Result + status */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><ExternalLink className="h-4 w-4" /> Your link</CardTitle>
                        <CardDescription>{result ? 'Share this link or QR with your customer.' : 'A generated link will appear here.'}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {!result && <p className="text-sm text-muted-foreground">Fill the form and click Generate to create a link.</p>}

                        {result && (
                            <>
                                <div>
                                    <Label>Order ID</Label>
                                    <p className="font-mono text-sm">{result.orderId}</p>
                                </div>
                                <div>
                                    <Label>Deep link</Label>
                                    <div className="flex items-center gap-2 rounded-md bg-muted p-3">
                                        <code className="min-w-0 flex-1 break-all text-xs">{result.deepLink}</code>
                                        <Button size="icon" variant="ghost" aria-label="Copy link" onClick={() => copy(result.deepLink)}>
                                            <Copy className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                                <div>
                                    <Label>Customer page</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Share this URL with the customer instead of the raw deep link:
                                    </p>
                                    <div className="mt-1 flex items-center gap-2 rounded-md bg-muted p-3">
                                        <code className="min-w-0 flex-1 break-all text-xs">
                                            {window.location.origin}/pay/{qrIdentifier}?orderId={encodeURIComponent(result.orderId)}
                                        </code>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            aria-label="Copy customer URL"
                                            onClick={() =>
                                                copy(`${window.location.origin}/pay/${qrIdentifier}?orderId=${encodeURIComponent(result.orderId)}`)
                                            }
                                        >
                                            <Copy className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between rounded-md border p-3">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Payment status</p>
                                        <p className="mt-1 text-sm font-medium">
                                            {statusData ? (
                                                <StatusBadge status={statusData.status} />
                                            ) : (
                                                'Checking…'
                                            )}
                                        </p>
                                        {statusData?.transaction?.upiRef && (
                                            <p className="mt-1 font-mono text-xs text-muted-foreground">UPI ref: {statusData.transaction.upiRef}</p>
                                        )}
                                        {statusData?.paidAt && (
                                            <p className="text-xs text-muted-foreground">Paid at: {dt(statusData.paidAt)}</p>
                                        )}
                                    </div>
                                    <Button size="sm" variant="outline" onClick={() => setPolling((p) => !p)}>
                                        <RefreshCw className={['h-4 w-4', polling ? 'animate-spin' : ''].join(' ')} />
                                        {polling ? 'Stop polling' : 'Resume polling'}
                                    </Button>
                                </div>
                                <p className="text-xs text-muted-foreground">Link expires at {dt(result.expiresAt)}.</p>
                            </>
                        )}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}