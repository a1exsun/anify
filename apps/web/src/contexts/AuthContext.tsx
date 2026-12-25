import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { getCurrentAuthUser, subscribeAuthState } from "@/lib/auth/current-user";

interface User {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  refreshUser: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isLoading: true,
  refreshUser: () => undefined,
});

function toUser(currentUser: ReturnType<typeof getCurrentAuthUser>): User | null {
  return currentUser
    ? {
        uid: currentUser.uid,
        email: currentUser.email,
        displayName: currentUser.displayName,
      }
    : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => toUser(getCurrentAuthUser()));
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(() => {
    setUser(toUser(getCurrentAuthUser()));
  }, []);

  useEffect(() => subscribeAuthState((currentUser) => {
    setUser(toUser(currentUser));
    setIsLoading(false);
  }), []);

  return (
    <AuthContext.Provider value={{ user, isLoading, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
