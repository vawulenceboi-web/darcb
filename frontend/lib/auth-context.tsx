'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

export interface User {
  email: string;
  verified: boolean;
  registration_id?: string | null;
}

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  verifyOtp: (otp: string, email?: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  resendOtp: (email?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const fetchJson = async <T,>(url: string, options?: RequestInit) => {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) {
          if (active) {
            setUser(null);
          }
          return;
        }
        const data = (await res.json()) as { user: User };
        if (active) {
          setUser(data.user);
        }
      } catch (error) {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };
    loadUser();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      await fetchJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setPendingEmail(email);
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOtp = async (otp: string, email?: string) => {
    setIsLoading(true);
    try {
      const targetEmail = email || pendingEmail;
      if (!targetEmail) {
        throw new Error('Email is required for verification');
      }

      const data = await fetchJson<{ user: User }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, otp }),
      });

      setUser(data.user);
      setPendingEmail(null);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await fetchJson('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setPendingEmail(null);
  };

  const changePassword = async (oldPassword: string, newPassword: string) => {
    setIsLoading(true);
    try {
      await fetchJson('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword, newPassword }),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const deleteAccount = async () => {
    setIsLoading(true);
    try {
      await fetchJson('/api/auth/delete', { method: 'DELETE' });
      setUser(null);
      setPendingEmail(null);
    } finally {
      setIsLoading(false);
    }
  };

  const resendOtp = async (email?: string) => {
    setIsLoading(true);
    try {
      const targetEmail = email || pendingEmail;
      if (!targetEmail) {
        throw new Error('Email is required');
      }
      await fetchJson('/api/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        verifyOtp,
        logout,
        changePassword,
        deleteAccount,
        resendOtp,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
