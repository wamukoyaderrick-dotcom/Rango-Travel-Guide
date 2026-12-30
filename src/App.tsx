import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  CreditCard,
  Globe,
  LogOut,
  Menu,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ActivityRecord, Emirate } from './types';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { MarketplaceHome } from './components/MarketplaceHome';
import { ActivityDetailView } from './components/ActivityDetailView';
import { MyBookingsView } from './components/MyBookingsView';
import { VerifyTicketView } from './components/VerifyTicketView';
import { SupplierPortalView } from './components/SupplierPortalView';
import { AdminPortalView } from './components/AdminPortalView';
import { ConsentBanner } from './components/ConsentBanner';
import { fetchApprovedActivities } from './lib/marketplaceService';
import { DEMO_ACTIVITIES } from './lib/seedData';

const SITE_LOGO = '/assets/aistudio/rango-travel-guide-high-resolution-logo__2__8e8c09d3.png';

type RouteView = 'home' | 'detail' | 'bookings' | 'verify' | 'supplier' | 'admin';

function AppShell() {
  const {
    user,
    adminRecord,
    supplierRecord,
    pendingInvite,
    postAuthRedirect,
    clearPostAuthRedirect,
    openAuthModal,
    signOut,
    resendVerification,
  } = useAuth();
  const [view, setView] = useState<RouteView>('home');
  const [selectedDestination, setSelectedDestination] = useState<Emirate | 'All'>('All');
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [isPreview, setIsPreview] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [selectedActivity, setSelectedActivity] = useState<ActivityRecord | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signInMenuOpen, setSignInMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [verifySentNotice, setVerifySentNotice] = useState('');
  const [consentOpen, setConsentOpen] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const liveRows = await fetchApprovedActivities();
      if (liveRows.length > 0) {
        setActivities(liveRows);
        setIsPreview(false);
      } else {
        setActivities(DEMO_ACTIVITIES as ActivityRecord[]);
        setIsPreview(true);
      }
    } catch {
      setActivities(DEMO_ACTIVITIES as ActivityRecord[]);
      setIsPreview(true);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = canonicalUrl;
  }, []);

  useEffect(() => {
    if (!postAuthRedirect) return;
    if (postAuthRedirect === 'supplier') {
      setView('supplier');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    clearPostAuthRedirect();
  }, [postAuthRedirect, clearPostAuthRedirect]);

  const navigate = (next: RouteView, dest?: Emirate | 'All') => {
    if (dest) setSelectedDestination(dest);
    if (next === 'home') {
      loadCatalog();
    }
    setView(next);
    setAccountMenuOpen(false);
    setSignInMenuOpen(false);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f5f0] text-[#1e293b]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-rtg-border">
        <div className="max-w-6xl mx-auto h-full px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Official brand logo */}
          <button
            type="button"
            onClick={() => navigate('home', 'All')}
            aria-label="Rango Travel Guide home"
            className="flex items-center shrink-0 hover:opacity-90 transition-opacity"
          >
            <img
              src={SITE_LOGO}
              alt="Rango Travel Guide"
              className="h-10 w-auto object-contain rounded-sm"
            />
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#555e6b]">
            <button
              type="button"
              onClick={() => navigate('home', 'All')}
              className={`hover:text-[#1e293b] transition-colors whitespace-nowrap shrink-0 ${view === 'home' && selectedDestination === 'All' ? 'text-[#1e293b] underline underline-offset-4' : ''}`}
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => navigate('home', 'Dubai')}
              className={`hover:text-[#1e293b] transition-colors whitespace-nowrap shrink-0 ${view === 'home' && selectedDestination === 'Dubai' ? 'text-[#1e293b] underline underline-offset-4' : ''}`}
            >
              Dubai
            </button>
            <button
              type="button"
              onClick={() => navigate('home', 'Abu Dhabi')}
              className={`hover:text-[#1e293b] transition-colors whitespace-nowrap shrink-0 ${view === 'home' && selectedDestination === 'Abu Dhabi' ? 'text-[#1e293b] underline underline-offset-4' : ''}`}
            >
              Abu Dhabi
            </button>
            <button
              type="button"
              onClick={() => navigate('supplier')}
              className={`hover:text-[#1e293b] transition-colors whitespace-nowrap shrink-0 ${view === 'supplier' ? 'text-[#1e293b] underline underline-offset-4' : ''}`}
            >
              List With Us
            </button>
            <button
              type="button"
              onClick={() => navigate('bookings')}
              className={`hover:text-[#1e293b] transition-colors whitespace-nowrap shrink-0 ${view === 'bookings' ? 'text-[#1e293b] underline underline-offset-4' : ''}`}
            >
              My Bookings
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0 relative">
            {!user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSignInMenuOpen((o) => !o)}
                  aria-expanded={signInMenuOpen}
                  aria-haspopup="menu"
                  className="px-4 py-2 bg-[#1e293b] text-white text-xs font-medium hover:bg-[#0f172a] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  Sign In
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
                {signInMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setSignInMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-60 bg-white border border-[#e5dfd3] py-1.5 z-50"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSignInMenuOpen(false);
                          openAuthModal('user');
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-[#f7f5f0] flex items-start gap-2.5"
                      >
                        <UserIcon className="w-4 h-4 text-[#8b6d43] mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-[#1e293b]">Sign in as User</p>
                          <p className="text-[11px] text-[#555e6b]">Book tours &amp; view tickets</p>
                        </div>
                      </button>
                      <div className="my-1 border-t border-[#e5dfd3]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSignInMenuOpen(false);
                          openAuthModal('supplier');
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-[#f7f5f0] flex items-start gap-2.5"
                      >
                        <Briefcase className="w-4 h-4 text-[#8b6d43] mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-[#1e293b]">Sign in as Supplier</p>
                          <p className="text-[11px] text-[#555e6b]">List activities &amp; set dates</p>
                        </div>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  className="px-3.5 py-2 border border-[#1e293b] text-[#1e293b] text-xs font-medium hover:bg-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 max-w-[180px]"
                >
                  <span className="truncate">{user.displayName || user.email?.split('@')[0]}</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
                {accountMenuOpen && (
                  <div className="absolute right-0 mt-2 w-52 bg-white border border-[#e5dfd3] py-1.5 text-xs z-50">
                    <button
                      type="button"
                      onClick={() => navigate('bookings')}
                      className="w-full text-left px-4 py-2 text-[#1e293b] hover:bg-[#f7f5f0]"
                    >
                      My Bookings &amp; Tickets
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('supplier')}
                      className="w-full text-left px-4 py-2 text-[#1e293b] hover:bg-[#f7f5f0]"
                    >
                      {supplierRecord ? 'Supplier Portal' : 'Apply as Supplier'}
                    </button>
                    {(adminRecord || pendingInvite) && (
                      <button
                        type="button"
                        onClick={() => navigate('admin')}
                        className="w-full text-left px-4 py-2 text-[#8b6d43] font-medium hover:bg-[#f7f5f0]"
                      >
                        {adminRecord ? 'Admin Console' : 'Accept Admin Invite'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('verify')}
                      className="w-full text-left px-4 py-2 text-[#555e6b] hover:bg-[#f7f5f0]"
                    >
                      Verify QR Ticket
                    </button>
                    <div className="my-1 border-t border-[#e5dfd3]" />
                    <button
                      type="button"
                      onClick={async () => {
                        setAccountMenuOpen(false);
                        await signOut();
                        navigate('home', 'All');
                      }}
                      className="w-full text-left px-4 py-2 text-[#b91c1c] hover:bg-[#fef2f2] inline-flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-1.5 text-[#1e293b]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-[#e5dfd3] px-6 py-4 flex flex-col gap-3 text-sm">
            <button type="button" onClick={() => navigate('home', 'All')} className="text-left text-[#1e293b]">Explore</button>
            <button type="button" onClick={() => navigate('home', 'Dubai')} className="text-left text-[#1e293b]">Dubai</button>
            <button type="button" onClick={() => navigate('home', 'Abu Dhabi')} className="text-left text-[#1e293b]">Abu Dhabi</button>
            <button type="button" onClick={() => navigate('supplier')} className="text-left text-[#1e293b]">List With Us</button>
            <button type="button" onClick={() => navigate('bookings')} className="text-left text-[#1e293b]">My Bookings</button>
            {!user && (
              <>
                <div className="border-t border-[#e5dfd3] pt-2" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openAuthModal('user');
                  }}
                  className="text-left font-medium text-[#1e293b]"
                >
                  Sign in as User
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openAuthModal('supplier');
                  }}
                  className="text-left font-medium text-[#8b6d43]"
                >
                  Sign in as Supplier
                </button>
              </>
            )}
            <button type="button" onClick={() => navigate('verify')} className="text-left text-[#555e6b]">Verify QR Ticket</button>
            <button type="button" onClick={() => navigate('admin')} className="text-left text-[#555e6b]">Admin Console</button>
          </div>
        )}
      </header>

      {user && !user.emailVerified && (
        <div className="no-print bg-[#fffbeb] border-b border-[#b45309]/30 px-6 py-2.5 text-center text-xs text-[#92400e]">
          Please verify your email address ({user.email}) to unlock bookings and supplier applications.{' '}
          <button
            type="button"
            onClick={async () => {
              await resendVerification();
              setVerifySentNotice('Verification email sent.');
            }}
            className="underline font-medium ml-1"
          >
            Resend link
          </button>
          {verifySentNotice && <span className="ml-2 font-medium text-[#166534]">{verifySentNotice}</span>}
        </div>
      )}

      {user && !adminRecord && pendingInvite && view !== 'admin' && (
        <div className="no-print bg-rtg-accent-soft border-b border-rtg-accent/30 px-6 py-2.5 text-center text-xs text-rtg-text">
          You have a pending Admin invitation (
          <strong>{pendingInvite.role.replace(/_/g, ' ')}</strong>).{' '}
          <button
            type="button"
            onClick={() => navigate('admin')}
            className="underline font-semibold text-rtg-accent ml-1"
          >
            Review &amp; Accept Invite
          </button>
        </div>
      )}

      <main className="flex-1">
        {view === 'home' && (
          <MarketplaceHome
            activities={activities}
            isCatalogPreview={isPreview}
            loading={loadingCatalog}
            selectedDestination={selectedDestination}
            onDestinationChange={setSelectedDestination}
            onSelectActivity={(act) => {
              setSelectedActivity(act);
              setView('detail');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenSupplierPortal={() => navigate('supplier')}
          />
        )}

        {view === 'detail' && selectedActivity && (
          <ActivityDetailView
            activity={selectedActivity}
            isCatalogPreview={isPreview}
            relatedActivities={activities}
            onBack={() => navigate('home')}
            onSelectActivity={(act) => {
              setSelectedActivity(act);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onFilterDestination={(dest) => navigate('home', dest)}
            onBookingCompleted={() => {
              loadCatalog();
            }}
          />
        )}

        {view === 'bookings' && <MyBookingsView />}
        {view === 'verify' && <VerifyTicketView />}
        {view === 'supplier' && <SupplierPortalView />}
        {view === 'admin' && <AdminPortalView />}
      </main>

      <footer className="no-print bg-rtg-sidebar text-white border-t border-white/10">
        <div className="max-w-6xl mx-auto px-6 py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
            {/* Brand & Region */}
            <div className="lg:col-span-4 space-y-5">
              <button
                type="button"
                onClick={() => navigate('home', 'All')}
                className="inline-block bg-white/95 rounded-lg p-2 hover:bg-white transition-colors"
                aria-label="Rango Travel Guide home"
              >
                <img
                  src={SITE_LOGO}
                  alt="Rango Travel Guide"
                  className="h-10 w-auto object-contain"
                />
              </button>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xs">
                Independent marketplace for vetted desert expeditions, coastal cruises, and guided
                cultural walks across the United Arab Emirates.
              </p>

              <div className="grid grid-cols-2 gap-3 max-w-xs pt-1">
                <div className="rounded-lg border border-white/15 bg-white/5 px-3 py-2">
                  <p className="text-[11px] text-slate-400 mb-0.5 flex items-center gap-1">
                    <Globe className="w-3 h-3" aria-hidden="true" />
                    Language
                  </p>
                  <p className="text-xs font-medium text-white">English (UAE)</p>
                </div>
                <div className="rounded-lg border border-white/15 bg-white/5 px-3 py-2">
                  <p className="text-[11px] text-slate-400 mb-0.5">Currency</p>
                  <p className="text-xs font-medium text-white">AED · Dirham</p>
                </div>
              </div>
            </div>

            {/* Explore */}
            <div className="lg:col-span-2">
              <h3 className="text-xs font-semibold text-white tracking-wide mb-4">Explore</h3>
              <ul className="space-y-2.5 text-xs text-slate-300">
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'All')}
                    className="hover:text-white transition-colors"
                  >
                    All Experiences
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'Dubai')}
                    className="hover:text-white transition-colors"
                  >
                    Dubai
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'Abu Dhabi')}
                    className="hover:text-white transition-colors"
                  >
                    Abu Dhabi
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'Ras Al Khaimah')}
                    className="hover:text-white transition-colors"
                  >
                    Ras Al Khaimah
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'Sharjah')}
                    className="hover:text-white transition-colors"
                  >
                    Sharjah
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('home', 'Fujairah')}
                    className="hover:text-white transition-colors"
                  >
                    Fujairah
                  </button>
                </li>
              </ul>
            </div>

            {/* Support */}
            <div className="lg:col-span-3">
              <h3 className="text-xs font-semibold text-white tracking-wide mb-4">Support</h3>
              <ul className="space-y-2.5 text-xs text-slate-300">
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('bookings')}
                    className="hover:text-white transition-colors"
                  >
                    My Bookings &amp; Tickets
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('verify')}
                    className="hover:text-white transition-colors"
                  >
                    Verify QR Ticket
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setConsentOpen(true)}
                    className="hover:text-white transition-colors"
                  >
                    Privacy &amp; Cookie Preferences
                  </button>
                </li>
                <li>
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    Sitemap
                  </a>
                </li>
              </ul>
            </div>

            {/* Work With Us & Checkout */}
            <div className="lg:col-span-3 space-y-6">
              <div>
                <h3 className="text-xs font-semibold text-white tracking-wide mb-4">
                  Work With Us
                </h3>
                <ul className="space-y-2.5 text-xs text-slate-300">
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('supplier')}
                      className="hover:text-white transition-colors"
                    >
                      List Your Activity
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('supplier')}
                      className="hover:text-white transition-colors"
                    >
                      Supplier Portal
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('admin')}
                      className="hover:text-white transition-colors"
                    >
                      Admin Portal
                    </button>
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-white/15 bg-white/5 p-3.5">
                <p className="text-[11px] font-semibold text-white mb-1.5 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#d4b88d]" aria-hidden="true" />
                  Checkout &amp; Payments
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Sandbox mode active — test reservations and logged notifications only. No real
                  card charges are processed.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} rangotravelguide.com · All rights reserved.</p>
            <p className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#d4b88d]" aria-hidden="true" />
              Curated UAE Marketplace · Asia/Dubai (GST)
            </p>
          </div>
        </div>
      </footer>

      <ConsentBanner forceOpen={consentOpen} onClose={() => setConsentOpen(false)} />
      <AuthModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
