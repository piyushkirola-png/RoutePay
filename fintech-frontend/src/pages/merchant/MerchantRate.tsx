import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/common";
import { api } from "@/lib/api";

export default function MerchantRate() {
  const { data, isLoading } = useQuery({
    queryKey: ["merchant", "rate"],
    queryFn: async () => (await api.get("/merchant/rate/me")).data,
  });
  const rate = data?.rate;
  return (
    <>
      <PageHeader
        title="Your rate"
        description="Your commercial terms are set by RoutePay administration."
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Current pricing</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : rate ? (
            <div className="space-y-2">
              <p className="text-3xl font-bold">
                {rate.rateValue}
                {rate.rateType === "PERCENTAGE" ? "%" : " ₹"}
              </p>
              <p className="text-sm text-muted-foreground">
                {rate.rateType === "PERCENTAGE"
                  ? "Percentage fee per successful transaction"
                  : "Fixed fee per successful transaction"}
              </p>
              {rate.description && (
                <p className="rounded-md bg-muted p-3 text-sm">
                  {rate.description}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Your rate has not been configured yet. Please contact RoutePay
              support.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
