import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Keep OAuth access token strictly in memory — never persist in localStorage/sessionStorage.
let cachedAccessToken: string | null = null;

export interface GoogleAuthErrorInfo {
  message: string;
  code?: string;
  rawDetail?: string;
  isPopupBlocked: boolean;
  unauthorizedDomain?: string;
  firebaseSettingsUrl?: string;
}

export function describeGoogleAuthError(err: unknown): GoogleAuthErrorInfo {
  const anyErr = err as { code?: string; message?: string } | null;
  const code = typeof anyErr?.code === 'string' ? anyErr.code : undefined;
  const rawMessage =
    typeof anyErr?.message === 'string'
      ? anyErr.message
      : err instanceof Error
        ? err.message
        : undefined;
  const rawDetail = [code, rawMessage].filter(Boolean).join(': ') || undefined;

  switch (code) {
    case 'auth/popup-blocked':
      return {
        message:
          'Pop-up masuk Google diblokir oleh browser HP. Izinkan pop-up untuk situs ini (ikon setelan di bilah alamat → Izin situs → Pop-up) atau ketuk "Coba Tanpa Pop-up" di bawah.',
        code,
        rawDetail,
        isPopupBlocked: true,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        message:
          'Jendela masuk Google tertutup sebelum proses selesai. Coba ketuk ulang tombol masuk, atau gunakan "Coba Tanpa Pop-up" jika tetap tertutup.',
        code,
        rawDetail,
        isPopupBlocked: true,
      };
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const settingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
      return {
        message: host
          ? `Domain "${host}" belum diizinkan untuk masuk dengan Google. Tambahkan domain tersebut di menu Authentication → Settings → Authorized domains pada Firebase (gratis, tanpa kartu debit), lalu coba lagi.`
          : 'Alamat halaman ini belum diizinkan untuk masuk dengan Google. Tambahkan domain aplikasi ini di Authorized domains Firebase, lalu coba lagi.',
        code,
        rawDetail: [rawDetail, host ? `Domain: ${host}` : ''].filter(Boolean).join('\n'),
        isPopupBlocked: false,
        unauthorizedDomain: host || undefined,
        firebaseSettingsUrl: settingsUrl,
      };
    }
    case 'auth/operation-not-allowed':
      return {
        message:
          'Metode masuk Google belum diaktifkan untuk proyek ini. Hubungi pengelola proyek untuk mengaktifkannya.',
        code,
        rawDetail,
        isPopupBlocked: false,
      };
    case 'auth/network-request-failed':
      return {
        message:
          'Koneksi internet terganggu saat menghubungi Google. Periksa jaringan Anda lalu coba lagi.',
        code,
        rawDetail,
        isPopupBlocked: false,
      };
    case 'auth/web-storage-unsupported':
      return {
        message:
          'Browser memblokir penyimpanan sementara untuk masuk Google. Nonaktifkan mode penyamaran atau izinkan cookie untuk situs ini.',
        code,
        rawDetail,
        isPopupBlocked: false,
      };
    default:
      return {
        message:
          'Gagal menghubungkan akun Google. Silakan coba lagi atau periksa detail teknis di bawah.',
        code,
        rawDetail,
        isPopupBlocked: false,
      };
  }
}

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
  onAuthError?: (errorInfo: GoogleAuthErrorInfo) => void
) => {
  let active = true;

  // Handle redirect fallback result if returning from signInWithRedirect
  void getRedirectResult(auth)
    .then((result) => {
      if (!active || !result) return;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        onAuthSuccess?.(result.user, cachedAccessToken);
      }
    })
    .catch((err) => {
      if (!active) return;
      onAuthError?.(describeGoogleAuthError(err));
    });

  const unsubscribe = onAuthStateChanged(auth, (user: User | null) => {
    if (!active) return;
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });

  return () => {
    active = false;
    unsubscribe();
  };
};

export const signInWithGoogleWorkspace = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Tidak dapat memperoleh akses Google Workspace. Silakan coba lagi.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const signInWithGoogleWorkspaceRedirect = async (): Promise<void> => {
  isSigningIn = true;
  try {
    await signInWithRedirect(auth, provider);
  } finally {
    isSigningIn = false;
  }
};

export const getWorkspaceAccessToken = (): string | null => cachedAccessToken;

export const clearWorkspaceToken = (): void => {
  cachedAccessToken = null;
};

export const signOutGoogleWorkspace = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
