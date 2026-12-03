import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
  withCredentials: true,
});

let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;
export const setToken = (t: string | null) => {
  accessToken = t;
};
export const registerAuthLost = (fn: () => void) => {
  onAuthLost = fn;
};

api.interceptors.request.use((c) => {
  if (accessToken) c.headers.Authorization = `Bearer ${accessToken}`;
  return c;
});

const NO_REFRESH = ["/auth/login", "/auth/refresh", "/auth/logout"];

let refreshing: Promise<string | null> | null = null;
api.interceptors.response.use(
  (r) => r,
  async (err: AxiosError) => {
    const orig = err.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;
    if (
      err.response?.status === 401 &&
      orig &&
      !orig._retry &&
      !NO_REFRESH.some((p) => orig.url?.includes(p))
    ) {
      orig._retry = true;
      refreshing ??= api
        .post("/auth/refresh")
        .then((r) => {
          setToken(r.data.accessToken);
          return r.data.accessToken as string;
        })
        .catch(() => {
          setToken(null);
          return null;
        })
        .finally(() => {
          refreshing = null;
        });
      const t = await refreshing;
      if (t) {
        orig.headers.Authorization = `Bearer ${t}`;
        return api(orig);
      }
      onAuthLost?.();
    }
    return Promise.reject(err);
  },
);

export function errMsg(e: unknown): string {
  const d = (
    e as AxiosError<{
      error?: { message?: string; details?: Record<string, string[]> };
    }>
  )?.response?.data?.error;
  if (d?.details && typeof d.details === "object") {
    const first = Object.entries(d.details)[0];
    if (first) return `${first[0]}: ${first[1]?.[0] ?? d.message}`;
  }
  return d?.message ?? "Something went wrong. Please try again.";
}

export async function download(
  url: string,
  params: Record<string, unknown>,
  filename: string,
) {
  const r = await api.get(url, { params, responseType: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.data);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
