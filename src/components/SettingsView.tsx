import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AISettings,
  GeminiModelId,
  GroqModelId,
} from '../types/planner';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AISettings;
  onUpdateSettings: (next: AISettings) => void;
  hasStudentPin: boolean;
  onOpenSetupPin: () => void;
  onRemovePin: () => void;
  onLockStudentProfile: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  checklistSoundEnabled: boolean;
  onToggleChecklistSound: () => void;
  onNotify: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  hasStudentPin,
  onOpenSetupPin,
  onRemovePin,
  onLockStudentProfile,
  theme,
  onToggleTheme,
  checklistSoundEnabled,
  onToggleChecklistSound,
  onNotify,
}) => {
  const [draft, setDraft] = useState<AISettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const updateDraftAndPersist = (updater: (prev: AISettings) => AISettings) => {
    const next = updater(draft);
    setDraft(next);
    onUpdateSettings(next);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(draft);
    onNotify('Setelan Disimpan', 'Konfigurasi model AI disimpan ke penyimpanan lokal.', 'success');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
          Setelan &amp; Integrasi
        </h1>
        <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1">
          Kelola keamanan PIN profil keluarga, model AI (Groq &amp; Gemini), tema, dan PWA.
        </p>
      </div>

      {/* Security PIN Section */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#DE4C3A] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Keamanan Profil Pelajar (PIN 4 Digit)
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1">
                {hasStudentPin
                  ? 'PIN 4 digit aktif. Daftar tugas, jadwal, dan kebiasaan Profil Pelajar terlindungi saat perangkat dipakai bersama keluarga.'
                  : 'Belum ada PIN diatur. Atur PIN 4 digit agar anggota keluarga lain diarahkan ke Mode Umum / Tamu.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenSetupPin}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] cursor-pointer min-h-[42px]"
          >
            <KeyRound className="w-4 h-4" />
            <span>{hasStudentPin ? 'Ubah PIN 4 Digit' : 'Atur PIN 4 Digit'}</span>
          </button>

          {hasStudentPin && (
            <>
              <button
                type="button"
                onClick={onLockStudentProfile}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[42px]"
              >
                <Lock className="w-4 h-4" />
                <span>Kunci Profil Sekarang</span>
              </button>
              <button
                type="button"
                onClick={onRemovePin}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#6B7280] hover:text-red-600 cursor-pointer min-h-[42px]"
              >
                Hapus PIN
              </button>
            </>
          )}
        </div>
      </section>

      {/* AI & Google Sheets Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F0F1F4] dark:border-[#2A2C31]">
          <div>
            <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Konfigurasi Model AI (Groq &amp; Gemini)
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Semua kredensial disimpan secara lokal di perangkat Anda (localStorage). Mode Simulasi aktif otomatis jika key kosong.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={draft.simulationMode}
              onChange={(e) =>
                updateDraftAndPersist((prev) => ({ ...prev, simulationMode: e.target.checked }))
              }
              className="w-4 h-4 accent-[#DE4C3A]"
            />
            <span>Paksa Mode Simulasi / Mock</span>
          </label>
        </div>

        {/* Groq Settings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-groq-key" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Groq API Key (Quick Add &amp; Smart Schedule)
            </label>
            <input
              id="settings-groq-key"
              type="password"
              value={draft.groqApiKey}
              onChange={(e) =>
                updateDraftAndPersist((prev) => ({ ...prev, groqApiKey: e.target.value }))
              }
              placeholder="gsk_... (opsional, otomatis simulasi jika kosong)"
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
          </div>

          <div>
            <label htmlFor="settings-groq-model" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Model Groq
            </label>
            <select
              id="settings-groq-model"
              value={draft.groqModel}
              onChange={(e) =>
                updateDraftAndPersist((prev) => ({
                  ...prev,
                  groqModel: e.target.value as GroqModelId,
                }))
              }
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6]"
            >
              <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Default)</option>
              <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
            </select>
          </div>
        </div>

        {/* Gemini Settings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-gemini-key" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Google Gemini API Key (Asisten Belajar AI)
            </label>
            <input
              id="settings-gemini-key"
              type="password"
              value={draft.geminiApiKey}
              onChange={(e) =>
                updateDraftAndPersist((prev) => ({ ...prev, geminiApiKey: e.target.value }))
              }
              placeholder="AIza... (opsional, otomatis simulasi jika kosong)"
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
          </div>

          <div>
            <label htmlFor="settings-gemini-model" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Model Google Gemini
            </label>
            <select
              id="settings-gemini-model"
              value={draft.geminiModel}
              onChange={(e) =>
                updateDraftAndPersist((prev) => ({
                  ...prev,
                  geminiModel: e.target.value as GeminiModelId,
                }))
              }
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6]"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Seimbang / Default)</option>
              <option value="gemini-3.6-flash">gemini-3.6-flash (Cepat)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Super Cepat)</option>
            </select>
            <p className="mt-1.5 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              Urutan prioritas otomatis: gemini-4-hydrogen → gemini-3.6-flash → gemini-3.5-flash-lite (pindah otomatis jika lambat).
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors cursor-pointer min-h-[44px]"
          >
            Simpan Setelan
          </button>
        </div>
      </form>

      {/* Theme & PWA Section */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            Tampilan &amp; Aplikasi Layar Utama (PWA)
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1">
            Ganti tema terang/gelap atau pasang BelajarKu sebagai aplikasi di ponsel dan desktop.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleChecklistSound}
            aria-pressed={checklistSoundEnabled}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[44px]"
          >
            {checklistSoundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#DE4C3A]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#6B7280]" />
            )}
            <span>{checklistSoundEnabled ? 'Suara Centang Aktif' : 'Suara Centang Senyap'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[44px]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#DE4C3A]" />}
            <span>{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>
          <PWAInstallButton />
        </div>
      </section>
    </div>
  );
};
