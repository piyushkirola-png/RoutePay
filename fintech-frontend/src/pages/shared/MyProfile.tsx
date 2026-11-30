import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, errMsg } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dt } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorBox, Field, PageHeader } from "@/components/common";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(10, "Use at least 10 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    path: ["confirm"],
    message: "Passwords do not match",
  });

export default function MyProfile() {
  const { logout } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState("");
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await api.get("/auth/me")).data,
  });
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>(
    { resolver: zodResolver(schema) },
  );

  return (
    <>
      <PageHeader title="My profile" description="Your account and password" />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Email</p>
              <p className="font-medium">{me.data?.email ?? "…"}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Role</p>
              <p className="font-medium">
                {me.data?.role === "ADMIN" ? "Administrator" : "Merchant"}
              </p>
            </div>
            {me.data?.merchant && (
              <div>
                <p className="text-muted-foreground">Merchant</p>
                <p className="font-medium">
                  {me.data.merchant.name} ({me.data.merchant.code})
                </p>
              </div>
            )}
            <div>
              <p className="text-muted-foreground">Last sign-in</p>
              <p className="font-medium">{dt(me.data?.lastLoginAt)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="max-w-sm space-y-4"
              onSubmit={handleSubmit(async (v) => {
                setError("");
                try {
                  await api.post("/auth/change-password", {
                    currentPassword: v.currentPassword,
                    newPassword: v.newPassword,
                  });
                  await logout();
                  nav("/login");
                } catch (e) {
                  setError(errMsg(e));
                }
              })}
            >
              <Field
                label="Current password"
                error={formState.errors.currentPassword?.message}
              >
                <Input
                  type="password"
                  autoComplete="current-password"
                  {...register("currentPassword")}
                />
              </Field>
              <Field
                label="New password"
                error={formState.errors.newPassword?.message}
                hint="At least 10 characters"
              >
                <Input
                  type="password"
                  autoComplete="new-password"
                  {...register("newPassword")}
                />
              </Field>
              <Field
                label="Confirm new password"
                error={formState.errors.confirm?.message}
              >
                <Input
                  type="password"
                  autoComplete="new-password"
                  {...register("confirm")}
                />
              </Field>
              {error && <ErrorBox message={error} />}
              <p className="text-xs text-muted-foreground">
                You will be signed out on every device after changing your
                password.
              </p>
              <Button type="submit" disabled={formState.isSubmitting}>
                Change password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
