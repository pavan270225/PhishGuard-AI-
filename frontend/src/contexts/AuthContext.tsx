import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { login, getMe, User, TokenResponse } from "../api";

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  isLoading: boolean;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("pg_token");
    if (stored) {
      setToken(stored);
      getMe()
        .then(setUser)
        .catch(() => {
          localStorage.removeItem("pg_token");
          setToken(null);
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const doLogin = async (username: string, password: string) => {
    const res: TokenResponse = await login({ username, password });
    localStorage.setItem("pg_token", res.access_token);
    setToken(res.access_token);
    const u = await getMe();
    setUser(u);
  };

  const doLogout = () => {
    localStorage.removeItem("pg_token");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, login: doLogin, logout: doLogout, isLoading, isAuthenticated: !!token }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
