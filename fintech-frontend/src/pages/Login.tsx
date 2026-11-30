import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Wallet } from "lucide-react";
import { homeFor, useAuth } from "@/lib/auth";
import { errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorBox, Field } from "@/components/common";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export default function Login() {
  const { user, loading, login } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>(
    { resolver: zodResolver(schema) },
  );

  if (!loading && user) return <Navigate to={homeFor(user.role)} replace />;

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-primary text-primary-foreground">
            <Wallet className="h-5 w-5" />
          </span>
          <span className="text-xl font-bold text-white">RoutePay</span>
        </div>
        <div>
          <h2 className="max-w-md text-3xl font-bold leading-tight text-white">
            Every UPI payment, matched to the right merchant.
          </h2>
          <p className="mt-3 max-w-md text-sm opacity-80">
            Collect through your own QR codes and see each payment as soon as
            the bank's alert arrives.
          </p>
        </div>
        <p className="text-xs opacity-60">Admins and merchants sign in here.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardContent className="p-6">
            <h1 className="text-xl font-bold">Sign in</h1>
            <p className="mb-5 mt-1 text-sm text-muted-foreground">
              Use the email and password you were given.
            </p>
            <form
              className="space-y-4"
              onSubmit={handleSubmit(async (v) => {
                setError("");
                try {
                  const u = await login(v.email, v.password);
                  nav(homeFor(u.role), { replace: true });
                } catch (e) {
                  setError(errMsg(e));
                }
              })}
            >
              <Field label="Email" error={formState.errors.email?.message}>
                <Input
                  type="email"
                  autoComplete="username"
                  {...register("email")}
                />
              </Field>
              <Field
                label="Password"
                error={formState.errors.password?.message}
              >
                <Input
                  type="password"
                  autoComplete="current-password"
                  {...register("password")}
                />
              </Field>
              {error && <ErrorBox message={error} />}
              <Button
                type="submit"
                className="w-full"
                disabled={formState.isSubmitting}
              >
                {formState.isSubmitting ? "Signing in…" : "Sign in"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
