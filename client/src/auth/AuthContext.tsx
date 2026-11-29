import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, setCsrfToken, type ApiUser } from "@/lib/api";

interface Session {
  user: ApiUser | null;
  csrfToken: string | null;
}

interface AuthValue {
  status: "loading" | "ready";
  user: ApiUser | null;
  isAdmin: boolean;
  login: (identifier: string, password: string) => Promise<ApiUser>;
  register: (username: string, email: string, password: string) => Promise<ApiUser>;
  logout: () => Promise<void>;
  updateProfile: (bio: string, socialUrl: string) => Promise<ApiUser>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "ready">("loading");
  const [user, setUser] = useState<ApiUser | null>(null);

  const apply = useCallback((session: Session) => {
    setCsrfToken(session.csrfToken);
    setUser(session.user);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<Session>("/api/auth/me", controller.signal)
      .then(apply)
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setStatus("ready");
      });
    return () => controller.abort();
  }, [apply]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const session = await api.post<Session>("/api/auth/login", { identifier, password });
      apply(session);
      return session.user as ApiUser;
    },
    [apply]
  );

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      const session = await api.post<Session>("/api/auth/register", { username, email, password });
      apply(session);
      return session.user as ApiUser;
    },
    [apply]
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      apply({ user: null, csrfToken: null });
    }
  }, [apply]);

  const updateProfile = useCallback(async (bio: string, socialUrl: string) => {
    const res = await api.post<{ user: ApiUser }>("/api/auth/profile", { bio, socialUrl });
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      isAdmin: user?.role === "superadmin",
      login,
      register,
      logout,
      updateProfile,
    }),
    [status, user, login, register, logout, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
