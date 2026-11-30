import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorBox, Field, PageHeader } from "@/components/common";

export default function BusinessProfile() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [f, setF] = useState({
    businessName: "",
    businessEmail: "",
    contactNumber: "",
    address: "",
  });
  const { data } = useQuery({
    queryKey: ["merchant", "profile"],
    queryFn: async () => (await api.get("/merchant/business-profile")).data,
  });
  useEffect(() => {
    if (data?.profile)
      setF({
        businessName: data.profile.businessName ?? "",
        businessEmail: data.profile.businessEmail ?? "",
        contactNumber: data.profile.contactNumber ?? "",
        address: data.profile.address ?? "",
      });
  }, [data]);
  const save = useMutation({
    mutationFn: () => api.put("/merchant/business-profile", f),
    onSuccess: () => {
      setError("");
      setMsg("Business profile saved");
      qc.invalidateQueries({ queryKey: ["merchant", "profile"] });
    },
    onError: (e) => {
      setMsg("");
      setError(errMsg(e));
    },
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });

  return (
    <>
      <PageHeader
        title="Business profile"
        description={data ? `Merchant code ${data.code}` : undefined}
      />
      <Card className="max-w-2xl">
        <CardContent className="grid gap-4 p-6">
          <Field label="Business name">
            <Input value={f.businessName} onChange={set("businessName")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business email">
              <Input
                type="email"
                value={f.businessEmail}
                onChange={set("businessEmail")}
              />
            </Field>
            <Field label="Contact number">
              <Input value={f.contactNumber} onChange={set("contactNumber")} />
            </Field>
          </div>
          <Field label="Business address">
            <Input value={f.address} onChange={set("address")} />
          </Field>
          {error && <ErrorBox message={error} />}
          {msg && <p className="text-sm font-medium text-success">{msg}</p>}
          <div>
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              Save changes
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
