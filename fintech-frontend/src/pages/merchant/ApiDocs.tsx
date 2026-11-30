import { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/common";

const Code = ({ children }: { children: ReactNode }) => (
  <pre className="overflow-x-auto rounded-md bg-sidebar p-4 text-xs leading-relaxed text-sidebar-foreground">
    {children}
  </pre>
);
const base = `${typeof window !== "undefined" ? window.location.origin : ""}/api/v1`;

const ERRORS = [
  ["400", "VALIDATION_ERROR", "A query parameter is missing or invalid."],
  [
    "401",
    "INVALID_API_KEY",
    "The key is missing, wrong, inactive, or expired.",
  ],
  ["404", "NOT_FOUND", "No transaction with that ID exists on your account."],
  [
    "404",
    "FEATURE_DISABLED",
    "API access has not been enabled for this deployment.",
  ],
  [
    "429",
    "-",
    "Too many requests. Wait a minute and retry (limit: 60 per minute per key).",
  ],
  ["500", "INTERNAL", "Something went wrong on our side. Retry shortly."],
];

export default function ApiDocs() {
  return (
    <>
      <PageHeader
        title="API documentation"
        description="Read your transactions from your own systems. Read-only."
      />
      <div className="grid max-w-4xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Getting started</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              1. Create an API key under <strong>API keys</strong> and copy it
              when it is shown. It is displayed only once.
            </p>
            <p>
              2. Send it as a bearer token in the{" "}
              <code className="rounded bg-muted px-1">Authorization</code>{" "}
              header on every request.
            </p>
            <p>
              3. Requests only ever return your own transactions. Amounts are
              strings in rupees with two decimals.
            </p>
            <p className="text-muted-foreground">
              Base URL: <code className="rounded bg-muted px-1">{base}</code>
            </p>
            <p className="text-muted-foreground">
              Payments are recorded when the bank's alert reaches RoutePay, so a
              payment can appear a short while after the customer pays.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>List transactions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <code className="rounded bg-muted px-1 font-semibold">
                GET /public/transactions
              </code>
            </p>
            <p className="text-muted-foreground">
              Query parameters (all optional): <code>page</code>,{" "}
              <code>pageSize</code> (max 100), <code>status</code> (SUCCESS or
              FAILED), <code>from</code> and <code>to</code> (dates like
              2026-11-01), <code>q</code> (search by transaction ID, UPI
              reference or payer).
            </p>
            <Code>{`curl "${base}/public/transactions?status=SUCCESS&from=2026-11-01" \\
  -H "Authorization: Bearer YOUR_API_KEY"`}</Code>
            <Code>{`{
  "total": 1,
  "page": 1,
  "pageSize": 20,
  "items": [
    {
      "id": "6c1f…",
      "publicId": "TXNM3K9A1B2C3D",
      "amount": "500.00",
      "status": "SUCCESS",
      "payerName": "A Customer",
      "payerVpa": "customer@bank",
      "upiRef": "412345678901",
      "paidAt": "2026-11-12T08:31:00.000Z",
      "firstChannel": "EMAIL",
      "merchantQr": { "name": "QR_MER_001" }
    }
  ]
}`}</Code>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Get one transaction</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <code className="rounded bg-muted px-1 font-semibold">
                GET /public/transactions/:id
              </code>
            </p>
            <p className="text-muted-foreground">
              Use the <code>id</code> value from the list response. It returns
              the same fields as one list item.
            </p>
            <Code>{`curl "${base}/public/transactions/6c1f…" \\
  -H "Authorization: Bearer YOUR_API_KEY"`}</Code>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Errors</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-0">
            <p className="px-5 text-sm text-muted-foreground">
              Errors use one shape:{" "}
              <code>{`{ "error": { "code": "…", "message": "…" } }`}</code>
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>HTTP</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Meaning</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ERRORS.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell>{e[0]}</TableCell>
                    <TableCell className="font-mono text-xs">{e[1]}</TableCell>
                    <TableCell>{e[2]}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
