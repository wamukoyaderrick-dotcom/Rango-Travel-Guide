import { useState } from 'react';
import { Briefcase, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

type AuthMode = 'signin' | 'signup' | 'reset';

function mapAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console. Please use Google Sign-In for now, or enable Email/Password under Authentication → Sign-in method.';
  }
  if (msg.includes('invalid-credential') || msg.includes('wrong-password')) {
    return 'Invalid email or password. Please try again.';
  }
  if (msg.includes('email-already-in-use')) {
    return 'An account already exists with this email address. Please sign in instead.';
  }
  if (msg.includes('weak-password')) {
    return 'Please choose a password with at least 6 characters.';
  }
  if (msg.includes('popup-closed-by-user')) {
    return 'Sign-in window closed before finishing.';
  }
  return msg.replace(/^Firebase:\s*/i, '');
}

export function AuthModal() {
  const {
    authModalOpen,
    authIntent,
    setAuthIntent,
    closeAuthModal,
    signInWithGoogle,
    signInEmail,
    registerEmail,
    sendResetEmail,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!authModalOpen) return null;

  const isSupplier = authIntent === 'supplier';

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInWithGoogle(authIntent);
    } catch (e) {
      setError(mapAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInEmail(email, password, authIntent);
      } else if (mode === 'signup') {
        if (name.trim().length < 2) {
          throw new Error('Please enter your full name.');
        }
        await registerEmail(name, email, password, authIntent);
      } else {
        await sendResetEmail(email);
        setNotice(
          'Password reset instructions sent if an email/password account exists for that address.',
        );
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isSupplier ? 'Supplier sign in' : 'User sign in'}
        className="w-full max-w-md bg-white border border-[#e5dfd3] p-8 relative"
      >
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="absolute right-5 top-5 p-1.5 text-[#555e6b] hover:text-[#1e293b]"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Two explicit sign-in options: User vs Supplier */}
        <div
          className="grid grid-cols-2 border border-[#e5dfd3] bg-[#f7f5f0] p-1 mb-6"
          role="tablist"
          aria-label="Account type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isSupplier}
            onClick={() => {
              setAuthIntent('user');
              setError('');
            }}
            className={`py-2 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              !isSupplier
                ? 'bg-[#1e293b] text-white'
                : 'text-[#555e6b] hover:text-[#1e293b]'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5 shrink-0" />
            Sign in as User
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSupplier}
            onClick={() => {
              setAuthIntent('supplier');
              setError('');
            }}
            className={`py-2 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              isSupplier
                ? 'bg-[#1e293b] text-white'
                : 'text-[#555e6b] hover:text-[#1e293b]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            Sign in as Supplier
          </button>
        </div>

        <h2 className="font-display text-3xl text-[#1e293b] mb-1">
          {mode === 'reset'
            ? 'Reset password'
            : isSupplier
              ? mode === 'signup'
                ? 'Create supplier account'
                : 'Supplier sign in'
              : mode === 'signup'
                ? 'Create traveler account'
                : 'User sign in'}
        </h2>
        <p className="text-xs text-[#555e6b] leading-relaxed mb-6">
          {isSupplier
            ? 'Approved suppliers manage activities, availability dates, times, and bookings. New suppliers submit an application for admin approval first.'
            : 'Book Dubai, Abu Dhabi, and Ras Al Khaimah experiences, manage tickets, and view cancellations.'}
        </p>

        {error && (
          <div className="mb-4 border border-[#b91c1c]/30 bg-[#fef2f2] px-3.5 py-2.5 text-xs text-[#991b1b] leading-relaxed">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 border border-[#166534]/30 bg-[#f0fdf4] px-3.5 py-2.5 text-xs text-[#166534] leading-relaxed">
            {notice}
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full py-2.5 px-4 border border-[#1e293b] text-[#1e293b] text-sm font-medium hover:bg-[#f7f5f0] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4.01-3.1Z" />
                <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75Z" />
              </svg>
              {isSupplier ? 'Continue with Google (Supplier)' : 'Continue with Google (User)'}
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-[#555e6b]">
              <div className="h-px flex-1 bg-[#e5dfd3]" />
              <span>or with email</span>
              <div className="h-px flex-1 bg-[#e5dfd3]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-[#1e293b] mb-1.5">Full name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amira Hassan"
                className="w-full px-3.5 py-2.5 border border-[#e5dfd3] bg-[#f7f5f0]/40 text-sm focus:outline-none focus:border-[#8b6d43]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#1e293b] mb-1.5">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 border border-[#e5dfd3] bg-[#f7f5f0]/40 text-sm focus:outline-none focus:border-[#8b6d43]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block text-xs font-medium text-[#1e293b] mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 border border-[#e5dfd3] bg-[#f7f5f0]/40 text-sm focus:outline-none focus:border-[#8b6d43]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 bg-[#1e293b] text-white text-sm font-medium hover:bg-[#0f172a] transition-colors disabled:opacity-60"
          >
            {busy
              ? 'Please wait…'
              : mode === 'signin'
                ? isSupplier
                  ? 'Sign in as Supplier'
                  : 'Sign in as User'
                : mode === 'signup'
                  ? isSupplier
                    ? 'Create Supplier Account'
                    : 'Create User Account'
                  : 'Send reset email'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#555e6b]">
          {mode === 'signin' ? (
            <>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="hover:text-[#1e293b] underline underline-offset-4"
              >
                Need an account? Sign up
              </button>
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="hover:text-[#1e293b]"
              >
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setMode('signin')}
              className="hover:text-[#1e293b] underline underline-offset-4"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
