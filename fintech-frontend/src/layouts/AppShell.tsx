import { ReactNode, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  BookOpen,
  Building2,
  FileCode2,
  Link2,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  ScrollText,
  UserCircle,
  Store,
  BarChart3,
  Wallet,
  BadgeIndianRupee,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface Item {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}
const ic = "h-4 w-4";
const ADMIN: Item[] = [
  {
    to: "/admin",
    label: "Dashboard",
    icon: <LayoutDashboard className={ic} />,
    end: true,
  },
  {
    to: "/admin/merchants",
    label: "Merchants",
    icon: <Store className={ic} />,
  },
  { to: "/admin/qr-codes", label: "QR codes", icon: <QrCode className={ic} /> },
  {
    to: "/admin/payment-sources",
    label: "Payment sources",
    icon: <Landmark className={ic} />,
  },
  {
    to: "/admin/merchant-rates",
    label: "Merchant rates",
    icon: <BadgeIndianRupee className={ic} />,
  },
  {
    to: "/admin/transactions",
    label: "Transactions",
    icon: <Receipt className={ic} />,
  },
  {
    to: "/admin/notifications",
    label: "Notifications",
    icon: <Bell className={ic} />,
  },
  {
    to: "/admin/parsers",
    label: "Parsers",
    icon: <ScrollText className={ic} />,
  },
  {
    to: "/admin/reports",
    label: "Reports",
    icon: <BarChart3 className={ic} />,
  },
  {
    to: "/admin/profile",
    label: "My profile",
    icon: <UserCircle className={ic} />,
  },
];
const MERCHANT: Item[] = [
  {
    to: "/merchant",
    label: "Dashboard",
    icon: <LayoutDashboard className={ic} />,
    end: true,
  },
  {
    to: "/merchant/payment-links",
    label: "Payment links",
    icon: <Link2 className={ic} />,
  },
  {
    to: "/merchant/transactions",
    label: "All transactions",
    icon: <Receipt className={ic} />,
  },
  {
    to: "/merchant/reports",
    label: "Reports",
    icon: <BarChart3 className={ic} />,
  },
  {
    to: "/merchant/api-docs",
    label: "API documentation",
    icon: <FileCode2 className={ic} />,
  },
  {
    to: "/merchant/api-keys",
    label: "API keys",
    icon: <KeyRound className={ic} />,
  },
  {
    to: "/merchant/business-profile",
    label: "Business profile",
    icon: <Building2 className={ic} />,
  },
  {
    to: "/merchant/rate",
    label: "My rate",
    icon: <BadgeIndianRupee className={ic} />,
  },
  {
    to: "/merchant/profile",
    label: "My profile",
    icon: <UserCircle className={ic} />,
  },
];

export default function AppShell({ role }: { role: "ADMIN" | "MERCHANT" }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const items = role === "ADMIN" ? ADMIN : MERCHANT;

  return (
    <div className="min-h-screen md:flex">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar text-sidebar-foreground transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center gap-2 px-5 py-5">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-primary text-primary-foreground">
            <Wallet className="h-4 w-4" />
          </span>
          <div>
            <p className="text-base font-bold leading-none text-white">
              RoutePay
            </p>
            <p className="mt-1 text-xs opacity-70">
              {role === "ADMIN" ? "Admin panel" : "Merchant panel"}
            </p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {items.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              end={i.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-sidebar-accent",
                  isActive && "bg-sidebar-accent text-white",
                )
              }
            >
              {i.icon}
              {i.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4">
          <p className="truncate text-xs opacity-70">{user?.email}</p>
          <button
            onClick={async () => {
              await logout();
              nav("/login");
            }}
            className="mt-2 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-sidebar-accent"
          >
            <LogOut className={ic} /> Sign out
          </button>
        </div>
      </aside>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-3 border-b bg-card px-4 py-3 md:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <BookOpen className="hidden" />
          <span className="font-bold">RoutePay</span>
        </header>
        <main className="mx-auto w-full max-w-[96rem] p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
