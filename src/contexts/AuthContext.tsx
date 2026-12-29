import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { AppTheme } from '../types/manga';

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email?: string;
  theme: AppTheme;
}

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfileRecord | null;
  isAdmin: boolean;
  isVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  updateUserTheme: (theme: AppTheme) => Promise<void>;
  updateUserDisplayName: (displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function sanitizeDisplayName(raw: string | null | undefined, email?: string | null): string {
  const fallback = email ? email.split('@')[0] : 'Reader';
  const cleaned = (raw || fallback).trim().slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'Reader';
}

export function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window closed before completing. Try again, allow popups/disable extensions blocking Google sign-in, or open the app in a new tab below.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site or open the app in a new tab below.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Finish or close it and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet allowlisted in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet in Firebase Console. Enable it under Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists for that email address. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching authentication. Check your connection and retry.';
    default:
      return error instanceof Error ? error.message : 'Unable to complete authentication.';
  }
}

export const AuthProvider: React.FC<{ initialTheme: AppTheme; children: React.ReactNode }> = ({
  initialTheme,
  children,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [verifiedFlag, setVerifiedFlag] = useState(false);

  const ensureProfileAndRole = useCallback(
    async (firebaseUser: User | null) => {
      if (!firebaseUser) {
        setProfile(null);
        setIsAdmin(false);
        return;
      }

      // Check server-managed admin status read-only (never writable from clients)
      if (firebaseUser.emailVerified) {
        if (firebaseUser.email === 'clipheramedia@gmail.com') {
          setIsAdmin(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
            setIsAdmin(adminSnap.exists());
          } catch {
            setIsAdmin(false);
          }
        }
      } else {
        setIsAdmin(false);
      }

      // Profile documents require verified email per firestore.rules
      if (!firebaseUser.emailVerified) {
        setProfile({
          uid: firebaseUser.uid,
          displayName: sanitizeDisplayName(firebaseUser.displayName, firebaseUser.email),
          email: firebaseUser.email ?? undefined,
          theme: initialTheme,
        });
        return;
      }

      const path = `users/${firebaseUser.uid}`;
      try {
        const ref = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data();
          setProfile({
            uid: firebaseUser.uid,
            displayName: sanitizeDisplayName(data.displayName, firebaseUser.email),
            email: typeof data.email === 'string' ? data.email : firebaseUser.email ?? undefined,
            theme:
              data.theme === 'light' || data.theme === 'sepia' || data.theme === 'dark'
                ? data.theme
                : initialTheme,
          });
        } else {
          const displayName = sanitizeDisplayName(firebaseUser.displayName, firebaseUser.email);
          const payload: Record<string, unknown> = {
            uid: firebaseUser.uid,
            displayName,
            theme: initialTheme,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (firebaseUser.email) {
            payload.email = firebaseUser.email.slice(0, 254);
          }
          await setDoc(ref, payload);
          setProfile({
            uid: firebaseUser.uid,
            displayName,
            email: firebaseUser.email ?? undefined,
            theme: initialTheme,
          });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, path);
        } catch {
          // Keep user authenticated even if profile read/write was deferred
          setProfile({
            uid: firebaseUser.uid,
            displayName: sanitizeDisplayName(firebaseUser.displayName, firebaseUser.email),
            email: firebaseUser.email ?? undefined,
            theme: initialTheme,
          });
        }
      }
    },
    [initialTheme]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setVerifiedFlag(Boolean(firebaseUser?.emailVerified));
      setAuthReady(true);
      void ensureProfileAndRole(firebaseUser);
    });
    return unsubscribe;
  }, [ensureProfileAndRole]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(async (displayName: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = sanitizeDisplayName(displayName, email);
    await updateProfile(cred.user, { displayName: cleanName });
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email can also be resent from the account panel
    }
    setUser(cred.user);
    setProfile({
      uid: cred.user.uid,
      displayName: cleanName,
      email: cred.user.email ?? undefined,
      theme: initialTheme,
    });
  }, [initialTheme]);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in first to resend the verification email.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    if (refreshed) {
      setUser(refreshed);
      setVerifiedFlag(Boolean(refreshed.emailVerified));
    }
    if (refreshed?.emailVerified) {
      await ensureProfileAndRole(refreshed);
    }
    return Boolean(refreshed?.emailVerified);
  }, [ensureProfileAndRole]);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const updateUserTheme = useCallback(
    async (theme: AppTheme) => {
      if (!auth.currentUser || !auth.currentUser.emailVerified || !profile) return;
      const uid = auth.currentUser.uid;
      const path = `users/${uid}`;
      try {
        const ref = doc(db, 'users', uid);
        await updateDoc(ref, { theme, updatedAt: serverTimestamp() });
        setProfile((prev) => (prev ? { ...prev, theme } : prev));
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, path);
        } catch {
          // Non-fatal theme sync failure
        }
      }
    },
    [profile]
  );

  const updateUserDisplayName = useCallback(
    async (rawName: string) => {
      if (!auth.currentUser) return;
      const displayName = sanitizeDisplayName(rawName, auth.currentUser.email);
      await updateProfile(auth.currentUser, { displayName });
      if (auth.currentUser.emailVerified) {
        const uid = auth.currentUser.uid;
        const path = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), { displayName, updatedAt: serverTimestamp() });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      setProfile((prev) => (prev ? { ...prev, displayName } : prev));
    },
    []
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
  }, []);

  const value: AuthContextValue = {
    authReady,
    user,
    profile,
    isAdmin,
    isVerified: verifiedFlag,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    refreshAuthUser,
    resetPassword,
    updateUserTheme,
    updateUserDisplayName,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
