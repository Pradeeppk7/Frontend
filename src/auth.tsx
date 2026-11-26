import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient, AUTH_STORAGE_KEY } from './api';
import type { RegisterRequest, UpdateUserRequest, User } from './api';

type StoredAuthSession = {
  token: string;
  user: User;
};

interface AuthContextValue {
  user: User | null;
  isReady: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterRequest) => Promise<void>;
  updateProfile: (input: UpdateUserRequest) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredSession(): StoredAuthSession | null {
  const stored = localStorage.getItem(AUTH_STORAGE_KEY);

  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored) as StoredAuthSession;
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

function persistSession(session: StoredAuthSession) {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const bootstrapAuth = async () => {
      const storedSession = readStoredSession();

      if (!storedSession?.token) {
        setIsReady(true);
        return;
      }

      try {
        const response = await apiClient.me();
        persistSession({
          token: storedSession.token,
          user: response.data,
        });
        setUser(response.data);
      } catch {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        setUser(null);
      } finally {
        setIsReady(true);
      }
    };

    void bootstrapAuth();
  }, []);

  const login = async (email: string, password: string) => {
    const response = await apiClient.login({ email, password });
    persistSession(response.data);
    setUser(response.data.user);
  };

  const register = async (input: RegisterRequest) => {
    const response = await apiClient.register(input);
    persistSession(response.data);
    setUser(response.data.user);
  };

  const updateProfile = useCallback(
    async (input: UpdateUserRequest) => {
      if (!user) {
        throw new Error('You must be signed in to update your profile.');
      }
      const response = await apiClient.updateUser(user.id, input);
      const stored = readStoredSession();
      if (stored?.token) {
        persistSession({ token: stored.token, user: response.data });
      }
      setUser(response.data);
      return response.data;
    },
    [user]
  );

  const logout = () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setUser(null);
  };

  const value = useMemo(
    () => ({ user, isReady, login, register, updateProfile, logout }),
    [user, isReady, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
};
