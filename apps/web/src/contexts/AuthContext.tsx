import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { forgetConnectionsOfOthers } from "@/create/connection";
import { getCurrentAuthUser, subscribeAuthState } from "@/lib/auth/current-user";

interface User {
  uid: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isLoading: true,
});

function toUser(currentUser: ReturnType<typeof getCurrentAuthUser>): User | null {
  return currentUser
    ? {
        uid: currentUser.uid,
      }
    : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => toUser(getCurrentAuthUser()));
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => subscribeAuthState((currentUser) => {
    forgetConnectionsOfOthers(currentUser?.uid);
    setUser(toUser(currentUser));
    setIsLoading(false);
  }), []);

  return (
    <AuthContext.Provider value={{ user, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
