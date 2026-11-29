import { api } from "./api";

export interface PaymentLink {
  orderId: string;
  deepLink: string;
  status: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED";
  expiresAt: string;
}

export interface PaymentLinkStatus {
  orderId: string;
  status: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED";
  amount: string;
  currency: string;
  paidAt: string | null;
  expiresAt: string;
  transaction: {
    publicId: string;
    upiRef: string | null;
    paidAt: string | null;
  } | null;
}

/**
 * Merchant-authenticated (session cookie) — generates a payment link for a specific QR.
 * The backend uses the merchant's API key that is created on the server side; from the
 * browser, the backend resolves the merchant from the session and uses their default key.
 */
export async function generatePaymentLink(
  qrIdentifier: string,
  orderId: string,
  amount: number,
): Promise<PaymentLink> {
  const r = await api.post("/merchant/payment-links", {
    qrIdentifier,
    orderId,
    amount,
  });
  return r.data;
}

/**
 * Public (no auth) — polled by the customer's browser on the /pay page.
 * Uses a plain fetch to avoid the auth interceptor (no token needed).
 */
export async function getPaymentLinkStatus(
  qrIdentifier: string,
  orderId: string,
): Promise<PaymentLinkStatus> {
  const base = import.meta.env.VITE_API_URL || "/api/v1";
  const r = await fetch(
    `${base}/public/pay/${encodeURIComponent(qrIdentifier)}/status?orderId=${encodeURIComponent(orderId)}`,
  );
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? "Could not load payment status");
  }
  return r.json();
}
