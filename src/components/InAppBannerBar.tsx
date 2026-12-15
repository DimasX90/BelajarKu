import React from 'react';
import { BellRing, CheckCircle2, Info, X } from 'lucide-react';
import type { InAppBanner } from '../types/planner';

interface InAppBannerBarProps {
  banner: InAppBanner | null;
  onDismiss: () => void;
}

export const InAppBannerBar: React.FC<InAppBannerBarProps> = ({ banner, onDismiss }) => {
  if (!banner) return null;

  const icon =
    banner.variant === 'success' ? (
      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
    ) : banner.variant === 'warning' ? (
      <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
    ) : (
      <Info className="w-4 h-4 text-[#DE4C3A] shrink-0" />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 md:top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-xl rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white/95 dark:bg-[#24262B]/95 backdrop-blur-md px-4 py-3 shadow-lg transition-all"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5">{icon}</div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
              {banner.title}
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5 leading-snug">
              {banner.message}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
