import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, Users, X } from 'lucide-react';

interface ProfilePinModalProps {
  isOpen: boolean;
  mode: 'setup' | 'verify';
  currentPin: string;
  onSuccessSetup: (newPin: string) => void;
  onSuccessVerify: () => void;
  onSwitchToGuest: () => void;
  onClose?: () => void;
  canClose: boolean;
}

export const ProfilePinModal: React.FC<ProfilePinModalProps> = ({
  isOpen,
  mode,
  currentPin,
  onSuccessSetup,
  onSuccessVerify,
  onSwitchToGuest,
  onClose,
  canClose,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setConfirmPin('');
    setError('');
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const handleDigitInput = (val: string, setter: (v: string) => void) => {
    const clean = val.replace(/\D/g, '').slice(0, 4);
    setter(clean);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) {
      setError('PIN harus terdiri dari tepat 4 angka.');
      return;
    }

    if (mode === 'setup') {
      if (pin !== confirmPin) {
        setError('Konfirmasi PIN tidak cocok.');
        return;
      }
      onSuccessSetup(pin);
      return;
    }

    if (pin !== currentPin) {
      setError('PIN salah. Silakan coba lagi atau masuk ke Mode Umum/Tamu.');
      return;
    }
    onSuccessVerify();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center shrink-0">
              {mode === 'setup' ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h2 id="pin-modal-title" className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                {mode === 'setup' ? 'Atur PIN Profil Pelajar' : 'Masukkan PIN Profil Pelajar'}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {mode === 'setup'
                  ? 'Lindungi jadwal dan catatan belajar dari perubahan tidak sengaja.'
                  : 'Verifikasi 4 digit untuk membuka data belajar Anda.'}
              </p>
            </div>
          </div>

          {canClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dialog PIN"
              className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="pin-input" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              PIN 4 Digit
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              autoFocus
              value={pin}
              onChange={(e) => handleDigitInput(e.target.value, setPin)}
              placeholder="••••"
              className="w-full text-center tracking-[0.6em] text-xl font-bold font-mono-tabular rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-4 py-3 text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label htmlFor="pin-confirm-input" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Ulangi PIN 4 Digit
              </label>
              <input
                id="pin-confirm-input"
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={confirmPin}
                onChange={(e) => handleDigitInput(e.target.value, setConfirmPin)}
                placeholder="••••"
                className="w-full text-center tracking-[0.6em] text-xl font-bold font-mono-tabular rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-4 py-3 text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              />
            </div>
          )}

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#DE4C3A] text-white text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
          >
            {mode === 'setup' ? 'Simpan PIN 4 Digit' : 'Buka Profil Pelajar'}
          </button>

          {mode === 'verify' && (
            <button
              type="button"
              onClick={onSwitchToGuest}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
            >
              <Users className="w-4 h-4" />
              <span>Masuk Mode Umum / Tamu (Tanpa PIN)</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
