import { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';

export const CONSENT_STORAGE_KEY = 'rango_consent_v1';

export interface ConsentPreference {
  analytics: boolean;
  updatedAt: string;
}

export function readStoredConsent(): ConsentPreference | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsentPreference>;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.updatedAt !== 'string') {
      return null;
    }
    return { analytics: parsed.analytics, updatedAt: parsed.updatedAt };
  } catch {
    return null;
  }
}

interface ConsentBannerProps {
  forceOpen?: boolean;
  onClose?: () => void;
}

export function ConsentBanner({ forceOpen = false, onClose }: ConsentBannerProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (forceOpen) {
      setVisible(true);
      return;
    }
    setVisible(readStoredConsent() === null);
  }, [forceOpen]);

  const savePreference = (analytics: boolean) => {
    const payload: ConsentPreference = {
      analytics,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    setVisible(false);
    onClose?.();
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Privacy and cookie preferences"
      className="no-print fixed bottom-0 inset-x-0 z-50 bg-white border-t border-[#e5dfd3]"
    >
      <div className="max-w-6xl mx-auto px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3 max-w-2xl">
          <Cookie className="w-4 h-4 text-[#8b6d43] mt-0.5 shrink-0" />
          <p className="text-xs text-[#555e6b] leading-relaxed">
            <strong className="text-[#1e293b]">Privacy &amp; cookies:</strong> We use essential
            storage for sign-in, booking holds, and saved drafts. Optional analytics remain off
            unless you accept them.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => savePreference(false)}
            className="px-4 py-2 border border-[#e5dfd3] text-[#1e293b] text-xs font-medium hover:bg-[#f7f5f0] whitespace-nowrap"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => savePreference(true)}
            className="px-4 py-2 bg-[#1e293b] text-white text-xs font-medium hover:bg-[#0f172a] whitespace-nowrap"
          >
            Accept analytics
          </button>
        </div>
      </div>
    </div>
  );
}
