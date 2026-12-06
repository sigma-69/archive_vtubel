import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, setCsrfToken, type ApiUser, type CommissionStatus } from "@/lib/api";

interface Session {
  user: ApiUser | null;
  csrfToken: string | null;
}

export interface ProfilePatch {
  displayName?: string;
  bio: string;
  socialUrl: string;
  commissionStatus?: CommissionStatus;
}

interface AuthValue {
  status: "loading" | "ready";
  user: ApiUser | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSystemAdmin: boolean;
  isMod: boolean;
  isStaff: boolean;
  isArtist: boolean;
  canUploadArtwork: boolean;
  isVerified: boolean;
  login: (identifier: string, password: string) => Promise<ApiUser>;
  register: (username: string, email: string, password: string) => Promise<ApiUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<ApiUser | null>;
  updateProfile: (patch: ProfilePatch) => Promise<ApiUser>;
  updateEmail: (currentPassword: string, newEmail: string) => Promise<ApiUser>;
  uploadAvatar: (file: File) => Promise<ApiUser>;
  removeAvatar: () => Promise<ApiUser>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "ready">("loading");
  const [user, setUser] = useState<ApiUser | null>(null);

  const apply = useCallback((session: Session) => {
    setCsrfToken(session.csrfToken);
    setUser(session.user);
  }, []);

  const refreshMe = useCallback(async () => {
    const session = await api.get<Session>("/api/auth/me");
    apply(session);
    return session.user;
  }, [apply]);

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

  const updateProfile = useCallback(async (patch: ProfilePatch) => {
    const res = await api.post<{ user: ApiUser }>("/api/auth/profile", patch);
    setUser(res.user);
    return res.user;
  }, []);

  const updateEmail = useCallback(async (currentPassword: string, newEmail: string) => {
    const res = await api.post<{ user: ApiUser }>("/api/auth/email", {
      currentPassword,
      newEmail,
    });
    setUser(res.user);
    return res.user;
  }, []);

  const uploadAvatar = useCallback(async (file: File) => {
    const form = new FormData();
    form.append("avatar", file);
    const res = await api.upload<{ user: ApiUser }>("/api/auth/avatar", form);
    setUser(res.user);
    return res.user;
  }, []);

  const removeAvatar = useCallback(async () => {
    const res = await api.del<{ user: ApiUser }>("/api/auth/avatar");
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo<AuthValue>(() => {
    const role = user?.role;
    const isSuperAdmin = role === "superadmin";
    const isSystemAdmin = role === "admin" || isSuperAdmin;
    const isMod = role === "mod" || isSuperAdmin;
    const isStaff = role === "mod" || role === "admin" || isSuperAdmin;
    const isArtist = Boolean(user?.isArtist || isSuperAdmin);
    const canUploadArtwork = isArtist;
    return {
      status,
      user,
      isAdmin: isSuperAdmin,
      isSuperAdmin,
      isSystemAdmin,
      isMod,
      isStaff,
      isArtist,
      canUploadArtwork,
      isVerified: Boolean(user?.verified),
      login,
      register,
      logout,
      refreshMe,
      updateProfile,
      updateEmail,
      uploadAvatar,
      removeAvatar,
    };
  }, [
    status,
    user,
    login,
    register,
    logout,
    refreshMe,
    updateProfile,
    updateEmail,
    uploadAvatar,
    removeAvatar,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
