import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { AdminInvite, AdminRecord, SupplierRecord } from '../types';
import { auth, db, OWNER_ADMIN_EMAIL } from '../lib/firebase';

export type AuthIntent = 'user' | 'supplier';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  adminRecord: AdminRecord | null;
  supplierRecord: SupplierRecord | null;
  pendingInvite: AdminInvite | null;
  refreshRoles: () => Promise<void>;
  signInWithGoogle: (intent?: AuthIntent) => Promise<void>;
  signInEmail: (email: string, password: string, intent?: AuthIntent) => Promise<void>;
  registerEmail: (name: string, email: string, password: string, intent?: AuthIntent) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  acceptPendingInvite: () => Promise<void>;
  signOut: () => Promise<void>;
  authModalOpen: boolean;
  authIntent: AuthIntent;
  setAuthIntent: (intent: AuthIntent) => void;
  postAuthRedirect: AuthIntent | null;
  clearPostAuthRedirect: () => void;
  openAuthModal: (intent?: AuthIntent) => void;
  closeAuthModal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const userRef = doc(db, 'users', user.uid);
  const existing = await getDoc(userRef);
  if (!existing.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'Traveler').slice(0, 120),
      photoUrl: (user.photoURL || '').slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  const privRef = doc(db, 'users', user.uid, 'private', 'profile');
  const privSnap = await getDoc(privRef);
  if (!privSnap.exists() && user.email) {
    await setDoc(privRef, {
      uid: user.uid,
      email: user.email,
      preferredCurrency: 'AED',
      updatedAt: serverTimestamp(),
    });
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [supplierRecord, setSupplierRecord] = useState<SupplierRecord | null>(null);
  const [pendingInvite, setPendingInvite] = useState<AdminInvite | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authIntent, setAuthIntent] = useState<AuthIntent>('user');
  const [postAuthRedirect, setPostAuthRedirect] = useState<AuthIntent | null>(null);

  const loadRolesForUser = useCallback(async (u: User | null) => {
    if (!u) {
      setAdminRecord(null);
      setSupplierRecord(null);
      setPendingInvite(null);
      return;
    }

    try {
      await ensureUserProfile(u);
    } catch {
      // Allow UI to continue smoothly if user email is not yet verified
    }

    // Bootstrap owner super_admin record cleanly when email matches & is verified
    try {
      const adminRef = doc(db, 'admins', u.uid);
      const adminSnap = await getDoc(adminRef);
      if (adminSnap.exists()) {
        setAdminRecord(adminSnap.data() as AdminRecord);
      } else if (u.emailVerified && u.email?.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()) {
        const record: Omit<AdminRecord, 'createdAt'> = {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName || 'Rango Owner',
          role: 'super_admin',
        };
        await setDoc(adminRef, { ...record, createdAt: serverTimestamp() });
        setAdminRecord(record);
      } else {
        setAdminRecord(null);
      }
    } catch {
      setAdminRecord(null);
    }

    // Check for any pending invitation-only admin grant matching verified email
    if (u.emailVerified && u.email) {
      try {
        const invQ = query(
          collection(db, 'adminInvites'),
          where('email', '==', u.email.toLowerCase()),
          where('status', '==', 'pending'),
          limit(1),
        );
        const invSnap = await getDocs(invQ);
        setPendingInvite(invSnap.empty ? null : (invSnap.docs[0].data() as AdminInvite));
      } catch {
        setPendingInvite(null);
      }
    } else {
      setPendingInvite(null);
    }

    // Check owning supplier record
    try {
      const supQ = query(
        collection(db, 'suppliers'),
        where('ownerUid', '==', u.uid),
        limit(1),
      );
      const supSnap = await getDocs(supQ);
      setSupplierRecord(supSnap.empty ? null : (supSnap.docs[0].data() as SupplierRecord));
    } catch {
      setSupplierRecord(null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      await loadRolesForUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, [loadRolesForUser]);

  const refreshRoles = useCallback(async () => {
    await loadRolesForUser(auth.currentUser);
  }, [loadRolesForUser]);

  const signInWithGoogle = async (intent: AuthIntent = authIntent) => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
    setAuthModalOpen(false);
    setPostAuthRedirect(intent);
  };

  const signInEmail = async (email: string, password: string, intent: AuthIntent = authIntent) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
    setAuthModalOpen(false);
    setPostAuthRedirect(intent);
  };

  const registerEmail = async (
    name: string,
    email: string,
    password: string,
    intent: AuthIntent = authIntent,
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: name.trim().slice(0, 120) });
    await sendEmailVerification(cred.user);
    setAuthModalOpen(false);
    setPostAuthRedirect(intent);
  };

  const sendResetEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const acceptPendingInvite = async () => {
    if (!auth.currentUser || !pendingInvite || !auth.currentUser.email) return;
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', auth.currentUser.uid), {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email.toLowerCase(),
      displayName: auth.currentUser.displayName || auth.currentUser.email.split('@')[0],
      role: pendingInvite.role,
      inviteId: pendingInvite.inviteId,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminInvites', pendingInvite.inviteId), {
      status: 'accepted',
      acceptedByUid: auth.currentUser.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await refreshRoles();
  };

  const signOut = async () => {
    await fbSignOut(auth);
  };

  const openAuthModal = useCallback((intent: AuthIntent = 'user') => {
    setAuthIntent(intent);
    setAuthModalOpen(true);
  }, []);

  const clearPostAuthRedirect = useCallback(() => {
    setPostAuthRedirect(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        adminRecord,
        supplierRecord,
        pendingInvite,
        refreshRoles,
        signInWithGoogle,
        signInEmail,
        registerEmail,
        sendResetEmail,
        resendVerification,
        acceptPendingInvite,
        signOut,
        authModalOpen,
        authIntent,
        setAuthIntent,
        postAuthRedirect,
        clearPostAuthRedirect,
        openAuthModal,
        closeAuthModal: () => setAuthModalOpen(false),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
