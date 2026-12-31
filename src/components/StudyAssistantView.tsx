import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileCode2,
  FileText,
  History,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Plus,
  Send,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AISettings,
  ChatAttachment,
  ChatMessage,
  ChatSession,
} from '../types/planner';
import {
  chatWithStudyAssistant,
  type GeminiAttachmentPayload,
} from '../utils/aiClient';
import {
  buildBelajarKuProgressSummary,
  buildLocalBelajarKuInsightReply,
  buildStudyAssistantSystemInstruction,
  type BelajarKuAIContextInput,
} from '../utils/appContextForAI';
import {
  blobToBase64,
  compressAudioBlobIfNeeded,
  formatRecordingSeconds,
  inferAudioMimeFromFile,
  normalizeAudioMimeType,
} from '../utils/riskAudioLogic';
import { formatChatTimestamp } from '../utils/chatHistory';
import { AssistantMarkdown } from './AssistantMarkdown';

interface StudyAssistantViewProps {
  messages: ChatMessage[];
  sessions: ChatSession[];
  activeSessionId: string;
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onNewChat: () => void;
  onDeleteCurrentChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAllSessions: () => void;
  settings: AISettings;
  appContext?: BelajarKuAIContextInput;
}

interface PendingAttachment {
  meta: ChatAttachment;
  payload: GeminiAttachmentPayload;
}

interface AttachmentPreviewState {
  meta: ChatAttachment;
  dataUrl?: string;
  textContent?: string;
}

const MAX_FILES_PER_MESSAGE = 4;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'py',
  'js',
  'jsx',
  'ts',
  'tsx',
  'html',
  'css',
  'sql',
  'xml',
  'yaml',
  'yml',
  'java',
  'c',
  'cpp',
]);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (file.type === 'application/json') return true;
  return TEXT_EXTENSIONS.has(getFileExtension(file.name));
}

function isSupportedBinaryFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  if (file.type === 'application/pdf' || getFileExtension(file.name) === 'pdf') return true;
  if (inferAudioMimeFromFile(file)) return true;
  return false;
}

const MAX_RECORDING_SECONDS = 180;
const AUDIO_COMPRESS_TARGET_BYTES = 2_800_000;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Gagal membaca file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Gagal membaca file teks ${file.name}`));
    reader.readAsText(file);
  });
}

function prepareImageAttachment(file: File, fallbackMimeType: string): Promise<{
  base64Data: string;
  mimeType: string;
  optimizedSize: number;
  previewDataUrl?: string;
}> {
  return new Promise((resolve, reject) => {
    const canCompress =
      fallbackMimeType === 'image/jpeg' ||
      fallbackMimeType === 'image/jpg' ||
      fallbackMimeType === 'image/png' ||
      fallbackMimeType === 'image/webp';

    if (!canCompress) {
      readFileAsBase64(file)
        .then((base64Data) =>
          resolve({
            base64Data,
            mimeType: fallbackMimeType,
            optimizedSize: file.size,
          })
        )
        .catch(reject);
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.width || 1;
        const srcH = img.height || 1;

        // Build crisp preview (<= 960px) so tapped images remain readable even across reloads
        let previewDataUrl: string | undefined;
        const thumbScale = Math.min(1, 960 / Math.max(srcW, srcH));
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = Math.max(1, Math.round(srcW * thumbScale));
        thumbCanvas.height = Math.max(1, Math.round(srcH * thumbScale));
        const thumbCtx = thumbCanvas.getContext('2d');
        if (thumbCtx) {
          thumbCtx.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
          previewDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
        }

        const maxDim = 1800;
        const needsResize = Math.max(srcW, srcH) > maxDim || file.size > 800 * 1024;
        if (!needsResize) {
          URL.revokeObjectURL(url);
          readFileAsBase64(file)
            .then((base64Data) =>
              resolve({
                base64Data,
                mimeType: fallbackMimeType,
                optimizedSize: file.size,
                previewDataUrl,
              })
            )
            .catch(reject);
          return;
        }

        const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          readFileAsBase64(file)
            .then((base64Data) =>
              resolve({
                base64Data,
                mimeType: fallbackMimeType,
                optimizedSize: file.size,
                previewDataUrl,
              })
            )
            .catch(reject);
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
        URL.revokeObjectURL(url);

        const commaIdx = compressedDataUrl.indexOf(',');
        const compressedBase64 = commaIdx !== -1 ? compressedDataUrl.slice(commaIdx + 1) : compressedDataUrl;
        const compressedBytes = Math.round((compressedBase64.length * 3) / 4);

        if (compressedBytes < file.size) {
          resolve({
            base64Data: compressedBase64,
            mimeType: 'image/jpeg',
            optimizedSize: compressedBytes,
            previewDataUrl,
          });
        } else {
          readFileAsBase64(file)
            .then((base64Data) =>
              resolve({
                base64Data,
                mimeType: fallbackMimeType,
                optimizedSize: file.size,
                previewDataUrl,
              })
            )
            .catch(reject);
        }
      } catch {
        URL.revokeObjectURL(url);
        readFileAsBase64(file)
          .then((base64Data) =>
            resolve({
              base64Data,
              mimeType: fallbackMimeType,
              optimizedSize: file.size,
            })
          )
          .catch(reject);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      readFileAsBase64(file)
        .then((base64Data) =>
          resolve({
            base64Data,
            mimeType: fallbackMimeType,
            optimizedSize: file.size,
          })
        )
        .catch(reject);
    };
    img.src = url;
  });
}

function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const ext = getFileExtension(file.name);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'text/plain';
}

export const StudyAssistantView: React.FC<StudyAssistantViewProps> = ({
  messages,
  sessions,
  activeSessionId,
  onMessagesChange,
  onNewChat,
  onDeleteCurrentChat,
  onSelectSession,
  onDeleteSession,
  onClearAllSessions,
  settings,
  appContext,
}) => {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [isPreparingFiles, setIsPreparingFiles] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentPreviewState | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const contextPrefKey = `belajarku_ai_include_data_${appContext?.profile || 'pelajar'}`;
  const [includeAppData, setIncludeAppData] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(contextPrefKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(contextPrefKey);
      setIncludeAppData(saved === null ? true : saved === 'true');
    } catch {
      setIncludeAppData(true);
    }
  }, [contextPrefKey]);

  const toggleIncludeAppData = () => {
    setIncludeAppData((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(contextPrefKey, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const payloadCacheRef = useRef<Map<string, GeminiAttachmentPayload>>(new Map());
  const audioPreviewUrlRef = useRef<Map<string, string>>(new Map());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef(false);
  const recordingCountRef = useRef(0);
  const pendingCountRef = useRef(0);
  pendingCountRef.current = pendingAttachments.length;

  const stopRecordingTracks = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    const urlCache = audioPreviewUrlRef.current;
    return () => {
      cancelRecordingFlagRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopRecordingTracks();
      urlCache.forEach((url) => URL.revokeObjectURL(url));
      urlCache.clear();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isLoading, streamingReply]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input, pendingAttachments.length]);

  useEffect(() => {
    if (!previewAttachment) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [previewAttachment]);

  const openAttachmentPreview = (att: ChatAttachment, directPayload?: GeminiAttachmentPayload) => {
    const payload = directPayload ?? payloadCacheRef.current.get(att.id);
    if (payload?.textContent !== undefined) {
      setPreviewAttachment({
        meta: att,
        textContent: payload.textContent,
      });
      return;
    }
    if (payload?.data) {
      const mime = payload.mimeType || att.mimeType || 'application/octet-stream';
      setPreviewAttachment({
        meta: att,
        dataUrl: `data:${mime};base64,${payload.data}`,
      });
      return;
    }
    if (att.previewDataUrl) {
      setPreviewAttachment({
        meta: att,
        dataUrl: att.previewDataUrl,
      });
      return;
    }
    setPreviewAttachment({ meta: att });
  };

  const handleDownloadAttachment = (preview: AttachmentPreviewState) => {
    if (preview.dataUrl) {
      const link = document.createElement('a');
      link.href = preview.dataUrl;
      link.download = preview.meta.name || 'lampiran';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (preview.textContent !== undefined) {
      const blob = new Blob([preview.textContent], {
        type: preview.meta.mimeType || 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = preview.meta.name || 'lampiran.txt';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setFileError(null);

    if (pendingAttachments.length + incoming.length > MAX_FILES_PER_MESSAGE) {
      setFileError(`Maksimal ${MAX_FILES_PER_MESSAGE} file per pesan.`);
      return;
    }

    const added: PendingAttachment[] = [];
    const errors: string[] = [];
    setIsPreparingFiles(true);

    try {
      for (const file of incoming) {
        if (file.size > MAX_FILE_SIZE_BYTES) {
          errors.push(`"${file.name}" melebihi batas 10 MB.`);
          continue;
        }

        const textMode = isTextFile(file);
        const binarySupported = isSupportedBinaryFile(file);

        if (!textMode && !binarySupported) {
          errors.push(`Format "${file.name}" belum didukung (gunakan gambar, PDF, audio, atau teks/kode).`);
          continue;
        }

        try {
          const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const inferredAudioMime = inferAudioMimeFromFile(file);
          const mimeType = textMode ? resolveMimeType(file) : inferredAudioMime || resolveMimeType(file);

          if (textMode) {
            const textContent = await readFileAsText(file);
            added.push({
              meta: {
                id,
                name: file.name,
                mimeType,
                size: file.size,
              },
              payload: {
                name: file.name,
                mimeType,
                textContent,
              },
            });
          } else if (mimeType.startsWith('image/')) {
            const prepared = await prepareImageAttachment(file, mimeType);
            added.push({
              meta: {
                id,
                name: file.name,
                mimeType: prepared.mimeType,
                size: prepared.optimizedSize,
                previewDataUrl: prepared.previewDataUrl,
              },
              payload: {
                name: file.name,
                mimeType: prepared.mimeType,
                data: prepared.base64Data,
              },
            });
          } else if (mimeType.startsWith('audio/')) {
            const preparedAudio = await compressAudioBlobIfNeeded(
              file,
              AUDIO_COMPRESS_TARGET_BYTES,
              8000
            );
            const base64Data = await blobToBase64(preparedAudio.blob);
            const previewUrl = URL.createObjectURL(preparedAudio.blob);
            audioPreviewUrlRef.current.set(id, previewUrl);
            added.push({
              meta: {
                id,
                name: file.name,
                mimeType: preparedAudio.mimeType,
                size: preparedAudio.blob.size,
              },
              payload: {
                name: file.name,
                mimeType: preparedAudio.mimeType,
                data: base64Data,
              },
            });
          } else {
            const base64Data = await readFileAsBase64(file);
            added.push({
              meta: {
                id,
                name: file.name,
                mimeType,
                size: file.size,
              },
              payload: {
                name: file.name,
                mimeType,
                data: base64Data,
              },
            });
          }
        } catch {
          errors.push(`Gagal memproses "${file.name}".`);
        }
      }
    } finally {
      setIsPreparingFiles(false);
    }

    if (added.length > 0) {
      setPendingAttachments((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setFileError(errors[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleRemovePending = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.meta.id !== attId));
    setFileError(null);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void processFiles(files);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText !== undefined ? overrideText : input).trim();
    if ((!trimmed && pendingAttachments.length === 0) || isLoading) return;

    setFileError(null);

    const attachedMeta: ChatAttachment[] = pendingAttachments.map((item) => {
      payloadCacheRef.current.set(item.meta.id, item.payload);
      return item.meta;
    });

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      text: trimmed,
      attachments: attachedMeta.length > 0 ? attachedMeta : undefined,
    };

    const nextHistory = [...messages, userMsg];
    onMessagesChange(nextHistory);
    setInput('');
    setPendingAttachments([]);
    setStreamingReply('');
    setIsLoading(true);

    try {
      let latestBinaryMsgIdx = -1;
      for (let i = nextHistory.length - 1; i >= 0; i--) {
        const msg = nextHistory[i];
        if (msg.role === 'user' && msg.attachments && msg.attachments.length > 0) {
          const hasBinaryPayload = msg.attachments.some((att) => {
            const p = payloadCacheRef.current.get(att.id);
            return Boolean(p?.data);
          });
          if (hasBinaryPayload) {
            latestBinaryMsgIdx = i;
            break;
          }
        }
      }

      const apiMessages = nextHistory.map((m, idx) => {
        const payloads = (m.attachments || [])
          .map((att) => payloadCacheRef.current.get(att.id))
          .filter((p): p is GeminiAttachmentPayload => {
            if (!p) return false;
            if (p.data && idx !== latestBinaryMsgIdx) return false;
            return true;
          });

        return {
          role: m.role,
          content: m.text,
          attachments: payloads.length > 0 ? payloads : undefined,
        };
      });

      const progressSummary =
        includeAppData && appContext ? buildBelajarKuProgressSummary(appContext) : undefined;
      const systemInstruction = buildStudyAssistantSystemInstruction(
        includeAppData && Boolean(appContext),
        progressSummary
      );
      const offlineReplyOverride = buildLocalBelajarKuInsightReply(
        trimmed,
        includeAppData && Boolean(appContext),
        appContext
      );

      const res = await chatWithStudyAssistant(
        apiMessages,
        settings,
        (partialText) => {
          setStreamingReply(partialText);
        },
        {
          systemInstruction,
          offlineReplyOverride,
        }
      );
      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        text: res.reply,
        source: res.source,
        modelUsed: res.modelUsed,
        fallbackReason: res.fallbackReason,
      };
      onMessagesChange((prev) => [...prev, assistantMsg]);
    } finally {
      setStreamingReply('');
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const startAudioRecording = async () => {
    setFileError(null);
    if (pendingCountRef.current >= MAX_FILES_PER_MESSAGE) {
      setFileError(`Maksimal ${MAX_FILES_PER_MESSAGE} file/rekaman per pesan.`);
      return;
    }
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setFileError(
        'Browser ini belum mendukung perekaman suara langsung. Gunakan tombol lampiran (klip) untuk mengunggah file audio.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      let recorder: MediaRecorder;
      try {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType, audioBitsPerSecond: 32_000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
      } catch {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType })
          : new MediaRecorder(stream);
      }

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedType || 'audio/webm';
        stopRecordingTracks();
        setIsRecordingAudio(false);
        setRecordingSeconds(0);
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (cancelRecordingFlagRef.current || chunks.length === 0) {
          return;
        }
        const safeMime = normalizeAudioMimeType(mime);
        const ext = safeMime.includes('mp4')
          ? 'm4a'
          : safeMime.includes('ogg')
          ? 'ogg'
          : 'webm';
        const rawBlob = new Blob(chunks, { type: safeMime });
        if (rawBlob.size === 0) return;

        recordingCountRef.current += 1;
        const fileName = `Rekaman-Suara-${recordingCountRef.current}.${ext}`;
        const id = `att-voice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        setIsPreparingFiles(true);
        void (async () => {
          try {
            const prepared = await compressAudioBlobIfNeeded(
              rawBlob,
              AUDIO_COMPRESS_TARGET_BYTES,
              8000
            );
            const base64Data = await blobToBase64(prepared.blob);
            const previewUrl = URL.createObjectURL(prepared.blob);
            audioPreviewUrlRef.current.set(id, previewUrl);
            setPendingAttachments((prev) => {
              if (prev.length >= MAX_FILES_PER_MESSAGE) {
                URL.revokeObjectURL(previewUrl);
                audioPreviewUrlRef.current.delete(id);
                return prev;
              }
              return [
                ...prev,
                {
                  meta: {
                    id,
                    name: fileName,
                    mimeType: prepared.mimeType,
                    size: prepared.blob.size,
                  },
                  payload: {
                    name: fileName,
                    mimeType: prepared.mimeType,
                    data: base64Data,
                  },
                },
              ];
            });
          } catch {
            setFileError('Gagal memproses rekaman suara. Coba rekam ulang.');
          } finally {
            setIsPreparingFiles(false);
          }
        })();
      };

      recorder.onerror = () => {
        stopRecordingTracks();
        setIsRecordingAudio(false);
        setRecordingSeconds(0);
        setFileError('Perekaman terhenti karena gangguan mikrofon. Coba lagi.');
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            cancelRecordingFlagRef.current = false;
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
          }
          return next;
        });
      }, 1000);
    } catch {
      stopRecordingTracks();
      setIsRecordingAudio(false);
      setFileError(
        'Izin mikrofon ditolak atau tidak tersedia. Izinkan mikrofon di browser atau unggah file audio lewat tombol klip.'
      );
    }
  };

  const stopAudioRecording = () => {
    cancelRecordingFlagRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingTracks();
      setIsRecordingAudio(false);
      setRecordingSeconds(0);
    }
  };

  const cancelAudioRecording = () => {
    cancelRecordingFlagRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingTracks();
      setIsRecordingAudio(false);
      setRecordingSeconds(0);
    }
  };

  const renderAttachmentBadge = (
    att: ChatAttachment,
    variant: 'user' | 'pending',
    options?: {
      onRemove?: () => void;
      pendingPayload?: GeminiAttachmentPayload;
    }
  ) => {
    const isImage = att.mimeType.startsWith('image/');
    const isAudio = att.mimeType.startsWith('audio/');
    const isCodeOrText = TEXT_EXTENSIONS.has(getFileExtension(att.name)) || att.mimeType.startsWith('text/');
    const audioPreviewUrl = isAudio ? audioPreviewUrlRef.current.get(att.id) : undefined;

    if (variant === 'pending') {
      if (isAudio) {
        return (
          <div
            key={att.id}
            className="w-full sm:w-auto sm:min-w-[260px] max-w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] p-2 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Mic className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
                <span className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                  {att.name}
                </span>
                <span className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums shrink-0">
                  ({formatFileSize(att.size)})
                </span>
              </div>
              {options?.onRemove && (
                <button
                  type="button"
                  onClick={options.onRemove}
                  aria-label={`Hapus audio ${att.name}`}
                  className="p-1 rounded-lg text-[#6B7280] hover:text-[#DE4C3A] hover:bg-white dark:hover:bg-[#1E1F22] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {audioPreviewUrl && (
              <audio controls src={audioPreviewUrl} className="w-full h-8" />
            )}
          </div>
        );
      }

      return (
        <div
          key={att.id}
          className="inline-flex items-center gap-1 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] pl-2 pr-1.5 py-1.5 max-w-[235px]"
        >
          <button
            type="button"
            onClick={() => openAttachmentPreview(att, options?.pendingPayload)}
            aria-label={`Lihat pratinjau ${att.name}`}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85 transition-opacity"
          >
            {isImage && att.previewDataUrl ? (
              <img
                src={att.previewDataUrl}
                alt={att.name}
                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-[#E5E7EB] dark:border-[#34363C]"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#FFF1EE] dark:bg-[#2F1D1B] text-[#DE4C3A] flex items-center justify-center shrink-0">
                {isCodeOrText ? <FileCode2 className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                {att.name}
              </p>
              <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                {formatFileSize(att.size)}
              </p>
            </div>
          </button>
          {options?.onRemove && (
            <button
              type="button"
              onClick={options.onRemove}
              aria-label={`Hapus file ${att.name}`}
              className="p-1 rounded-lg text-[#6B7280] hover:text-[#DE4C3A] hover:bg-white dark:hover:bg-[#1E1F22] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    if (isAudio) {
      return (
        <div
          key={att.id}
          className="w-full min-w-[210px] rounded-xl bg-black/15 px-2.5 py-2 text-left text-white space-y-1.5"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Mic className="w-3.5 h-3.5 shrink-0 text-white/90" />
            <p className="text-xs font-medium truncate flex-1">{att.name}</p>
            <span className="text-[10px] text-white/75 tabular-nums shrink-0">
              {formatFileSize(att.size)}
            </span>
          </div>
          {audioPreviewUrl ? (
            <audio controls src={audioPreviewUrl} className="w-full h-8" />
          ) : (
            <p className="text-[10px] text-white/75">
              Pesan suara tersimpan (putar ulang tersedia di sesi saat rekaman dibuat)
            </p>
          )}
        </div>
      );
    }

    return (
      <button
        key={att.id}
        type="button"
        onClick={() => openAttachmentPreview(att)}
        aria-label={`Lihat pratinjau ${att.name}`}
        className="w-full flex items-center gap-2.5 rounded-xl bg-black/15 hover:bg-black/25 px-2.5 py-2 text-left text-white transition-colors cursor-pointer"
      >
        {isImage && att.previewDataUrl ? (
          <img
            src={att.previewDataUrl}
            alt={att.name}
            className="w-12 h-12 rounded-lg object-cover shrink-0 border border-white/25"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
            {isImage ? (
              <ImageIcon className="w-4 h-4" />
            ) : isCodeOrText ? (
              <FileCode2 className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium truncate">{att.name}</p>
          <p className="text-[10px] text-white/80 tabular-nums">
            {formatFileSize(att.size)} · Ketuk untuk lihat
          </p>
        </div>
      </button>
    );
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-col h-[calc(100dvh-10rem)] md:h-[calc(100dvh-5rem)] max-w-3xl mx-auto"
    >
      {/* Header with Obrolan Baru, Hapus Riwayat, & Riwayat Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 shrink-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
          Asisten Belajar AI
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
              showHistory
                ? 'bg-[#FFF1EE] dark:bg-[#2F1D1B] border-[#DE4C3A] text-[#DE4C3A]'
                : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat ({sessions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNewChat();
              setPendingAttachments([]);
              setFileError(null);
              setShowHistory(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DE4C3A] text-white text-xs font-medium hover:bg-[#C93F2E] transition-colors cursor-pointer min-h-[36px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Obrolan Baru</span>
          </button>

          <button
            type="button"
            onClick={onDeleteCurrentChat}
            disabled={messages.length === 0 || isLoading}
            aria-label="Hapus riwayat obrolan saat ini"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#6B7280] dark:text-[#D1D5DB] hover:text-red-600 hover:border-red-200 dark:hover:border-red-900/50 hover:bg-red-50/70 dark:hover:bg-red-950/30 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer min-h-[36px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Obrolan</span>
          </button>
        </div>
      </div>

      {/* Collapsible Saved Chat History Panel */}
      {showHistory && (
        <div className="mb-3 rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3.5 space-y-2.5 shrink-0 max-h-60 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Riwayat Obrolan Tersimpan
            </span>
            <div className="flex items-center gap-2">
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllSessions}
                  className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Hapus Semua
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="Tutup panel riwayat"
                className="p-1 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sessions.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-2">
              Belum ada riwayat obrolan tersimpan.
            </p>
          ) : (
            <div className="space-y-1.5">
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <div
                    key={session.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                      isActive
                        ? 'bg-[#FFF5F3] dark:bg-[#2D1F1D] border-[#DE4C3A]/40'
                        : 'bg-[#F9FAFB] dark:bg-[#24262B] border-[#E5E7EB] dark:border-[#2E3035] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(session.id);
                        setShowHistory(false);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                        {session.title}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {session.messages.length} pesan · {formatChatTimestamp(session.updatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label={`Hapus riwayat "${session.title}"`}
                      className="p-1.5 rounded-lg text-[#6B7280] hover:text-red-600 hover:bg-white dark:hover:bg-[#1E1F22] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Chat Messages Area */}
      <div className="relative flex-1 overflow-y-auto rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        {isDragging && (
          <div className="absolute inset-2 z-20 rounded-xl border-2 border-dashed border-[#DE4C3A] bg-[#FFF5F3]/95 dark:bg-[#2D1F1D]/95 flex flex-col items-center justify-center gap-2 text-center p-4">
            <Upload className="w-7 h-7 text-[#DE4C3A]" />
            <p className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Lepaskan file di sini untuk dianalisa AI
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              Mendukung gambar soal, PDF, catatan teks, CSV, atau file kode (maks 10 MB)
            </p>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-3">
            <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-sm leading-relaxed">
              Tanyakan materi, unggah file, atau minta AI menganalisa perkembanganmu di{' '}
              <strong className="text-[#1F2329] dark:text-[#F3F4F6]">BelajarKu</strong> (Tugas, Kebiasaan, Tujuan, &amp; Risiko).
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 max-w-md">
              {[
                'Analisa perkembangan Tujuan & Risiko saya',
                'Tugas apa yang harus diprioritaskan?',
                'Rangkum progres Kebiasaan & streak saya',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] hover:border-[#DE4C3A]/50 hover:bg-[#FFF5F3] dark:hover:bg-[#2F1D1B] text-[11px] font-medium text-[#374151] dark:text-[#E5E7EB] transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] hover:bg-[#F1F3F6] dark:hover:bg-[#2C2E33] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] transition-colors cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#DE4C3A]" />
              <span>Unggah File untuk Dianalisa</span>
            </button>
          </div>
        ) : (
          messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-2xl rounded-br-md bg-[#DE4C3A] text-white px-4 py-2.5 text-sm leading-relaxed space-y-2">
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="space-y-1.5">
                      {msg.attachments.map((att) => renderAttachmentBadge(att, 'user'))}
                    </div>
                  )}
                  {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex flex-col items-start gap-1 w-full min-w-0">
                <div className="max-w-[94%] sm:max-w-[88%] min-w-0 rounded-2xl rounded-bl-md bg-[#F5F6F8] dark:bg-[#24262B] text-[#1F2329] dark:text-[#F3F4F6] px-4 py-3 text-sm leading-relaxed overflow-hidden">
                  <AssistantMarkdown content={msg.text} />
                </div>
                {msg.source === 'simulasi' && msg.fallbackReason && (
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 px-1">
                    Mode Simulasi: {msg.fallbackReason}
                  </span>
                )}
              </div>
            )
          )
        )}

        {isLoading && (
          <div className="flex justify-start w-full min-w-0">
            <div className="max-w-[94%] sm:max-w-[88%] min-w-0 rounded-2xl rounded-bl-md bg-[#F5F6F8] dark:bg-[#24262B] text-[#1F2329] dark:text-[#F3F4F6] px-4 py-2.5 text-sm leading-relaxed overflow-hidden">
              {streamingReply ? (
                <AssistantMarkdown content={streamingReply} />
              ) : (
                <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                  Sedang menganalisa &amp; mengetik...
                </span>
              )}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Inline File Validation Error */}
      {fileError && (
        <div className="mt-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 shrink-0">
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            aria-label="Tutup peringatan file"
            className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Chat Composer with File Upload */}
      <form
        onSubmit={handleSubmit}
        className="mt-3 rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-2.5 space-y-2 shrink-0"
      >
        {appContext && (
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={toggleIncludeAppData}
              aria-pressed={includeAppData}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                includeAppData
                  ? 'border-[#1E3A5F]/30 dark:border-sky-500/40 bg-[#EEF2F7] dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-300'
                  : 'border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <Database className="w-3 h-3 shrink-0" />
              <span>{includeAppData ? 'Baca data BelajarKu: Aktif' : 'Baca data BelajarKu: Nonaktif'}</span>
            </button>
          </div>
        )}

        {(pendingAttachments.length > 0 || isPreparingFiles) && (
          <div className="flex flex-wrap items-center gap-2 px-1 pt-0.5">
            {pendingAttachments.map((item) =>
              renderAttachmentBadge(item.meta, 'pending', {
                onRemove: () => handleRemovePending(item.meta.id),
                pendingPayload: item.payload,
              })
            )}
            {isPreparingFiles && (
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF] px-1">
                Mengompres &amp; menyiapkan file...
              </span>
            )}
          </div>
        )}

        {isRecordingAudio ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
              <span>Merekam… {formatRecordingSeconds(recordingSeconds)}</span>
              <span className="text-[10px] font-normal text-rose-600/80 dark:text-rose-300/75">
                (maks. 03:00)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cancelAudioRecording}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={stopAudioRecording}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold cursor-pointer hover:bg-[#c84231]"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Selesai Rekam</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,audio/*,.mp3,.wav,.m4a,.mp4,.aac,.ogg,.opus,.webm,.flac,.3gp,.amr,.txt,.md,.markdown,.csv,.json,.py,.js,.jsx,.ts,.tsx,.html,.css,.sql,.xml,.yaml,.yml"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <button
              type="button"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Unggah file atau audio untuk dianalisa AI"
              title="Unggah gambar, audio, PDF, atau dokumen (maks 10 MB)"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] text-[#4B5563] dark:text-[#D1D5DB] hover:text-[#DE4C3A] hover:border-[#DE4C3A]/40 hover:bg-[#FFF5F3] dark:hover:bg-[#2F1D1B] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={isLoading || pendingAttachments.length >= MAX_FILES_PER_MESSAGE}
              onClick={() => void startAudioRecording()}
              aria-label="Rekam pesan suara untuk dikirim ke Asisten AI"
              title="Rekam suara (maks. 3 menit)"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] text-[#4B5563] dark:text-[#D1D5DB] hover:text-[#DE4C3A] hover:border-[#DE4C3A]/40 hover:bg-[#FFF5F3] dark:hover:bg-[#2F1D1B] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <Mic className="w-4 h-4" />
            </button>

            <label htmlFor="assistant-chat-input" className="sr-only">
              Pesan untuk Asisten AI
            </label>
            <textarea
              ref={textareaRef}
              id="assistant-chat-input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                pendingAttachments.length > 0
                  ? 'Tambah instruksi (opsional)...'
                  : 'Tulis pesan, rekam suara, atau unggah file...'
              }
              className="flex-1 resize-none bg-transparent px-2 py-2 text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder-[#9CA3AF] focus:outline-none min-h-[40px] max-h-32 leading-snug"
            />

            <button
              type="submit"
              disabled={isLoading || (!input.trim() && pendingAttachments.length === 0)}
              aria-label="Kirim pesan"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#DE4C3A] text-white hover:bg-[#C93F2E] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        )}
      </form>

      {/* Attachment Lightbox / Preview Modal (similar to AI Studio chat) */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="attachment-preview-title"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-2xl bg-white dark:bg-[#1E1F22] border border-[#E5E7EB] dark:border-[#2E3035] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E5E7EB] dark:border-[#2E3035]">
              <h2
                id="attachment-preview-title"
                className="text-sm sm:text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate"
              >
                {previewAttachment.meta.name}
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                {(previewAttachment.dataUrl || previewAttachment.textContent !== undefined) && (
                  <button
                    type="button"
                    onClick={() => handleDownloadAttachment(previewAttachment)}
                    aria-label={`Unduh ${previewAttachment.meta.name}`}
                    className="p-2 rounded-lg text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="Tutup pratinjau lampiran"
                  className="p-2 rounded-lg text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-auto flex-1 flex flex-col items-center justify-center">
              {previewAttachment.meta.mimeType.startsWith('image/') && previewAttachment.dataUrl ? (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.meta.name}
                  className="max-w-full max-h-[70dvh] rounded-xl object-contain bg-[#F5F6F8] dark:bg-[#141517]"
                />
              ) : previewAttachment.meta.mimeType.startsWith('audio/') && previewAttachment.dataUrl ? (
                <div className="w-full py-6 space-y-3 text-center">
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {formatFileSize(previewAttachment.meta.size)}
                  </p>
                  <audio controls src={previewAttachment.dataUrl} className="w-full" />
                </div>
              ) : previewAttachment.meta.mimeType === 'application/pdf' && previewAttachment.dataUrl ? (
                <iframe
                  src={previewAttachment.dataUrl}
                  title={previewAttachment.meta.name}
                  className="w-full h-[65dvh] rounded-xl border border-[#E5E7EB] dark:border-[#2E3035]"
                />
              ) : previewAttachment.textContent !== undefined ? (
                <pre className="w-full max-h-[65dvh] overflow-auto rounded-xl bg-[#F5F6F8] dark:bg-[#141517] p-3.5 text-xs font-mono text-[#1F2329] dark:text-[#F3F4F6] whitespace-pre-wrap break-words">
                  {previewAttachment.textContent}
                </pre>
              ) : (
                <div className="py-8 text-center space-y-2">
                  <FileText className="w-8 h-8 mx-auto text-[#9CA3AF]" />
                  <p className="text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                    {previewAttachment.meta.name}
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-xs">
                    Pratinjau penuh file dokumen tersedia pada sesi aktif saat file diunggah ({formatFileSize(previewAttachment.meta.size)}).
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
