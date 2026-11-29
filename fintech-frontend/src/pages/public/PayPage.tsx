import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Copy, ExternalLink, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getPaymentLinkStatus, PaymentLinkStatus } from '@/lib/paymentLinks';

type UIState = 'loading' | 'not_found' | 'error' | 'ready';

function formatAmount(amount: string, currency: string): string {
    const n = Number(amount);
    if (!Number.isFinite(n)) return `${amount} ${currency}`;
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR' }).format(n);
}

export default function PayPage() {
    const { qrIdentifier } = useParams<{ qrIdentifier: string }>();
    const [search] = useSearchParams();
    const orderId = search.get('orderId') ?? '';

    const [state, setState] = useState<UIState>('loading');
    const [status, setStatus] = useState<PaymentLinkStatus | null>(null);
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [copied, setCopied] = useState(false);

    // If the deep link was returned to the page (e.g. via /merchant page link), the
    // customer page must (re-)construct it from the status response — but the public
    // status endpoint does not expose the deep link for security. So we build the link
    // server-side via the QR identifier + orderId; if the backend refuses, the customer
    // sees the polling state and the merchant must share the raw `upi://` deep link.
    const customerUrl = useMemo(() => {
        if (!qrIdentifier || !orderId) return '';
        const base = import.meta.env.VITE_PUBLIC_BASE_URL || window.location.origin;
        return `${base}/pay/${encodeURIComponent(qrIdentifier)}?orderId=${encodeURIComponent(orderId)}`;
    }, [qrIdentifier, orderId]);

    useEffect(() => {
        if (!qrIdentifier || !orderId) {
            setState('not_found');
            return;
        }
        let cancelled = false;
        let timer: ReturnType<typeof setInterval> | null = null;

        const poll = async () => {
            try {
                const s = await getPaymentLinkStatus(qrIdentifier, orderId);
                if (cancelled) return;
                setStatus(s);
                setState('ready');
                if (s.status === 'PAID' || s.status === 'EXPIRED' || s.status === 'CANCELLED') {
                    if (timer) clearInterval(timer);
                }
            } catch (e) {
                if (cancelled) return;
                setErrorMsg(e instanceof Error ? e.message : 'Could not load this payment');
                setState((prev) => (prev === 'ready' ? 'ready' : 'error'));
            }
        };

        poll();
        timer = setInterval(poll, 5000);
        return () => {
            cancelled = true;
            if (timer) clearInterval(timer);
        };
    }, [qrIdentifier, orderId]);

    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            /* ignore */
        }
    };

    // ── Loading ───────────────────────────────────────────────────────────
    if (state === 'loading') {
        return (
            <Shell>
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                        <Clock className="h-8 w-8 animate-pulse text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Loading payment details…</p>
                    </CardContent>
                </Card>
            </Shell>
        );
    }

    // ── Missing order id / QR ─────────────────────────────────────────────
    if (state === 'not_found') {
        return (
            <Shell>
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                        <XCircle className="h-8 w-8 text-destructive" />
                        <p className="text-base font-semibold">Payment not found</p>
                        <p className="text-sm text-muted-foreground">
                            This link is missing an order reference. Please ask the merchant for a fresh link.
                        </p>
                    </CardContent>
                </Card>
            </Shell>
        );
    }

    // ── Error ─────────────────────────────────────────────────────────────
    if (state === 'error' || !status) {
        return (
            <Shell>
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                        <XCircle className="h-8 w-8 text-destructive" />
                        <p className="text-base font-semibold">Could not load this payment</p>
                        <p className="text-sm text-muted-foreground">{errorMsg || 'Please try again in a moment.'}</p>
                    </CardContent>
                </Card>
            </Shell>
        );
    }

    // ── Paid ──────────────────────────────────────────────────────────────
    if (status.status === 'PAID') {
        return (
            <Shell>
                <Card>
                    <CardHeader className="items-center text-center">
                        <div className="mb-2 grid h-14 w-14 place-items-center rounded-full bg-green-100">
                            <CheckCircle2 className="h-8 w-8 text-green-600" />
                        </div>
                        <CardTitle>Payment received</CardTitle>
                        <CardDescription>Thank you. Your order has been confirmed.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <Row label="Order" value={status.orderId} mono />
                        <Row label="Amount" value={formatAmount(status.amount, status.currency)} />
                        {status.transaction?.upiRef && <Row label="UPI reference" value={status.transaction.upiRef} mono />}
                        {status.paidAt && <Row label="Paid at" value={new Date(status.paidAt).toLocaleString()} />}
                    </CardContent>
                </Card>
            </Shell>
        );
    }

    // ── Expired / cancelled ──────────────────────────────────────────────
    if (status.status === 'EXPIRED' || status.status === 'CANCELLED') {
        return (
            <Shell>
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                        <XCircle className="h-8 w-8 text-destructive" />
                        <p className="text-base font-semibold">
                            {status.status === 'EXPIRED' ? 'This payment link has expired' : 'This payment was cancelled'}
                        </p>
                        <p className="text-sm text-muted-foreground">
                            Please ask the merchant for a new link to complete your payment.
                        </p>
                    </CardContent>
                </Card>
            </Shell>
        );
    }

    // ── Pending ───────────────────────────────────────────────────────────
    // Note: we do NOT render the `upi://pay?...` deep link here, because the public
    // status endpoint intentionally does not expose it (prevents leaking VPA + amount
    // to anyone who guesses an orderId). The merchant shares the deep link or the
    // in-app deep link is opened on the phone directly. The page's job is to show the
    // status, and to let the customer retry the merchant-provided link.
    return (
        <Shell>
            <Card>
                <CardHeader className="items-center text-center">
                    <div className="mb-2 grid h-14 w-14 place-items-center rounded-full bg-amber-100">
                        <Clock className="h-8 w-8 text-amber-600" />
                    </div>
                    <CardTitle>Waiting for payment</CardTitle>
                    <CardDescription>
                        We're checking for your UPI payment. This page updates automatically.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <Row label="Order" value={status.orderId} mono />
                    <Row label="Amount" value={formatAmount(status.amount, status.currency)} />
                    <Row label="Link expires" value={new Date(status.expiresAt).toLocaleString()} />

                    <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                        <p className="mb-1 font-medium text-foreground">How to pay</p>
                        <p>
                            Open the UPI link the merchant shared with you, or scan the merchant's QR and complete the payment.
                            This page will update within a few seconds once your bank confirms the credit.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" className="w-full" onClick={() => copy(customerUrl)}>
                            <Copy className="h-4 w-4" />
                            {copied ? 'Copied' : 'Copy page link'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </Shell>
    );
}

// ── Small helpers ────────────────────────────────────────────────────────
function Shell({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-muted/40 px-4 py-10">
            <div className="mx-auto w-full max-w-md space-y-4">
                <div className="flex items-center justify-center gap-2 pb-2">
                    <span className="grid h-9 w-9 place-items-center rounded-md bg-primary text-primary-foreground font-bold">F</span>
                    <span className="text-base font-semibold">RoutePay Pay</span>
                </div>
                {children}
                <p className="text-center text-xs text-muted-foreground">
                    Secure UPI payment · Powered by RoutePay
                </p>
            </div>
        </div>
    );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
    return (
        <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className={mono ? 'font-mono text-xs' : 'font-medium'}>{value}</span>
        </div>
    );
}