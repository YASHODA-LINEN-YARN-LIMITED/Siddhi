import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { LangCode } from '../i18n/translations';
import {
  setMemorySessionToken,
  getMemorySessionToken,
  setStaticLocalMode,
  isStaticLocalMode,
} from '../services/siddhiApi';
import {
  localAuthLogin,
  localAuthSetup,
  localUpdatePreferences,
} from '../services/localSiddhiEngine';

export interface DbUserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  preferredLang: LangCode;
}

interface AuthContextValue {
  profile: DbUserProfile | null;
  isAuthenticated: boolean;
  loading: boolean;
  needsSetup: boolean;
  authError: string | null;
  lang: LangCode;
  signInWithPassword: (username: string, password: string) => Promise<void>;
  setupAdminAccount: (username: string, password: string) => Promise<void>;
  signOut: () => void;
  updatePreferences: (updates: { role?: string; preferredLang?: LangCode }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<DbUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lang, setLang] = useState<LangCode>('en');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/auth/status');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          setStaticLocalMode(false);
          if (active) setNeedsSetup(!data.configured);
        } else {
          // Static host (e.g. GitHub Pages) — automatically activate local browser engine
          setStaticLocalMode(true);
          if (active) setNeedsSetup(false);
        }
      } catch {
        setStaticLocalMode(true);
        if (active) setNeedsSetup(false);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const applySignedInUser = useCallback((token: string, user: DbUserProfile) => {
    setMemorySessionToken(token);
    setProfile(user);
    setNeedsSetup(false);
    setAuthError(null);
    if (user.preferredLang === 'bn' || user.preferredLang === 'hi' || user.preferredLang === 'en') {
      setLang(user.preferredLang);
    }
  }, []);

  const signInWithPassword = useCallback(
    async (username: string, password: string) => {
      setAuthError(null);

      if (isStaticLocalMode()) {
        try {
          const data = await localAuthLogin(username, password);
          applySignedInUser(data.token, data.user);
          return;
        } catch (err: any) {
          const msg = err?.message || 'Invalid username or password.';
          setAuthError(msg);
          throw err;
        }
      }

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          // Automatically fall back to static browser engine (GitHub Pages)
          setStaticLocalMode(true);
          const localData = await localAuthLogin(username, password);
          applySignedInUser(localData.token, localData.user);
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data.error || 'Invalid username or password.';
          setAuthError(msg);
          throw new Error(msg);
        }
        applySignedInUser(data.token, data.user);
      } catch (err: any) {
        if (err instanceof TypeError) {
          // Network unreachable — fall back to static browser engine
          setStaticLocalMode(true);
          const localData = await localAuthLogin(username, password);
          applySignedInUser(localData.token, localData.user);
          return;
        }
        if (!authError) setAuthError(err?.message || 'Sign in failed.');
        throw err;
      }
    },
    [applySignedInUser, authError]
  );

  const setupAdminAccount = useCallback(
    async (username: string, password: string) => {
      setAuthError(null);
      if (isStaticLocalMode()) {
        const localData = await localAuthSetup(username, password);
        applySignedInUser(localData.token, localData.user);
        return;
      }
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setStaticLocalMode(true);
        const localData = await localAuthSetup(username, password);
        applySignedInUser(localData.token, localData.user);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Could not initialize admin account.';
        setAuthError(msg);
        throw new Error(msg);
      }
      applySignedInUser(data.token, data.user);
    },
    [applySignedInUser]
  );

  const signOut = useCallback(() => {
    setMemorySessionToken(null);
    setProfile(null);
    setAuthError(null);
  }, []);

  const updatePreferences = useCallback(async (updates: { role?: string; preferredLang?: LangCode }) => {
    if (updates.preferredLang) setLang(updates.preferredLang);
    const token = getMemorySessionToken();
    if (!token) return;
    if (isStaticLocalMode()) {
      const data = await localUpdatePreferences(updates);
      if (data.user) setProfile(data.user);
      return;
    }
    try {
      const res = await fetch('/api/auth/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) setProfile(data.user);
      }
    } catch (err) {
      console.error('Preference update error:', err);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        profile,
        isAuthenticated: Boolean(profile && getMemorySessionToken()),
        loading,
        needsSetup,
        authError,
        lang,
        signInWithPassword,
        setupAdminAccount,
        signOut,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
