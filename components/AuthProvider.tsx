'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  authFetch,
  logOut,
  resolveRedirectSignIn,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from '@/src/lib/firebase.ts';
import type { ProfessionalProfile, UserProfile } from '@/src/types/marketplace.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: UserProfile | null;
  professional: ProfessionalProfile | null;
  unreadMessages: number;
  unreadKeilaAlerts: number;
  unreadCandidateJobAlerts: number;
  loading: boolean;
  authError: string | null;
  popupBlocked: boolean;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [professional, setProfessional] = useState<ProfessionalProfile | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadKeilaAlerts, setUnreadKeilaAlerts] = useState(0);
  const [unreadCandidateJobAlerts, setUnreadCandidateJobAlerts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);

  const syncWithBackend = useCallback(async (fbUser: FirebaseUser | null) => {
    if (!fbUser) {
      setUser(null);
      setProfessional(null);
      setUnreadMessages(0);
      setUnreadKeilaAlerts(0);
      setUnreadCandidateJobAlerts(0);
      setLoading(false);
      return;
    }

    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Erro ao autenticar utilizador.');
        setUser(null);
        setProfessional(null);
      } else {
        setUser(data.user);
        setProfessional(data.professional);
        setUnreadMessages(data.unreadMessages ?? 0);
        setUnreadKeilaAlerts(data.unreadKeilaAlerts ?? 0);
        setUnreadCandidateJobAlerts(data.unreadCandidateJobAlerts ?? 0);
        setAuthError(null);
        setPopupBlocked(false);
      }
    } catch {
      setAuthError('Não foi possível sincronizar a sessão.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void resolveRedirectSignIn().catch(() => {
      // Redirect sign-in resolution errors are handled via onAuthStateChanged or explicit sign-in
    });
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      void syncWithBackend(fbUser);
    });
    return () => unsubscribe();
  }, [syncWithBackend]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    setPopupBlocked(false);
    try {
      await signInWithGoogle();
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
        if (!isInIframe) {
          try {
            await signInWithGoogleRedirect();
            return;
          } catch {
            // Fall through to helpful user prompt
          }
        }
        setPopupBlocked(true);
        setAuthError(
          'O navegador bloqueou a janela de início de sessão Google. Permita popups para este site ou abra a aplicação num novo separador para entrar.',
        );
        return;
      }
      setAuthError('Não foi possível iniciar sessão com Google. Tente novamente.');
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
    setUser(null);
    setProfessional(null);
    setUnreadMessages(0);
    setUnreadKeilaAlerts(0);
    setUnreadCandidateJobAlerts(0);
    setAuthError(null);
    setPopupBlocked(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    await syncWithBackend(auth.currentUser);
  }, [syncWithBackend]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setPopupBlocked(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        professional,
        unreadMessages,
        unreadKeilaAlerts,
        unreadCandidateJobAlerts,
        loading,
        authError,
        popupBlocked,
        signIn,
        signOutUser,
        refreshProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
