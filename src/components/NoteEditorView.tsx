import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bold,
  Check,
  ChevronDown,
  ChevronUp,
  Heading2,
  History,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Pencil,
  Quote,
  Save,
  Sigma,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  NoteItem,
  NoteMediaItem,
  NoteTemplateId,
  ProfileId,
  TaskCategory,
} from '../types/planner';
import {
  deleteNoteDraft,
  formatDraftTimeLabel,
  getNoteDraft,
  getNoteDraftKey,
  isDraftMeaningfullyDifferentFromNote,
  saveNoteDraft,
  type NoteDraftRecord,
} from '../utils/noteDraftStorage';
import { deleteNoteMediaBlobs } from '../utils/noteMediaStorage';
import { AddNoteMediaModal, NoteMediaGallery } from './NoteMediaSection';
import {
  getNoteTemplate,
  NOTE_CATEGORIES,
  NOTE_TEMPLATES,
  normalizeNoteCategory,
} from '../utils/notesLogic';
import {
  createMathChipElement,
  populateRichEditorFromMarkdown,
  serializeRichEditorToMarkdown,
} from '../utils/richMarkdown';
import { AssistantMarkdown } from './AssistantMarkdown';

export interface NoteSavePayload {
  title: string;
  category: TaskCategory;
  templateId: NoteTemplateId;
  content: string;
  tags: string[];
  attachments: NoteMediaItem[];
}

interface NoteEditorViewProps {
  profile: ProfileId;
  editingNote: NoteItem | null;
  initialTemplateId?: NoteTemplateId;
  initialMode?: 'read' | 'write';
  initialDraft?: NoteDraftRecord | null;
  totalNotesCount: number;
  onCancel: () => void;
  onSave: (payload: NoteSavePayload) => NoteItem | void;
}

export const NoteEditorView: React.FC<NoteEditorViewProps> = ({
  profile,
  editingNote,
  initialTemplateId = 'bab',
  initialMode = 'read',
  initialDraft = null,
  totalNotesCount,
  onCancel,
  onSave,
}) => {
  const initialTpl = editingNote
    ? getNoteTemplate(editingNote.templateId)
    : getNoteTemplate(initialTemplateId);

  const initialSnapshotRef = useRef({
    title: editingNote ? editingNote.title : '',
    category: editingNote
      ? normalizeNoteCategory(editingNote.category)
      : initialTpl.defaultCategory,
    templateId: editingNote ? editingNote.templateId : initialTpl.id,
    content: editingNote ? editingNote.content : initialTpl.content,
    tagsInput: editingNote ? editingNote.tags.join(', ') : '',
    attachmentIds: editingNote ? (editingNote.attachments || []).map((a) => a.id).join(',') : '',
  });

  const [savedNoteRefState, setSavedNoteRefState] = useState<NoteItem | null>(editingNote);
  const [title, setTitle] = useState(
    initialDraft ? initialDraft.title : initialSnapshotRef.current.title
  );
  const [category, setCategory] = useState<TaskCategory>(
    initialDraft ? normalizeNoteCategory(initialDraft.category) : initialSnapshotRef.current.category
  );
  const [templateId, setTemplateId] = useState<NoteTemplateId>(
    initialDraft ? initialDraft.templateId : initialSnapshotRef.current.templateId
  );
  const [content, setContent] = useState(
    initialDraft ? initialDraft.content : initialSnapshotRef.current.content
  );
  const [tagsInput, setTagsInput] = useState(
    initialDraft ? initialDraft.tagsInput : initialSnapshotRef.current.tagsInput
  );
  const [attachments, setAttachments] = useState<NoteMediaItem[]>(
    initialDraft
      ? [...initialDraft.attachments]
      : editingNote?.attachments
        ? [...editingNote.attachments]
        : []
  );
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const pendingAddedLocalIdsRef = useRef<string[]>([]);
  const pendingRemovedLocalIdsRef = useRef<string[]>([]);
  const [isFullscreenEdit, setIsFullscreenEdit] = useState(initialMode === 'write');
  const [hasContentEdited, setHasContentEdited] = useState(() =>
    Boolean(
      initialDraft &&
        initialDraft.content.trim() !== initialSnapshotRef.current.content.trim()
    )
  );
  const [hasSavedInSession, setHasSavedInSession] = useState(false);
  const [error, setError] = useState('');

  // Auto-save draft recovery & live status
  const [pendingDraftOffer, setPendingDraftOffer] = useState<NoteDraftRecord | null>(() => {
    if (initialDraft) return null;
    const stored = getNoteDraft(profile, editingNote ? editingNote.id : null);
    if (stored && isDraftMeaningfullyDifferentFromNote(stored, editingNote)) {
      return stored;
    }
    return null;
  });
  const [draftRestoredNotice, setDraftRestoredNotice] = useState<string | null>(() =>
    initialDraft ? formatDraftTimeLabel(initialDraft.savedAt) : null
  );
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<string | null>(
    initialDraft ? initialDraft.savedAt : null
  );
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const draftFlushRef = useRef<() => void>(() => {});

  // Metadata panel on normal note page (expanded for new notes, collapsed for existing notes)
  const [metaExpanded, setMetaExpanded] = useState(!editingNote);
  // Compact metadata drawer inside fullscreen editor (collapsed by default for max writing space)
  const [fsMetaOpen, setFsMetaOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // Track visualViewport height & offsetTop so fullscreen editor adapts cleanly to mobile keyboard
  const [viewportBox, setViewportBox] = useState<{ height: number; top: number } | null>(null);

  // Inline formula input bar (so users can insert formulas without raw $...$)
  const [mathBarOpen, setMathBarOpen] = useState(false);
  const [mathDraft, setMathDraft] = useState('');
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    heading: false,
    ul: false,
    ol: false,
  });

  const editorRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const fsTitleInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const hydratedVersionRef = useRef(-1);
  const shouldFocusOnHydrateRef = useRef(initialMode === 'write');
  const [editorVersion, setEditorVersion] = useState(0);

  // Scroll normal page to top when opening
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Lock background scroll & track mobile virtual keyboard height while in fullscreen edit mode
  useEffect(() => {
    if (!isFullscreenEdit) {
      setViewportBox(null);
      return;
    }

    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const updateViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportBox({ height: Math.round(vv.height), top: Math.round(vv.offsetTop) });
      } else {
        setViewportBox({ height: window.innerHeight, top: 0 });
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, [isFullscreenEdit]);

  // Populate contentEditable DOM whenever opening fullscreen edit mode or inserting a template
  useEffect(() => {
    if (!isFullscreenEdit || !editorRef.current) return;
    if (hydratedVersionRef.current === editorVersion) return;

    const el = editorRef.current;
    populateRichEditorFromMarkdown(el, content);
    hydratedVersionRef.current = editorVersion;

    if (shouldFocusOnHydrateRef.current) {
      shouldFocusOnHydrateRef.current = false;
      window.requestAnimationFrame(() => {
        if (!editorRef.current) return;
        // For brand-new empty title, focus body only if title already exists or focus editor directly
        editorRef.current.focus({ preventScroll: false });
        try {
          const sel = window.getSelection();
          if (sel) {
            if (
              savedRangeRef.current &&
              editorRef.current.contains(savedRangeRef.current.startContainer)
            ) {
              sel.removeAllRanges();
              sel.addRange(savedRangeRef.current);
            } else {
              const range = document.createRange();
              range.selectNodeContents(editorRef.current);
              range.collapse(false);
              sel.removeAllRanges();
              sel.addRange(range);
              savedRangeRef.current = range.cloneRange();
            }
          }
        } catch {
          // ignore mobile selection edge cases
        }
      });
    }
  }, [isFullscreenEdit, editorVersion, content]);

  // Reliably track cursor & formatting state on mobile touch handles
  useEffect(() => {
    if (!isFullscreenEdit) return;

    const handleSelectionChange = () => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || !sel.rangeCount) return;
      if (!el.contains(sel.anchorNode)) return;
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();

      try {
        const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
        setActiveFormats({
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          heading: block.includes('h2') || block.includes('h3') || block.includes('h1'),
          ul: document.queryCommandState('insertUnorderedList'),
          ol: document.queryCommandState('insertOrderedList'),
        });
      } catch {
        // ignore unsupported queryCommandState
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [isFullscreenEdit]);

  // Close fullscreen safely with Escape key (without discarding typed draft)
  useEffect(() => {
    if (!isFullscreenEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mediaModalOpen) {
          return;
        }
        if (mathBarOpen) {
          setMathBarOpen(false);
          return;
        }
        closeFullscreenKeepDraft();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeNote = savedNoteRefState;
  const currentChapterNumber = activeNote ? activeNote.order + 1 : totalNotesCount + 1;
  const currentTotalChapters = activeNote
    ? Math.max(totalNotesCount, activeNote.order + 1)
    : totalNotesCount + 1;
  const activeTpl = getNoteTemplate(templateId);

  const parsedTags = tagsInput
    .split(',')
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean);

  const getCurrentContent = () =>
    isFullscreenEdit && editorRef.current
      ? serializeRichEditorToMarkdown(editorRef.current)
      : content;

  const isDirty = (() => {
    const snap = initialSnapshotRef.current;
    const currentAttachmentIds = attachments.map((a) => a.id).join(',');
    return (
      hasContentEdited ||
      title.trim() !== snap.title.trim() ||
      category !== snap.category ||
      templateId !== snap.templateId ||
      tagsInput.trim() !== snap.tagsInput.trim() ||
      currentAttachmentIds !== snap.attachmentIds
    );
  })();

  // Keep synchronous flush function up to date for debounced save and tab hide/refresh
  useEffect(() => {
    draftFlushRef.current = () => {
      if (!isDirty) return;
      const latestContent =
        isFullscreenEdit && editorRef.current
          ? serializeRichEditorToMarkdown(editorRef.current)
          : content;
      const targetNoteId = activeNote ? activeNote.id : null;
      const nowIso = new Date().toISOString();
      const ok = saveNoteDraft(profile, {
        draftKey: getNoteDraftKey(targetNoteId),
        noteId: targetNoteId,
        title,
        category,
        templateId,
        content: latestContent,
        tagsInput,
        attachments,
        savedAt: nowIso,
        baseUpdatedAt: activeNote ? activeNote.updatedAt : null,
      });
      if (ok) {
        setLastDraftSavedAt(nowIso);
      }
      setIsSavingDraft(false);
    };
  });

  // Debounced auto-save draft to localStorage while there are unsaved changes
  useEffect(() => {
    if (!isDirty) {
      setIsSavingDraft(false);
      return;
    }
    if (pendingDraftOffer) {
      setPendingDraftOffer(null);
    }
    setIsSavingDraft(true);
    const timer = window.setTimeout(() => {
      draftFlushRef.current();
    }, 600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isDirty, title, category, templateId, content, tagsInput, attachments, pendingDraftOffer]);

  // Flush draft immediately when user switches app, reloads, or closes tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        draftFlushRef.current();
      }
    };
    const handleFlush = () => {
      draftFlushRef.current();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleFlush);
    window.addEventListener('beforeunload', handleFlush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleFlush);
      window.removeEventListener('beforeunload', handleFlush);
    };
  }, []);

  const handleRestorePendingDraft = () => {
    if (!pendingDraftOffer) return;
    setTitle(pendingDraftOffer.title);
    setCategory(normalizeNoteCategory(pendingDraftOffer.category));
    setTemplateId(pendingDraftOffer.templateId);
    setContent(pendingDraftOffer.content);
    setTagsInput(pendingDraftOffer.tagsInput);
    setAttachments([...pendingDraftOffer.attachments]);
    setHasContentEdited(
      pendingDraftOffer.content.trim() !== initialSnapshotRef.current.content.trim()
    );
    setLastDraftSavedAt(pendingDraftOffer.savedAt);
    setDraftRestoredNotice(formatDraftTimeLabel(pendingDraftOffer.savedAt));
    setPendingDraftOffer(null);
    hydratedVersionRef.current = -1;
    setEditorVersion((v) => v + 1);
  };

  const handleDismissPendingDraft = () => {
    deleteNoteDraft(profile, activeNote ? activeNote.id : null);
    setPendingDraftOffer(null);
  };

  const syncFromEditor = (markEdited: boolean) => {
    if (!editorRef.current) return;
    const serialized = serializeRichEditorToMarkdown(editorRef.current);
    setContent(serialized);
    if (markEdited) {
      setHasContentEdited(serialized.trim() !== initialSnapshotRef.current.content.trim());
    }
  };

  const updateToolbarState = () => {
    try {
      const sel = window.getSelection();
      if (!sel || !editorRef.current || !sel.rangeCount) return;
      if (!editorRef.current.contains(sel.anchorNode)) return;
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();

      const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        heading: block.includes('h2') || block.includes('h3') || block.includes('h1'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // ignore unsupported queryCommandState
    }
  };

  const focusAndRestoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const applyFormat = (command: 'bold' | 'italic' | 'heading' | 'ul' | 'ol' | 'quote') => {
    if (!editorRef.current) return;
    focusAndRestoreSelection();
    try {
      if (command === 'bold') {
        document.execCommand('bold', false);
      } else if (command === 'italic') {
        document.execCommand('italic', false);
      } else if (command === 'ul') {
        document.execCommand('insertUnorderedList', false);
      } else if (command === 'ol') {
        document.execCommand('insertOrderedList', false);
      } else if (command === 'heading') {
        const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
        document.execCommand('formatBlock', false, current.includes('h2') ? 'p' : 'h2');
      } else if (command === 'quote') {
        const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
        document.execCommand(
          'formatBlock',
          false,
          current.includes('blockquote') ? 'p' : 'blockquote'
        );
      }
    } catch {
      // ignore legacy execCommand errors
    }
    syncFromEditor(true);
    updateToolbarState();
  };

  const handleInsertMath = () => {
    const expr = mathDraft.trim();
    if (!expr || !editorRef.current) return;
    focusAndRestoreSelection();

    const doc = editorRef.current.ownerDocument;
    const chip = createMathChipElement(doc, expr, false);
    const space = doc.createTextNode(' ');

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.getRangeAt(0).startContainer)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(space);
      range.insertNode(chip);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      savedRangeRef.current = range.cloneRange();
    } else {
      editorRef.current.appendChild(chip);
      editorRef.current.appendChild(space);
    }

    setMathDraft('');
    setMathBarOpen(false);
    syncFromEditor(true);
  };

  const handleSelectTemplate = (nextTplId: NoteTemplateId) => {
    const tpl = getNoteTemplate(nextTplId);
    setTemplateId(tpl.id);
    if (!activeNote) {
      setContent(tpl.content);
      setCategory(tpl.defaultCategory);
    } else {
      const currentMd = getCurrentContent();
      setContent(currentMd.trim() ? `${currentMd.trimEnd()}\n\n${tpl.content}` : tpl.content);
    }
    setHasContentEdited(true);
    hydratedVersionRef.current = -1;
    setEditorVersion((v) => v + 1);
  };

  const openFullscreenEditor = (shouldFocus = true) => {
    shouldFocusOnHydrateRef.current = shouldFocus;
    hydratedVersionRef.current = -1;
    setEditorVersion((v) => v + 1);
    setFsMetaOpen(false);
    setMathBarOpen(false);
    setError('');
    setIsFullscreenEdit(true);
  };

  const closeFullscreenKeepDraft = () => {
    if (editorRef.current) {
      syncFromEditor(hasContentEdited);
    }
    setMathBarOpen(false);
    setFsMetaOpen(false);
    setIsFullscreenEdit(false);
  };

  const handleAddMediaItems = (items: NoteMediaItem[], localIds: string[]) => {
    setAttachments((prev) => [...prev, ...items]);
    if (localIds.length > 0) {
      pendingAddedLocalIdsRef.current.push(...localIds);
    }
  };

  const handleRemoveMediaItem = (mediaId: string) => {
    const target = attachments.find((a) => a.id === mediaId);
    setAttachments((prev) => prev.filter((a) => a.id !== mediaId));
    if (target && target.source === 'local') {
      if (pendingAddedLocalIdsRef.current.includes(mediaId)) {
        pendingAddedLocalIdsRef.current = pendingAddedLocalIdsRef.current.filter(
          (id) => id !== mediaId
        );
        void deleteNoteMediaBlobs([mediaId]);
      } else {
        pendingRemovedLocalIdsRef.current.push(mediaId);
      }
    }
  };

  const discardPendingNewMedia = () => {
    if (pendingAddedLocalIdsRef.current.length > 0) {
      const toDelete = [...pendingAddedLocalIdsRef.current];
      pendingAddedLocalIdsRef.current = [];
      void deleteNoteMediaBlobs(toDelete);
    }
  };

  const handleRequestCancelPage = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    discardPendingNewMedia();
    onCancel();
  };

  const handleSave = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Judul catatan wajib diisi.');
      if (isFullscreenEdit) {
        window.requestAnimationFrame(() => {
          fsTitleInputRef.current?.focus();
        });
      } else {
        setMetaExpanded(true);
        window.requestAnimationFrame(() => {
          titleInputRef.current?.focus();
        });
      }
      return;
    }

    const latestContent = getCurrentContent();
    const payload: NoteSavePayload = {
      title: cleanTitle,
      category,
      templateId,
      content: latestContent,
      tags: parsedTags,
      attachments,
    };

    const prevNoteId = activeNote ? activeNote.id : null;
    const result = onSave(payload);
    if (result) {
      setSavedNoteRefState(result);
    }

    // Clear auto-saved draft(s) once explicitly saved
    deleteNoteDraft(profile, prevNoteId);
    if (result && result.id !== prevNoteId) {
      deleteNoteDraft(profile, result.id);
    }

    if (pendingRemovedLocalIdsRef.current.length > 0) {
      const toRemove = [...pendingRemovedLocalIdsRef.current];
      pendingRemovedLocalIdsRef.current = [];
      void deleteNoteMediaBlobs(toRemove);
    }
    pendingAddedLocalIdsRef.current = [];

    initialSnapshotRef.current = {
      title: cleanTitle,
      category,
      templateId,
      content: latestContent,
      tagsInput: parsedTags.join(', '),
      attachmentIds: attachments.map((a) => a.id).join(','),
    };
    setContent(latestContent);
    setTagsInput(parsedTags.join(', '));
    setHasContentEdited(false);
    setHasSavedInSession(true);
    setPendingDraftOffer(null);
    setDraftRestoredNotice(null);
    setLastDraftSavedAt(null);
    setIsSavingDraft(false);
    setMathBarOpen(false);
    setFsMetaOpen(false);
    setError('');
    setMetaExpanded(false);
    setIsFullscreenEdit(false);
  };

  const draftStatusSuffix = isSavingDraft
    ? ' · Menyimpan draf…'
    : lastDraftSavedAt
      ? ` · Draf ${formatDraftTimeLabel(lastDraftSavedAt)}`
      : '';

  const statusText = isDirty
    ? `Belum disimpan${draftStatusSuffix}`
    : activeNote || hasSavedInSession
      ? 'Tersimpan'
      : 'Draf baru';

  const statusToneClass = isDirty
    ? 'text-amber-600 dark:text-amber-400'
    : activeNote || hasSavedInSession
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-[#6B7280] dark:text-[#9CA3AF]';

  const statusDotClass = isDirty
    ? 'bg-amber-500'
    : activeNote || hasSavedInSession
      ? 'bg-emerald-500'
      : 'bg-[#9CA3AF]';

  const toolbarBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium min-h-[36px] transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-manipulation ${
      active
        ? 'border-[#DE4C3A] bg-[#DE4C3A]/12 text-[#DE4C3A]'
        : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#26282C] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#303238]'
    }`;

  // True fullscreen editing overlay rendered via Portal over the entire screen (covering header, sidebar & bottom nav)
  const fullscreenOverlay = isFullscreenEdit
    ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mode edit catatan layar penuh"
          style={
            viewportBox
              ? { height: `${viewportBox.height}px`, top: `${viewportBox.top}px` }
              : undefined
          }
          className="fixed inset-x-0 top-0 z-[70] h-[100dvh] w-full flex flex-col bg-white dark:bg-[#18191A] overflow-hidden"
        >
          {/* Fullscreen Top Bar */}
          <header className="shrink-0 h-[56px] px-3 sm:px-5 border-b border-[#E5E7EB] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={closeFullscreenKeepDraft}
              aria-label="Tutup mode layar penuh"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer shrink-0 min-h-[38px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Selesai</span>
            </button>

            <div className="min-w-0 flex-1 text-center px-1">
              <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                {activeNote ? 'Edit Catatan' : 'Catatan Baru'}
              </p>
              <p className={`text-[10px] inline-flex items-center justify-center gap-1 font-medium ${statusToneClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
                <span className="truncate">{statusText}</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer shrink-0 min-h-[38px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan</span>
            </button>
          </header>

          {/* Scrollable Fullscreen Writing Canvas */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-white dark:bg-[#18191A]">
            <div className="max-w-3xl mx-auto px-4 sm:px-8 pt-4 pb-8 flex flex-col min-h-full">
              {/* Editable Title right inside fullscreen canvas */}
              {pendingDraftOffer && (
                <div className="mb-3 rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <History className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span className="leading-relaxed">
                      Draf otomatis ditemukan ({formatDraftTimeLabel(pendingDraftOffer.savedAt)}).
                      Pulihkan perubahan yang belum disimpan?
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDismissPendingDraft}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-400/60 dark:border-amber-600/60 font-medium hover:bg-amber-100/70 dark:hover:bg-amber-900/40 cursor-pointer"
                    >
                      Abaikan
                    </button>
                    <button
                      type="button"
                      onClick={handleRestorePendingDraft}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                    >
                      Pulihkan Draf
                    </button>
                  </div>
                </div>
              )}
              <input
                ref={fsTitleInputRef}
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Judul catatan..."
                aria-label="Judul catatan"
                className="w-full bg-transparent font-display text-xl sm:text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none break-words"
              />
              {error && <p className="text-xs text-[#DE4C3A] mt-1">{error}</p>}

              {/* Subtle clickable metadata summary inside fullscreen */}
              <div className="mt-2 pb-3 border-b border-[#F0F1F4] dark:border-[#26282C]">
                <button
                  type="button"
                  onClick={() => setFsMetaOpen((v) => !v)}
                  className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#DE4C3A] cursor-pointer text-left"
                >
                  <span className="font-semibold text-[#DE4C3A]">Bab {currentChapterNumber}</span>
                  <span>·</span>
                  <span>Kategori: {category}</span>
                  <span>·</span>
                  <span>{activeTpl.shortLabel}</span>
                  {parsedTags.length > 0 && (
                    <>
                      <span>·</span>
                      <span>{parsedTags.length} tag</span>
                    </>
                  )}
                  <span className="inline-flex items-center gap-0.5 ml-1 text-[#9CA3AF]">
                    <SlidersHorizontal className="w-3 h-3" />
                    {fsMetaOpen ? 'Tutup info' : 'Ubah info'}
                  </span>
                </button>

                {fsMetaOpen && (
                  <div className="mt-3 p-3 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#1E1F22] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="fs-category-select"
                          className="block text-[11px] font-medium text-[#374151] dark:text-[#D1D5DB]"
                        >
                          Kategori / Mata Pelajaran
                        </label>
                        <select
                          id="fs-category-select"
                          value={category}
                          onChange={(e) => setCategory(e.target.value as TaskCategory)}
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                        >
                          {NOTE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="fs-tags-input"
                          className="block text-[11px] font-medium text-[#374151] dark:text-[#D1D5DB]"
                        >
                          Tag (pisahkan koma)
                        </label>
                        <input
                          id="fs-tags-input"
                          type="text"
                          value={tagsInput}
                          onChange={(e) => setTagsInput(e.target.value)}
                          placeholder="fisika, ujian, kutipan"
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {NOTE_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleSelectTemplate(tpl.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                            templateId === tpl.id
                              ? 'border-[#DE4C3A] bg-[#DE4C3A]/10 text-[#DE4C3A] font-semibold'
                              : 'border-[#E5E7EB] dark:border-[#34363C] text-[#4B5563] dark:text-[#D1D5DB]'
                          }`}
                        >
                          + {tpl.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Direct-Edit Rich Text Surface */}
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="Isi catatan layar penuh"
                inputMode="text"
                spellCheck
                autoCorrect="on"
                autoCapitalize="sentences"
                data-placeholder="Mulai mengetik catatan di sini seperti di aplikasi catatan HP..."
                onInput={() => {
                  syncFromEditor(true);
                  updateToolbarState();
                }}
                onKeyUp={updateToolbarState}
                onMouseUp={updateToolbarState}
                onBlur={() => syncFromEditor(hasContentEdited)}
                onPaste={(e) => {
                  e.preventDefault();
                  const text = e.clipboardData.getData('text/plain');
                  document.execCommand('insertText', false, text);
                  syncFromEditor(true);
                }}
                className="note-rich-editor flex-1 min-h-[260px] pt-4 pb-8 text-[15px] sm:text-base text-[#1F2329] dark:text-[#F3F4F6] bg-transparent"
              />

              {attachments.length > 0 && (
                <div className="pt-4 pb-10 border-t border-[#F0F1F4] dark:border-[#26282C]">
                  <NoteMediaGallery
                    attachments={attachments}
                    compact
                    onRemove={handleRemoveMediaItem}
                    onOpenAddModal={() => setMediaModalOpen(true)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Docked Bottom Formatting Toolbar (rides cleanly above mobile soft keyboard) */}
          <div className="shrink-0 border-t border-[#E5E7EB] dark:border-[#2A2C31] bg-[#FAFAFB] dark:bg-[#1E1F22] px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-2">
            {mathBarOpen && (
              <div className="max-w-3xl mx-auto flex items-center gap-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] p-1.5">
                <input
                  type="text"
                  value={mathDraft}
                  onChange={(e) => setMathDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleInsertMath();
                    }
                  }}
                  placeholder="Rumus, mis. E = mc^2"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-transparent text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                />
                <button
                  type="button"
                  onClick={handleInsertMath}
                  className="px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer shrink-0"
                >
                  Sisipkan
                </button>
                <button
                  type="button"
                  onClick={() => setMathBarOpen(false)}
                  aria-label="Tutup input rumus"
                  className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div
              aria-label="Alat format teks"
              className="max-w-3xl mx-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:justify-center pb-0.5"
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('heading')}
                title="H2 Subjudul"
                aria-label="H2 Subjudul"
                className={toolbarBtnClass(activeFormats.heading)}
              >
                <Heading2 className="w-3.5 h-3.5 shrink-0" />
                <span>H2 Subjudul</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('bold')}
                title="B Tebal"
                aria-label="Tebal"
                className={toolbarBtnClass(activeFormats.bold)}
              >
                <Bold className="w-3.5 h-3.5 shrink-0" />
                <span>Tebal</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('italic')}
                title="I Miring"
                aria-label="Miring"
                className={toolbarBtnClass(activeFormats.italic)}
              >
                <Italic className="w-3.5 h-3.5 shrink-0" />
                <span>Miring</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('ul')}
                title="Daftar Poin"
                aria-label="Daftar Poin"
                className={toolbarBtnClass(activeFormats.ul)}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>Poin</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('ol')}
                title="Daftar Bernomor"
                aria-label="Daftar Bernomor"
                className={toolbarBtnClass(activeFormats.ol)}
              >
                <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                <span>Nomor</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('quote')}
                title="Kutipan"
                aria-label="Kutipan"
                className={toolbarBtnClass(false)}
              >
                <Quote className="w-3.5 h-3.5 shrink-0" />
                <span>Kutipan</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMathBarOpen((v) => !v)}
                title="Sisipkan Rumus"
                aria-label="Sisipkan Rumus"
                className={toolbarBtnClass(mathBarOpen)}
              >
                <Sigma className="w-3.5 h-3.5 shrink-0" />
                <span>Rumus</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMediaModalOpen(true)}
                title="Tambah Gambar atau Video"
                aria-label="Tambah Gambar atau Video"
                className={toolbarBtnClass(mediaModalOpen || attachments.length > 0)}
              >
                <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                <span>Media{attachments.length > 0 ? ` (${attachments.length})` : ''}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="space-y-4 pb-8 min-w-0">
      {/* Normal Note Page Sticky Top Bar */}
      <div className="sticky top-13 md:top-0 z-20 h-[62px] -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-[#F5F6F8]/95 dark:bg-[#18191A]/95 backdrop-blur-md border-b border-[#E5E7EB] dark:border-[#2A2C31] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleRequestCancelPage}
            aria-label="Kembali ke daftar catatan"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer shrink-0 min-h-[38px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Kembali</span>
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-sm sm:text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] truncate">
              {title.trim() ? title.trim() : activeNote ? 'Catatan' : 'Catatan Baru'}
            </h1>
            <p className="text-[11px] flex items-center gap-1.5 min-w-0">
              <span className="hidden sm:inline text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                Bab {currentChapterNumber}
              </span>
              <span className="hidden sm:inline text-[#D1D5DB] dark:text-[#4B5563]">·</span>
              <span className={`inline-flex items-center gap-1 font-medium min-w-0 ${statusToneClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
                <span className="truncate">{statusText}</span>
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openFullscreenEditor(true)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer min-h-[38px] ${
              isDirty
                ? 'border border-[#DE4C3A]/45 bg-white dark:bg-[#1E1F22] text-[#DE4C3A] hover:bg-[#DE4C3A]/8'
                : 'bg-[#DE4C3A] text-white hover:bg-[#C93F2E]'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          {isDirty && (
            <button
              type="button"
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer min-h-[38px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan</span>
            </button>
          )}
        </div>
      </div>

      {/* Draft Recovery Banner */}
      {pendingDraftOffer && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <History className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold">Draf otomatis ditemukan</p>
              <p className="text-amber-800/90 dark:text-amber-200/90 leading-relaxed">
                Ada perubahan yang belum sempat disimpan ({formatDraftTimeLabel(pendingDraftOffer.savedAt)}).
                Ingin memulihkannya?
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDismissPendingDraft}
              className="px-3 py-1.5 rounded-xl border border-amber-400/60 dark:border-amber-600/60 font-medium hover:bg-amber-100/70 dark:hover:bg-amber-900/40 cursor-pointer"
            >
              Abaikan
            </button>
            <button
              type="button"
              onClick={handleRestorePendingDraft}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
            >
              Pulihkan Draf
            </button>
          </div>
        </div>
      )}

      {draftRestoredNotice && !pendingDraftOffer && isDirty && (
        <div className="rounded-xl border border-emerald-300/70 dark:border-emerald-700/50 bg-emerald-50 dark:bg-emerald-950/25 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-100">
          <span>
            Draf otomatis ({draftRestoredNotice}) telah dipulihkan. Tekan <strong>Simpan</strong>{' '}
            untuk menyimpan permanen ke daftar catatan.
          </span>
          <button
            type="button"
            onClick={() => setDraftRestoredNotice(null)}
            aria-label="Tutup pemberitahuan draf"
            className="p-1 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Metadata & Settings Card */}
      <form onSubmit={handleSave} className="space-y-4">
        <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden">
          <button
            type="button"
            onClick={() => setMetaExpanded((v) => !v)}
            aria-expanded={metaExpanded}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAFAFB] dark:hover:bg-[#24262B] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <SlidersHorizontal className="w-4 h-4 text-[#DE4C3A] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                  Pengaturan & Metadata Catatan
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                  Bab {currentChapterNumber} dari {currentTotalChapters} · Kategori: {category} ·{' '}
                  {activeTpl.shortLabel}
                  {parsedTags.length > 0 ? ` · ${parsedTags.length} tag` : ''}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
              <span className="hidden sm:inline">{metaExpanded ? 'Lipat' : 'Ubah'}</span>
              {metaExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          {metaExpanded && (
            <div className="px-4 pb-4 pt-2 border-t border-[#F0F1F4] dark:border-[#2A2C31] space-y-4">
              {/* Template selector */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                  {activeNote ? 'Sisipkan Template Tambahan' : 'Template Catatan Aktif'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {NOTE_TEMPLATES.map((tpl) => {
                    const active = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'border-[#DE4C3A] bg-[#DE4C3A]/8 text-[#DE4C3A] font-semibold'
                            : 'border-[#E5E7EB] dark:border-[#34363C] text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
                        }`}
                      >
                        {tpl.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug">
                  {activeTpl.description}
                </p>

                {/* Live mini outline of what changes inside Materi when switching template */}
                {(() => {
                  const headings = activeTpl.content
                    .split('\n')
                    .map((line) => line.trim())
                    .filter((line) => line.startsWith('## '))
                    .map((line) => line.replace(/^##\s+/, ''));
                  return (
                    <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                          Isi Kerangka: {activeTpl.shortLabel}
                        </p>
                        <p className="text-[11px] text-[#374151] dark:text-[#D1D5DB] leading-relaxed break-words">
                          {headings.length > 0
                            ? headings.join(' · ')
                            : 'Halaman kosong — bebas menulis dari nol.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          document
                            .getElementById('note-materi-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="text-[11px] font-semibold text-[#DE4C3A] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Lihat Materi ↓
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label
                  htmlFor="note-page-title-input"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                >
                  Judul Catatan / Bab
                </label>
                <input
                  ref={titleInputRef}
                  id="note-page-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={`Contoh: ${activeTpl.defaultTitle}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                />
                {error && <p className="text-xs text-[#DE4C3A]">{error}</p>}
              </div>

              {/* Category, Chapter position & Tags */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="note-page-category-select"
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                  >
                    Kategori / Mata Pelajaran
                  </label>
                  <select
                    id="note-page-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TaskCategory)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                  >
                    {NOTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                    Kelompok mata pelajaran utama.
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Posisi Bab
                  </p>
                  <div className="px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-sm font-medium text-[#DE4C3A] tabular-nums">
                    Bab {currentChapterNumber} dari {currentTotalChapters}
                  </div>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                    Ubah urutan di daftar catatan.
                  </p>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="note-page-tags-input"
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                  >
                    Tag (pisahkan koma)
                  </label>
                  <input
                    id="note-page-tags-input"
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="mis. fisika, ujian, kutipan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                  />
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                    Kata kunci pencarian tambahan.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Note Reading Card with Clear Fullscreen Edit Trigger */}
        <section
          id="note-materi-section"
          className="scroll-mt-32 rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[#F0F1F4] dark:border-[#2A2C31] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                Materi Catatan
              </span>
              {!isDirty && (activeNote || hasSavedInSession) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  <span>Tersimpan</span>
                </span>
              )}
              {isDirty && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>Belum disimpan</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMediaModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-[#374151] dark:text-[#D1D5DB] text-xs font-semibold hover:border-[#DE4C3A]/50 hover:text-[#DE4C3A] transition-colors cursor-pointer shrink-0"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#DE4C3A]" />
                <span>Media{attachments.length > 0 ? ` (${attachments.length})` : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => openFullscreenEditor(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DE4C3A]/35 bg-[#DE4C3A]/8 text-[#DE4C3A] text-xs font-semibold hover:bg-[#DE4C3A]/15 transition-colors cursor-pointer shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit Layar Penuh</span>
                <span className="sm:hidden">Layar Penuh</span>
              </button>
            </div>
          </div>

          <div className="min-h-[48vh] px-4 py-5 pb-10 sm:px-6 sm:py-6 bg-[#FAFAFB] dark:bg-[#18191A]">
            <div className="mb-4 pb-3 border-b border-[#E5E7EB] dark:border-[#2E3035] space-y-1.5">
              <p className="text-[11px] font-semibold text-[#DE4C3A]">
                Bab {currentChapterNumber} · Kategori: {category}
              </p>
              {title.trim() ? (
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6] break-words">
                  {title.trim()}
                </h2>
              ) : (
                <p className="text-sm italic text-[#9CA3AF]">Catatan tanpa judul</p>
              )}
              {parsedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {parsedTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] bg-white dark:bg-[#26282C] border border-[#E5E7EB] dark:border-[#34363C] px-2 py-0.5 rounded-md"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {content.trim() ? (
              <div className="space-y-6">
                <AssistantMarkdown content={content} />
                <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#2E3035]">
                  <NoteMediaGallery
                    attachments={attachments}
                    onRemove={handleRemoveMediaItem}
                    onOpenAddModal={() => setMediaModalOpen(true)}
                  />
                </div>
                <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#2E3035]">
                  <button
                    type="button"
                    onClick={() => openFullscreenEditor(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:border-[#DE4C3A]/50 hover:text-[#DE4C3A] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit catatan ini (layar penuh)</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                    Catatan ini masih kosong.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openFullscreenEditor(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>Edit &amp; Mulai Menulis</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs sm:text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:border-[#DE4C3A]/50 transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-[#DE4C3A]" />
                      <span>Tambah Gambar / Video</span>
                    </button>
                  </div>
                </div>
                {attachments.length > 0 && (
                  <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#2E3035]">
                    <NoteMediaGallery
                      attachments={attachments}
                      onRemove={handleRemoveMediaItem}
                      onOpenAddModal={() => setMediaModalOpen(true)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Bottom quick action buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={handleRequestCancelPage}
            className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs sm:text-sm font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
          >
            Kembali
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openFullscreenEditor(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#DE4C3A]/45 bg-white dark:bg-[#1E1F22] text-[#DE4C3A] text-xs sm:text-sm font-semibold hover:bg-[#DE4C3A]/8 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit</span>
            </button>

            {isDirty && (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{activeNote ? 'Simpan Perubahan' : 'Simpan Catatan'}</span>
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Fullscreen Edit Portal */}
      {fullscreenOverlay}

      {/* Add Image / Video Modal */}
      <AddNoteMediaModal
        isOpen={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onAddMediaItems={handleAddMediaItems}
      />

      {/* Unsaved Changes Confirmation Dialog */}
      {confirmDiscardOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="discard-note-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-4 shadow-xl">
              <div className="space-y-1.5">
                <h3
                  id="discard-note-title"
                  className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]"
                >
                  Keluar tanpa menyimpan?
                </h3>
                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                  Ada perubahan catatan yang belum disimpan. Jika Anda keluar sekarang, perubahan
                  tersebut akan hilang.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscardOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                >
                  Tetap di Catatan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscardOpen(false);
                    deleteNoteDraft(profile, activeNote ? activeNote.id : null);
                    discardPendingNewMedia();
                    onCancel();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer"
                >
                  Keluar Tanpa Menyimpan
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
