import { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { homeFor, useAuth } from "@/lib/auth";
import AppShell from "@/layouts/AppShell";
import Login from "@/pages/Login";
import Dashboard from "@/pages/shared/Dashboard";
import Transactions from "@/pages/shared/Transactions";
import Reports from "@/pages/shared/Reports";
import MyProfile from "@/pages/shared/MyProfile";
import Merchants from "@/pages/admin/Merchants";
import MerchantDetail from "@/pages/admin/MerchantDetail";
import QrCodes from "@/pages/admin/QrCodes";
import PaymentSources from "@/pages/admin/PaymentSources";
import Notifications from "@/pages/admin/Notifications";
import Parsers from "@/pages/admin/Parsers";
import ApiDocs from "@/pages/merchant/ApiDocs";
import ApiKeys from "@/pages/merchant/ApiKeys";
import BusinessProfile from "@/pages/merchant/BusinessProfile";
import PaymentLinks from "@/pages/merchant/PaymentLinks";
import PayPage from "@/pages/public/PayPage";
import MerchantRates from "@/pages/admin/MerchantRates";
import MerchantRate from "@/pages/merchant/MerchantRate";

// Route guards only shape navigation. The backend enforces every permission.
function Guard({
  role,
  children,
}: {
  role: "ADMIN" | "MERCHANT";
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? homeFor(user.role) : "/login"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />

      <Route
        path="/admin"
        element={
          <Guard role="ADMIN">
            <AppShell role="ADMIN" />
          </Guard>
        }
      >
        <Route index element={<Dashboard scope="admin" />} />
        <Route path="merchants" element={<Merchants />} />
        <Route path="merchants/:id" element={<MerchantDetail />} />
        <Route path="qr-codes" element={<QrCodes />} />
        <Route path="payment-sources" element={<PaymentSources />} />
        <Route path="merchant-rates" element={<MerchantRates />} />
        <Route path="transactions" element={<Transactions scope="admin" />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="parsers" element={<Parsers />} />
        <Route path="reports" element={<Reports scope="admin" />} />
        <Route path="profile" element={<MyProfile />} />
      </Route>

      <Route
        path="/merchant"
        element={
          <Guard role="MERCHANT">
            <AppShell role="MERCHANT" />
          </Guard>
        }
      >
        <Route index element={<Dashboard scope="merchant" />} />
        <Route
          path="transactions"
          element={<Transactions scope="merchant" />}
        />
        <Route path="reports" element={<Reports scope="merchant" />} />
        <Route path="api-docs" element={<ApiDocs />} />
        <Route path="api-keys" element={<ApiKeys />} />
        <Route path="payment-links" element={<PaymentLinks />} />
        <Route path="business-profile" element={<BusinessProfile />} />
        <Route path="rate" element={<MerchantRate />} />
        <Route path="profile" element={<MyProfile />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  );
}
