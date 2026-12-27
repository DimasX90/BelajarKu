import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Terjadi kesalahan saat memuat tampilan aplikasi.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown): void {
    console.error('BelajarKu runtime error:', error);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetCacheAndReload = async (): Promise<void> => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Ignore cleanup errors and continue with reload
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#18191A] text-[#1F2329] dark:text-[#F3F4F6] flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-4 shadow-sm">
          <div className="space-y-1.5">
            <h1 className="text-base font-bold text-[#1F2329] dark:text-[#F3F4F6]">
              Tampilan gagal dimuat
            </h1>
            <p className="text-xs leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
              Tenang, data tugas dan kebiasaanmu tetap aman di perangkat ini. Coba muat ulang atau
              bersihkan cache aplikasi.
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2 text-[11px] font-mono text-[#4B5563] dark:text-[#D1D5DB] break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold py-2.5 px-4 cursor-pointer hover:opacity-95"
            >
              Muat Ulang Aplikasi
            </button>
            <button
              type="button"
              onClick={() => void this.handleResetCacheAndReload()}
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#23252A] text-[#1F2329] dark:text-[#F3F4F6] text-xs font-semibold py-2.5 px-4 cursor-pointer hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31]"
            >
              Bersihkan Cache &amp; Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
