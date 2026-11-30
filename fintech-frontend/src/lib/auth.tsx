import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, registerAuthLost, setToken } from "./api";

export interface AuthUser {
  id: string;
  email: string;
  role: "ADMIN" | "MERCHANT";
  merchantId: string | null;
}
interface Ctx {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}
const AuthContext = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthContext);
export const homeFor = (role: AuthUser["role"]) =>
  role === "ADMIN" ? "/admin" : "/merchant";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    registerAuthLost(() => {
      setUser(null);
      qc.clear();
    });
    api
      .post("/auth/refresh")
      .then((r) => {
        setToken(r.data.accessToken);
        setUser(r.data.user);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [qc]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api.post("/auth/login", { email, password });
    setToken(r.data.accessToken);
    setUser(r.data.user);
    return r.data.user as AuthUser;
  }, []);

  const logout = useCallback(async () => {
    await api.post("/auth/logout").catch(() => undefined);
    setToken(null);
    setUser(null);
    qc.clear();
  }, [qc]);

  const value = useMemo(
    () => ({ user, loading, login, logout }),
    [user, loading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
