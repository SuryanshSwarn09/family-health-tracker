import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUserDto, TextSize } from '@fht/shared';
import { ApiError, apiRequest, setCsrfToken } from '../lib/api';

interface AuthContextValue {
  user: AuthUserDto | null;
  loading: boolean;
  setSessionUser: (user: AuthUserDto | null, csrfToken?: string | null) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  applyTextSize: (size: TextSize) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [loading, setLoading] = useState(true);

  const applyTextSize = useCallback((size: TextSize) => {
    document.documentElement.dataset.textSize = size;
  }, []);

  const setSessionUser = useCallback(
    (nextUser: AuthUserDto | null, csrfToken?: string | null) => {
      setUser(nextUser);
      if (csrfToken !== undefined) {
        setCsrfToken(csrfToken);
      }
      if (nextUser) {
        applyTextSize(nextUser.textSize);
      }
    },
    [applyTextSize],
  );

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUserDto; csrfToken: string }>('/api/v1/auth/me');
      setSessionUser(data.user, data.csrfToken);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSessionUser(null, null);
      } else {
        setSessionUser(null, null);
      }
    } finally {
      setLoading(false);
    }
  }, [setSessionUser]);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setSessionUser(null, null);
    }
  }, [setSessionUser]);

  return (
    <AuthContext.Provider value={{ user, loading, setSessionUser, refreshMe, logout, applyTextSize }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
