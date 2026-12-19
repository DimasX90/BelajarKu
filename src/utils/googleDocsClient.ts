import type { GoogleDocFileSummary, NoteItem } from '../types/planner';
import { buildGoogleDocsRequests, type BookExportOptions } from './notesLogic';

export class GoogleWorkspaceAuthError extends Error {
  constructor(message = 'Sesi Google berakhir. Silakan masuk ulang untuk melanjutkan.') {
    super(message);
    this.name = 'GoogleWorkspaceAuthError';
  }
}

export class GoogleApiDisabledError extends Error {
  readonly serviceName: 'drive' | 'docs';
  readonly enableUrl: string;
  readonly rawMessage: string;

  constructor(serviceName: 'drive' | 'docs', enableUrl: string, rawMessage = '') {
    super(
      serviceName === 'drive'
        ? 'Sinkronisasi Google Docs belum aktif untuk proyek ini. Aktifkan Google Drive API terlebih dahulu atau hubungi pengelola proyek, lalu coba lagi.'
        : 'Layanan Google Docs belum aktif untuk proyek ini. Aktifkan Google Docs API terlebih dahulu atau hubungi pengelola proyek, lalu coba lagi.'
    );
    this.name = 'GoogleApiDisabledError';
    this.serviceName = serviceName;
    this.enableUrl = enableUrl;
    this.rawMessage = rawMessage;
  }
}

export class GoogleApiFriendlyError extends Error {
  readonly rawMessage: string;

  constructor(friendlyMessage: string, rawMessage = '') {
    super(friendlyMessage);
    this.name = 'GoogleApiFriendlyError';
    this.rawMessage = rawMessage;
  }
}

async function throwIfApiError(res: Response, fallback: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) {
    throw new GoogleWorkspaceAuthError();
  }

  let message = fallback;
  let details: Array<{ reason?: string; metadata?: { service?: string; activationUrl?: string; consumer?: string } }> = [];

  try {
    const json = (await res.json()) as {
      error?: {
        message?: string;
        details?: Array<{
          reason?: string;
          metadata?: { service?: string; activationUrl?: string; consumer?: string };
        }>;
      };
    };
    if (json?.error?.message) {
      message = json.error.message;
    }
    if (Array.isArray(json?.error?.details)) {
      details = json.error.details;
    }
  } catch {
    // ignore json parse failure
  }

  // Detect disabled Google Cloud API (SERVICE_DISABLED)
  const disabledDetail = details.find((d) => d.reason === 'SERVICE_DISABLED');
  const urlMatch = message.match(/https:\/\/console\.developers\.google\.com\/apis\/api\/[^\s]+/);
  const mentionsDrive =
    disabledDetail?.metadata?.service === 'drive.googleapis.com' ||
    message.includes('drive.googleapis.com');
  const mentionsDocs =
    disabledDetail?.metadata?.service === 'docs.googleapis.com' ||
    message.includes('docs.googleapis.com');

  if (disabledDetail || /has not been used in project|is disabled/i.test(message)) {
    if (mentionsDrive || mentionsDocs) {
      const serviceName: 'drive' | 'docs' = mentionsDrive ? 'drive' : 'docs';
      const defaultUrl = `https://console.developers.google.com/apis/api/${serviceName}.googleapis.com/overview`;
      const enableUrl =
        disabledDetail?.metadata?.activationUrl || urlMatch?.[0] || defaultUrl;
      throw new GoogleApiDisabledError(serviceName, enableUrl, message);
    }
    throw new GoogleApiDisabledError(
      'drive',
      'https://console.developers.google.com/apis/api/drive.googleapis.com/overview',
      message
    );
  }

  throw new GoogleApiFriendlyError(fallback, message);
}

export function getGoogleDocUrl(docId: string): string {
  return `https://docs.google.com/document/d/${docId}/edit`;
}

/**
 * Lists Google Docs files accessible to BelajarKu (scoped via drive.file).
 */
export async function listAppGoogleDocs(accessToken: string): Promise<GoogleDocFileSummary[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.document' and trashed=false",
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  await throwIfApiError(res, 'Gagal memuat daftar Google Docs.');

  const data = (await res.json()) as { files?: GoogleDocFileSummary[] };
  return data.files || [];
}

interface DocsDocumentResponse {
  documentId: string;
  title: string;
  body?: {
    content?: Array<{
      endIndex?: number;
    }>;
  };
}

async function getDocumentDetails(
  accessToken: string,
  documentId: string
): Promise<{ documentId: string; title: string; endIndex: number }> {
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}?fields=documentId,title,body.content.endIndex`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  await throwIfApiError(res, 'Dokumen Google Docs tidak ditemukan atau tidak dapat diakses.');

  const doc = (await res.json()) as DocsDocumentResponse;
  const content = doc.body?.content || [];
  const lastEnd = content.length > 0 ? content[content.length - 1]?.endIndex ?? 2 : 2;
  return {
    documentId: doc.documentId,
    title: doc.title,
    endIndex: Math.max(2, lastEnd),
  };
}

async function createEmptyGoogleDoc(
  accessToken: string,
  title: string
): Promise<{ documentId: string; title: string }> {
  const res = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });

  await throwIfApiError(res, 'Gagal membuat dokumen Google Docs baru.');

  const doc = (await res.json()) as DocsDocumentResponse;
  return { documentId: doc.documentId, title: doc.title };
}

async function applyDocsBatchUpdate(
  accessToken: string,
  documentId: string,
  requests: ReturnType<typeof buildGoogleDocsRequests>
): Promise<void> {
  if (requests.length === 0) return;

  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  await throwIfApiError(res, 'Gagal menyisipkan isi catatan ke Google Docs.');
}

export interface SyncNotesResult {
  documentId: string;
  title: string;
  url: string;
  noteCount: number;
  mode: BookExportOptions['mode'];
}

export async function syncNotesToGoogleDoc(
  accessToken: string,
  notes: NoteItem[],
  options: BookExportOptions,
  targetDocumentId?: string
): Promise<SyncNotesResult> {
  if (notes.length === 0) {
    throw new Error('Pilih minimal satu catatan untuk disinkronkan.');
  }

  if (options.mode === 'new') {
    const created = await createEmptyGoogleDoc(
      accessToken,
      options.documentTitle.trim() || 'Kumpulan Catatan BelajarKu'
    );
    const requests = buildGoogleDocsRequests(notes, options, 2);
    await applyDocsBatchUpdate(accessToken, created.documentId, requests);
    return {
      documentId: created.documentId,
      title: created.title,
      url: getGoogleDocUrl(created.documentId),
      noteCount: notes.length,
      mode: 'new',
    };
  }

  if (!targetDocumentId) {
    throw new Error('Pilih dokumen Google Docs tujuan terlebih dahulu.');
  }

  const existing = await getDocumentDetails(accessToken, targetDocumentId);
  const requests = buildGoogleDocsRequests(
    notes,
    {
      ...options,
      documentTitle: options.documentTitle.trim() || existing.title,
    },
    existing.endIndex
  );
  await applyDocsBatchUpdate(accessToken, existing.documentId, requests);

  return {
    documentId: existing.documentId,
    title: existing.title,
    url: getGoogleDocUrl(existing.documentId),
    noteCount: notes.length,
    mode: options.mode,
  };
}
