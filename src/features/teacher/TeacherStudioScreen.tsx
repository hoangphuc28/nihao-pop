import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckSquare,
  Copy,
  CopyPlus,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  GripVertical,
  Lock,
  Play,
  Plus,
  Save,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { HskLevel, Lang, VocabEntry } from '../../data/types';
import { ALL_HSK_LEVELS, formatHskLabel, getDisplayMeaning, loadAllHskLevels } from '../../data/vocabLoader';
import { filterDictionary } from '../../engine/dictionarySearch';
import {
  createNewDeck,
  duplicateDeck,
  extractTonesFromMarkedPinyin,
  fetchDeckByShareCode,
  getDeckFolders,
  parseBulkCsvLines,
  type TeacherDeck,
  type TeacherDeckItem,
} from '../../storage/teacherStore';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { ConfirmModal } from '../../components/ConfirmModal';
import { TonePinyin } from '../../components/TonePinyin';
import { t } from '../../i18n';
import { checkContentSafety, checkFieldsSafety } from '../../utils/contentFilter';

export interface TeacherStudioScreenProps {
  lang: Lang;
  decks: TeacherDeck[];
  folders: string[];
  isSignedIn: boolean;
  authorName?: string;
  onSaveDeck: (deck: TeacherDeck) => void;
  onDeleteDeck: (deckId: string) => void;
  onReorderDecks?: (orderedDecks: TeacherDeck[]) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (name: string) => void;
  onStudyDeck: (deck: TeacherDeck) => void;
}

type AddTab = 'manual' | 'pick' | 'bulk';

type PendingConfirm =
  | { kind: 'deck'; deck: TeacherDeck }
  | { kind: 'folder'; name: string }
  | { kind: 'word'; item: TeacherDeckItem }
  | { kind: 'selectedWords'; ids: string[] }
  | { kind: 'clearAllWords'; count: number }
  | null;

export function TeacherStudioScreen({
  lang,
  decks,
  folders,
  isSignedIn,
  authorName,
  onSaveDeck,
  onDeleteDeck,
  onReorderDecks,
  onCreateFolder,
  onDeleteFolder,
  onStudyDeck,
}: TeacherStudioScreenProps): React.JSX.Element {
  const [editingDeck, setEditingDeck] = useState<TeacherDeck | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const [addTab, setAddTab] = useState<AddTab>('manual');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [wordAddedToast, setWordAddedToast] = useState(false);
  const [moveToast, setMoveToast] = useState<string | null>(null);

  // Multi-select words in editor right panel
  const [selectedWordIds, setSelectedWordIds] = useState<Set<string>>(new Set());

  // Inline quick-create folder inside deck editor
  const [showEditorNewFolder, setShowEditorNewFolder] = useState(false);
  const [editorNewFolderName, setEditorNewFolderName] = useState('');

  // Confirm modal state
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);

  // Duplicate deck modal state (creates an independent copy with a new ID in target folder)
  const [duplicateTargetDeck, setDuplicateTargetDeck] = useState<TeacherDeck | null>(null);
  const [duplicateDestFolder, setDuplicateDestFolder] = useState<string>('');

  // Folder filter & creation state ('__all__' | '__none__' | folderName)
  const [activeFolder, setActiveFolder] = useState<string>('__all__');
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);

  // Drag-and-drop state in Library View
  const [draggingDeckId, setDraggingDeckId] = useState<string | null>(null);
  const [dragOverDeckId, setDragOverDeckId] = useState<string | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);

  // Join by code state
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  // Manual add state
  const [hanzi, setHanzi] = useState('');
  const [pinyin, setPinyin] = useState('');
  const [meaningVi, setMeaningVi] = useState('');
  const [exampleZh, setExampleZh] = useState('');
  const [exampleVi, setExampleVi] = useState('');

  // Quick pick from HSK 3.0 state
  const [hskPool, setHskPool] = useState<VocabEntry[] | null>(null);
  const [loadingHsk, setLoadingHsk] = useState(false);
  const [pickQuery, setPickQuery] = useState('');
  const [pickHskLevel, setPickHskLevel] = useState<'all' | HskLevel>('all');
  const [pickLimit, setPickLimit] = useState(60);

  // Bulk paste CSV state
  const [bulkText, setBulkText] = useState('');

  const allFolderNames = useMemo(() => {
    const set = new Set<string>(folders);
    for (const d of decks) {
      for (const f of getDeckFolders(d)) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [folders, decks]);

  const visibleDecks = useMemo(() => {
    if (activeFolder === '__all__') return decks;
    if (activeFolder === '__none__') {
      return decks.filter((d) => getDeckFolders(d).length === 0);
    }
    return decks.filter((d) => getDeckFolders(d).includes(activeFolder));
  }, [decks, activeFolder]);

  const flashWordAdded = () => {
    setWordAddedToast(true);
    window.setTimeout(() => setWordAddedToast(false), 1600);
  };

  const flashSavedToast = () => {
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2000);
  };

  const flashMoveToast = (msg: string) => {
    setMoveToast(msg);
    window.setTimeout(() => setMoveToast(null), 2200);
  };

  const updateDraft = (updater: (prev: TeacherDeck) => TeacherDeck) => {
    setEditingDeck((prev) => (prev ? updater(prev) : prev));
    setHasUnsavedChanges(true);
  };

  // Directly open editor with an unsaved draft (no popup, waits for explicit "Tạo bộ từ")
  const handleCreateNewDeckDirect = () => {
    soundEngine.playPop();
    const preselectedFolder =
      activeFolder !== '__all__' && activeFolder !== '__none__' ? [activeFolder] : [];
    const fresh = createNewDeck('', preselectedFolder, {
      description: '',
      isPublic: false,
      authorName,
    });
    setEditingDeck(fresh);
    setIsCreatingNew(true);
    setHasUnsavedChanges(false);
    setTitleError(false);
    setSelectedWordIds(new Set());
    setShowEditorNewFolder(false);
    setEditorNewFolderName('');
    setAddTab('manual');
  };

  const handleOpenEditDeck = (deck: TeacherDeck) => {
    soundEngine.playPop();
    const normalizedFolders = getDeckFolders(deck);
    setEditingDeck({
      ...deck,
      folder: normalizedFolders[0],
      folders: normalizedFolders,
    });
    setIsCreatingNew(false);
    setHasUnsavedChanges(false);
    setTitleError(false);
    setSelectedWordIds(new Set());
    setShowEditorNewFolder(false);
    setEditorNewFolderName('');
  };

  const commitCurrentDeck = (): TeacherDeck | null => {
    if (!editingDeck) return null;
    if (!editingDeck.title.trim()) {
      setTitleError(true);
      return null;
    }
    const deckSafety = checkFieldsSafety([
      editingDeck.title,
      editingDeck.description,
      editingDeck.lessonNotes,
      ...editingDeck.items.flatMap((it) => [
        it.hanzi,
        it.pinyin,
        it.meaningVi,
        it.meaningEn,
        it.exampleZh,
        it.exampleVi,
      ]),
    ]);
    if (!deckSafety.allowed) {
      soundEngine.playWrong();
      setModerationError(
        lang === 'vi'
          ? `Nội dung chứa từ ngữ nhạy cảm không được phép ("${deckSafety.flaggedTerm}"). Vui lòng chỉnh sửa lại trước khi lưu.`
          : `Content contains a restricted term ("${deckSafety.flaggedTerm}"). Please edit before saving.`,
      );
      return null;
    }
    setModerationError(null);
    setTitleError(false);
    const normalizedFolders = getDeckFolders(editingDeck);
    const finalized: TeacherDeck = {
      ...editingDeck,
      title: editingDeck.title.trim(),
      folder: normalizedFolders[0],
      folders: normalizedFolders,
      authorName: editingDeck.authorName || authorName,
      updatedAt: new Date().toISOString(),
    };
    onSaveDeck(finalized);
    setEditingDeck(finalized);
    setIsCreatingNew(false);
    setHasUnsavedChanges(false);
    soundEngine.playCorrect(1);
    flashSavedToast();
    return finalized;
  };

  const handleBackClick = () => {
    soundEngine.playPop();
    if (hasUnsavedChanges) {
      setShowUnsavedModal(true);
      return;
    }
    setEditingDeck(null);
    setIsCreatingNew(false);
    setSelectedWordIds(new Set());
  };

  const handleDiscardAndBack = () => {
    soundEngine.playPop();
    setShowUnsavedModal(false);
    setEditingDeck(null);
    setIsCreatingNew(false);
    setHasUnsavedChanges(false);
    setSelectedWordIds(new Set());
  };

  const handleSaveAndBack = () => {
    if (!editingDeck) return;
    const saved = commitCurrentDeck();
    if (!saved) {
      // Missing title — close modal so user sees the required title error
      setShowUnsavedModal(false);
      return;
    }
    setShowUnsavedModal(false);
    setEditingDeck(null);
    setSelectedWordIds(new Set());
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const safety = checkContentSafety(trimmed);
    if (!safety.allowed) {
      soundEngine.playWrong();
      setModerationError(
        lang === 'vi'
          ? `Tên thư mục chứa từ ngữ nhạy cảm ("${safety.flaggedTerm}"). Vui lòng đặt tên khác.`
          : `Folder name contains a restricted term ("${safety.flaggedTerm}").`,
      );
      return;
    }
    setModerationError(null);
    soundEngine.playPop();
    onCreateFolder(trimmed);
    setActiveFolder(trimmed);
    setNewFolderName('');
    setShowNewFolderInput(false);
  };

  const handleToggleEditorFolder = (fname: string) => {
    if (!editingDeck) return;
    soundEngine.playPop();
    updateDraft((prev) => {
      const current = getDeckFolders(prev)[0];
      const nextFolder = current === fname ? undefined : fname;
      return {
        ...prev,
        folder: nextFolder,
        folders: nextFolder ? [nextFolder] : [],
      };
    });
  };

  const handleEditorQuickCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editorNewFolderName.trim();
    if (!trimmed || !editingDeck) return;
    const safety = checkContentSafety(trimmed);
    if (!safety.allowed) {
      soundEngine.playWrong();
      setModerationError(
        lang === 'vi'
          ? `Tên thư mục chứa từ ngữ nhạy cảm ("${safety.flaggedTerm}"). Vui lòng đặt tên khác.`
          : `Folder name contains a restricted term ("${safety.flaggedTerm}").`,
      );
      return;
    }
    setModerationError(null);
    soundEngine.playPop();
    onCreateFolder(trimmed);
    updateDraft((prev) => ({
      ...prev,
      folder: trimmed,
      folders: [trimmed],
    }));
    setEditorNewFolderName('');
    setShowEditorNewFolder(false);
  };

  const handleOpenDuplicateModal = (deck: TeacherDeck) => {
    soundEngine.playPop();
    setDuplicateTargetDeck(deck);
    setDuplicateDestFolder(getDeckFolders(deck)[0] ?? '');
  };

  const handleConfirmDuplicate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicateTargetDeck) return;
    const copy = duplicateDeck(
      duplicateTargetDeck,
      duplicateDestFolder || undefined,
      lang === 'vi' ? '(Bản sao)' : '(Copy)',
    );
    soundEngine.playCorrect(1);
    onSaveDeck(copy);
    setDuplicateTargetDeck(null);
    flashMoveToast(
      duplicateDestFolder
        ? t(lang, 'teacher.duplicatedToFolder', { folder: duplicateDestFolder })
        : t(lang, 'teacher.duplicatedToast'),
    );
  };

  const handleCopyShare = async (deck: TeacherDeck) => {
    soundEngine.playPop();
    const url = `${window.location.origin}/?deck=${encodeURIComponent(deck.shareCode)}`;
    try {
      await navigator.clipboard.writeText(`${deck.title} (${deck.shareCode})\n${url}`);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
    setCopiedId(deck.id);
    window.setTimeout(() => setCopiedId((curr) => (curr === deck.id ? null : curr)), 2000);
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoining(true);
    setJoinError(null);
    const found = await fetchDeckByShareCode(code);
    setJoining(false);
    if (!found) {
      setJoinError(t(lang, 'teacher.codeNotFound'));
      return;
    }
    soundEngine.playCorrect(1);
    onStudyDeck(found);
  };

  const handleOpenPickTab = async () => {
    soundEngine.playPop();
    setAddTab('pick');
    if (!hskPool && !loadingHsk) {
      setLoadingHsk(true);
      try {
        const all = await loadAllHskLevels();
        setHskPool(all);
      } finally {
        setLoadingHsk(false);
      }
    }
  };

  // Hide already-picked words from HSK 3.0 picker for rapid continuous picking
  const addedHanziSet = useMemo(
    () => new Set((editingDeck?.items ?? []).map((it) => it.hanzi)),
    [editingDeck?.items],
  );

  const allFilteredHskPick = useMemo(() => {
    if (!hskPool) return [];
    const byLevel =
      pickHskLevel === 'all' ? hskPool : hskPool.filter((e) => e.hsk === pickHskLevel);
    const q = pickQuery.trim();
    const matches = q ? filterDictionary(byLevel, q, 'all', {}) : byLevel;
    return matches.filter((entry) => !addedHanziSet.has(entry.hanzi));
  }, [hskPool, pickHskLevel, pickQuery, addedHanziSet]);

  const filteredHskPick = useMemo(
    () => allFilteredHskPick.slice(0, pickLimit),
    [allFilteredHskPick, pickLimit],
  );

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDeck || !hanzi.trim() || !pinyin.trim() || !meaningVi.trim()) return;
    const safety = checkFieldsSafety([hanzi, pinyin, meaningVi, exampleZh, exampleVi]);
    if (!safety.allowed) {
      soundEngine.playWrong();
      setModerationError(
        lang === 'vi'
          ? `Từ vựng chứa nội dung nhạy cảm ("${safety.flaggedTerm}") và đã bị bộ lọc chặn.`
          : `Vocabulary entry contains a restricted term ("${safety.flaggedTerm}") and was blocked.`,
      );
      return;
    }
    setModerationError(null);
    soundEngine.playCorrect(1);
    const newItem: TeacherDeckItem = {
      id: `item-${Date.now()}`,
      hanzi: hanzi.trim(),
      pinyin: pinyin.trim(),
      tones: extractTonesFromMarkedPinyin(pinyin.trim()),
      meaningVi: meaningVi.trim(),
      meaningEn: meaningVi.trim(),
      exampleZh: exampleZh.trim() || undefined,
      exampleVi: exampleVi.trim() || undefined,
    };
    updateDraft((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
    setHanzi('');
    setPinyin('');
    setMeaningVi('');
    setExampleZh('');
    setExampleVi('');
    flashWordAdded();
  };

  const handlePickHskEntry = (entry: VocabEntry) => {
    if (!editingDeck) return;
    if (addedHanziSet.has(entry.hanzi)) return;
    soundEngine.playPop();
    const newItem: TeacherDeckItem = {
      id: `item-${Date.now()}-${entry.id}`,
      hanzi: entry.hanzi,
      pinyin: entry.pinyin,
      tones: entry.tones,
      meaningVi: entry.meaningVi || getDisplayMeaning(entry, 'vi'),
      meaningEn: entry.meaningEn.slice(0, 2).join('; '),
      hanViet: entry.hanViet,
    };
    updateDraft((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
    flashWordAdded();
  };

  const handleBulkImport = () => {
    if (!editingDeck || !bulkText.trim()) return;
    const parsed = parseBulkCsvLines(bulkText);
    if (parsed.length === 0) return;
    const safeItems = parsed.filter(
      (it) =>
        checkFieldsSafety([
          it.hanzi,
          it.pinyin,
          it.meaningVi,
          it.meaningEn,
          it.exampleZh,
          it.exampleVi,
        ]).allowed,
    );
    const blockedCount = parsed.length - safeItems.length;
    if (blockedCount > 0) {
      soundEngine.playWrong();
      setModerationError(
        lang === 'vi'
          ? `Đã chặn ${blockedCount} dòng chứa từ ngữ nhạy cảm.${safeItems.length > 0 ? ` Đã thêm ${safeItems.length} từ hợp lệ.` : ''}`
          : `Blocked ${blockedCount} line(s) containing restricted content.${safeItems.length > 0 ? ` Added ${safeItems.length} valid entries.` : ''}`,
      );
    } else {
      setModerationError(null);
    }
    if (safeItems.length === 0) return;
    soundEngine.playCorrect(1);
    updateDraft((prev) => ({
      ...prev,
      items: [...prev.items, ...safeItems],
    }));
    setBulkText('');
    flashWordAdded();
  };

  const toggleSelectWord = (id: string) => {
    setSelectedWordIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllWords = () => {
    if (!editingDeck) return;
    if (selectedWordIds.size === editingDeck.items.length) {
      setSelectedWordIds(new Set());
    } else {
      setSelectedWordIds(new Set(editingDeck.items.map((it) => it.id)));
    }
  };

  // Drag-and-drop handlers for Library View
  const handleDeckDragStart = (e: React.DragEvent, deckId: string) => {
    setDraggingDeckId(deckId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', deckId);
  };

  const handleDeckDragEnd = () => {
    setDraggingDeckId(null);
    setDragOverDeckId(null);
    setDragOverFolder(null);
  };

  const handleDropOnDeck = (e: React.DragEvent, targetDeckId: string) => {
    e.preventDefault();
    const sourceDeckId = draggingDeckId || e.dataTransfer.getData('text/plain');
    setDraggingDeckId(null);
    setDragOverDeckId(null);
    if (!sourceDeckId || sourceDeckId === targetDeckId) return;

    const fromIdx = decks.findIndex((d) => d.id === sourceDeckId);
    const toIdx = decks.findIndex((d) => d.id === targetDeckId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...decks];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    soundEngine.playPop();
    onReorderDecks?.(reordered);
  };

  const handleDropOnFolder = (e: React.DragEvent, folderTarget: string) => {
    e.preventDefault();
    const sourceDeckId = draggingDeckId || e.dataTransfer.getData('text/plain');
    setDraggingDeckId(null);
    setDragOverFolder(null);
    if (!sourceDeckId || folderTarget === '__all__') return;

    const deck = decks.find((d) => d.id === sourceDeckId);
    if (!deck) return;

    const nextFolder = folderTarget === '__none__' ? undefined : folderTarget;
    if (getDeckFolders(deck)[0] === nextFolder) return;

    const updated: TeacherDeck = {
      ...deck,
      folder: nextFolder,
      folders: nextFolder ? [nextFolder] : [],
      updatedAt: new Date().toISOString(),
    };
    soundEngine.playCorrect(1);
    onSaveDeck(updated);
    flashMoveToast(
      !nextFolder
        ? t(lang, 'teacher.movedToUncategorized')
        : t(lang, 'teacher.movedToFolder', { folder: nextFolder }),
    );
  };

  const handleExecuteConfirm = () => {
    if (!pendingConfirm) return;
    soundEngine.playPop();
    if (pendingConfirm.kind === 'deck') {
      onDeleteDeck(pendingConfirm.deck.id);
      if (editingDeck?.id === pendingConfirm.deck.id) {
        setEditingDeck(null);
        setHasUnsavedChanges(false);
      }
    } else if (pendingConfirm.kind === 'folder') {
      onDeleteFolder(pendingConfirm.name);
      if (activeFolder === pendingConfirm.name) {
        setActiveFolder('__all__');
      }
    } else if (pendingConfirm.kind === 'word' && editingDeck) {
      updateDraft((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== pendingConfirm.item.id),
      }));
      setSelectedWordIds((prev) => {
        const next = new Set(prev);
        next.delete(pendingConfirm.item.id);
        return next;
      });
    } else if (pendingConfirm.kind === 'selectedWords' && editingDeck) {
      const removeSet = new Set(pendingConfirm.ids);
      updateDraft((prev) => ({
        ...prev,
        items: prev.items.filter((i) => !removeSet.has(i.id)),
      }));
      setSelectedWordIds(new Set());
    } else if (pendingConfirm.kind === 'clearAllWords' && editingDeck) {
      updateDraft((prev) => ({
        ...prev,
        items: [],
      }));
      setSelectedWordIds(new Set());
    }
    setPendingConfirm(null);
  };

  const renderConfirmModal = () => {
    if (!pendingConfirm) return null;
    if (pendingConfirm.kind === 'deck') {
      return (
        <ConfirmModal
          title={t(lang, 'confirm.deleteDeckTitle')}
          message={t(lang, 'confirm.deleteDeckMessage', {
            title: pendingConfirm.deck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck'),
          })}
          confirmLabel={t(lang, 'confirm.delete')}
          cancelLabel={t(lang, 'confirm.cancel')}
          onConfirm={handleExecuteConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
      );
    }
    if (pendingConfirm.kind === 'folder') {
      return (
        <ConfirmModal
          title={t(lang, 'confirm.deleteFolderTitle', { name: pendingConfirm.name })}
          message={t(lang, 'confirm.deleteFolderMessage')}
          confirmLabel={t(lang, 'confirm.delete')}
          cancelLabel={t(lang, 'confirm.cancel')}
          onConfirm={handleExecuteConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
      );
    }
    if (pendingConfirm.kind === 'selectedWords') {
      return (
        <ConfirmModal
          title={t(lang, 'confirm.deleteSelectedWordsTitle', {
            count: pendingConfirm.ids.length,
          })}
          message={t(lang, 'confirm.deleteSelectedWordsMessage')}
          confirmLabel={t(lang, 'confirm.delete')}
          cancelLabel={t(lang, 'confirm.cancel')}
          onConfirm={handleExecuteConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
      );
    }
    if (pendingConfirm.kind === 'clearAllWords') {
      return (
        <ConfirmModal
          title={t(lang, 'confirm.clearAllWordsTitle', { count: pendingConfirm.count })}
          message={t(lang, 'confirm.clearAllWordsMessage')}
          confirmLabel={t(lang, 'confirm.delete')}
          cancelLabel={t(lang, 'confirm.cancel')}
          onConfirm={handleExecuteConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
      );
    }
    return (
      <ConfirmModal
        title={t(lang, 'confirm.deleteWordTitle', { hanzi: pendingConfirm.item.hanzi })}
        message={t(lang, 'confirm.deleteWordMessage')}
        confirmLabel={t(lang, 'confirm.delete')}
        cancelLabel={t(lang, 'confirm.cancel')}
        onConfirm={handleExecuteConfirm}
        onCancel={() => setPendingConfirm(null)}
      />
    );
  };

  // --- EDITOR VIEW (Full-Width, Explicit Save/Create + Multi-Folder Chips) ---
  if (editingDeck) {
    const allSelected =
      editingDeck.items.length > 0 && selectedWordIds.size === editingDeck.items.length;
    const activeDeckFolders = getDeckFolders(editingDeck);

    return (
      <div className="w-full space-y-5">
        {renderConfirmModal()}

        {/* Unsaved Changes Guard Modal */}
        {showUnsavedModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t(lang, 'confirm.unsavedTitle')}
            onClick={() => setShowUnsavedModal(false)}
          >
            <div
              className="w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <Card25D className="p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-extrabold text-[#1E293B]">
                      {t(lang, 'confirm.unsavedTitle')}
                    </h2>
                    <p className="text-sm font-semibold text-slate-500 leading-relaxed">
                      {t(lang, 'confirm.unsavedMessage')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-slate-100">
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                    <Button25D
                      color="white"
                      size="sm"
                      fullWidth
                      className="sm:w-auto"
                      onClick={() => setShowUnsavedModal(false)}
                    >
                      {t(lang, 'confirm.stay')}
                    </Button25D>
                    <Button25D
                      color="white"
                      size="sm"
                      fullWidth
                      className="sm:w-auto !text-rose-600 !border-rose-200 hover:!bg-rose-50"
                      onClick={handleDiscardAndBack}
                    >
                      {t(lang, 'confirm.discard')}
                    </Button25D>
                  </div>
                  <Button25D
                    color="coral"
                    size="sm"
                    fullWidth
                    className="sm:w-auto"
                    onClick={handleSaveAndBack}
                  >
                    <Save className="h-4 w-4" />
                    <span>{t(lang, 'confirm.saveAndBack')}</span>
                  </Button25D>
                </div>
              </Card25D>
            </div>
          </div>
        )}

        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
            <div className="flex items-center gap-2">
              <Button25D color="white" size="sm" onClick={handleBackClick}>
                <ArrowLeft className="h-4 w-4" />
                <span>{t(lang, 'teacher.backToList')}</span>
              </Button25D>

              {hasUnsavedChanges && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-extrabold text-amber-700">
                  <span>• {t(lang, 'teacher.unsavedBadge')}</span>
                </span>
              )}

              {savedToast && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-extrabold text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  <span>{t(lang, 'teacher.savedToast')}</span>
                </span>
              )}
            </div>

            {!isCreatingNew && (
              <Button25D
                color="white"
                size="sm"
                className="sm:hidden"
                onClick={() => handleCopyShare(editingDeck)}
              >
                {copiedId === editingDeck.id ? (
                  <Check className="h-4 w-4 text-[#059669]" />
                ) : (
                  <Copy className="h-4 w-4 text-slate-500" />
                )}
                <span className="text-xs">
                  {copiedId === editingDeck.id ? t(lang, 'teacher.copied') : editingDeck.shareCode}
                </span>
              </Button25D>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            {!isCreatingNew && (
              <Button25D
                color="white"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() => handleCopyShare(editingDeck)}
              >
                {copiedId === editingDeck.id ? (
                  <Check className="h-4 w-4 text-[#059669]" />
                ) : (
                  <Copy className="h-4 w-4 text-slate-500" />
                )}
                <span>
                  {copiedId === editingDeck.id
                    ? t(lang, 'teacher.copied')
                    : t(lang, 'teacher.shareCode', { code: editingDeck.shareCode })}
                </span>
              </Button25D>
            )}

            <Button25D
              color="mint"
              size="sm"
              fullWidth
              className="sm:w-auto"
              disabled={editingDeck.items.length === 0}
              onClick={() => {
                const saved = hasUnsavedChanges || isCreatingNew ? commitCurrentDeck() : editingDeck;
                if (!saved) return;
                onStudyDeck(saved);
              }}
            >
              <Play className="h-4 w-4 fill-current" />
              <span className="truncate">{t(lang, 'teacher.studyNow')}</span>
            </Button25D>

            <Button25D
              color="coral"
              size="sm"
              fullWidth
              className="sm:w-auto"
              onClick={() => {
                commitCurrentDeck();
              }}
            >
              <Save className="h-4 w-4" />
              <span className="truncate">
                {isCreatingNew
                  ? t(lang, 'teacher.createBtn')
                  : t(lang, 'teacher.saveChangesBtn')}
              </span>
            </Button25D>
          </div>
        </div>

        {/* Content Moderation Alert Banner */}
        {moderationError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-bold text-rose-700"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{moderationError}</span>
            </div>
            <button
              type="button"
              onClick={() => setModerationError(null)}
              aria-label="Close"
              className="rounded-lg p-1 text-rose-500 hover:bg-rose-100 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Full-Width 2-Column Workspace */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] 2xl:grid-cols-[minmax(0,1fr)_500px] gap-6 items-start">
          {/* Left: Spacious Metadata + Add Vocabulary */}
          <div className="space-y-5 min-w-0">
            <Card25D className="p-5 sm:p-6 space-y-5">
              {/* Row 1: Title (Required *) + Description (Optional) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    {t(lang, 'teacher.deckTitle').replace('*', '').trim()}{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    autoFocus={isCreatingNew}
                    value={editingDeck.title}
                    placeholder={t(lang, 'teacher.deckTitlePlaceholder')}
                    onChange={(e) => {
                      setTitleError(false);
                      updateDraft((prev) => ({ ...prev, title: e.target.value }));
                    }}
                    className={[
                      'w-full rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold text-[#1E293B] focus:outline-none',
                      titleError
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                        : 'border-slate-200 focus:border-[#FF7A59]',
                    ].join(' ')}
                  />
                  {titleError && (
                    <p className="mt-1 text-xs font-bold text-rose-600">
                      {t(lang, 'teacher.titleRequiredError')}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
                    {t(lang, 'teacher.deckDescOptional')}
                  </label>
                  <input
                    type="text"
                    value={editingDeck.description}
                    placeholder={t(lang, 'teacher.deckDescPlaceholder')}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 2: Full-Width Single-Select Folder Pills + Quick Create Folder */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-slate-600">
                  {t(lang, 'teacher.folderOptional')}
                </label>
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-slate-200/80 bg-slate-50/50 p-3">
                  {allFolderNames.map((fname) => {
                    const isPicked = activeDeckFolders.includes(fname);
                    return (
                      <button
                        key={fname}
                        type="button"
                        onClick={() => handleToggleEditorFolder(fname)}
                        className={[
                          'inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition-all cursor-pointer',
                          isPicked
                            ? 'bg-[#8B5CF6] border-[#6D28D9] text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-violet-300',
                        ].join(' ')}
                      >
                        {isPicked ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Folder className="h-3.5 w-3.5 text-violet-400" />
                        )}
                        <span>{fname}</span>
                      </button>
                    );
                  })}

                  {showEditorNewFolder ? (
                    <form
                      onSubmit={handleEditorQuickCreateFolder}
                      className="inline-flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editorNewFolderName}
                        onChange={(e) => setEditorNewFolderName(e.target.value)}
                        placeholder={t(lang, 'teacher.folderPlaceholder')}
                        className="rounded-full border-2 border-violet-300 bg-white px-3 py-1 text-xs font-bold text-[#1E293B] focus:outline-none w-48"
                      />
                      <button
                        type="submit"
                        disabled={!editorNewFolderName.trim()}
                        aria-label={t(lang, 'teacher.quickCreateFolder')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-40 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowEditorNewFolder(false);
                          setEditorNewFolderName('');
                        }}
                        aria-label={t(lang, 'confirm.cancel')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setShowEditorNewFolder(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border-2 border-dashed border-violet-300 bg-violet-50/70 hover:bg-violet-100/80 px-3 py-1 text-xs font-extrabold text-violet-700 transition-colors cursor-pointer"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>{t(lang, 'teacher.quickCreateFolder')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Row 3: Lesson Notes (Optional) + Public Switch (Optional) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-600 mb-1.5">
                    <FileText className="h-3.5 w-3.5 text-[#FF7A59]" />
                    <span>{t(lang, 'teacher.lessonNotesOptional')}</span>
                  </label>
                  <textarea
                    rows={2}
                    value={editingDeck.lessonNotes}
                    placeholder={t(lang, 'teacher.lessonNotesPlaceholder')}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, lessonNotes: e.target.value }))
                    }
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-medium text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-slate-200/80 bg-slate-50/70 px-4 py-3.5 h-full">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {editingDeck.isPublic ? (
                        <Globe className="h-5 w-5 text-[#10B981] shrink-0" />
                      ) : (
                        <Lock className="h-5 w-5 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-[#1E293B]">
                          {t(lang, 'teacher.publicOptional')}
                        </div>
                        <p className="text-xs font-semibold text-slate-500">
                          {t(lang, 'teacher.publicHint')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(editingDeck.isPublic)}
                      onClick={() => {
                        soundEngine.playPop();
                        updateDraft((prev) => ({
                          ...prev,
                          isPublic: !prev.isPublic,
                        }));
                      }}
                      className={[
                        'inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer',
                        editingDeck.isPublic ? 'bg-[#10B981]' : 'bg-slate-300',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'h-5 w-5 rounded-full bg-white shadow-xs transition-transform',
                          editingDeck.isPublic ? 'translate-x-5' : 'translate-x-0',
                        ].join(' ')}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </Card25D>

            {/* 3 Fast Ways to Add Words */}
            <Card25D className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button25D
                    size="sm"
                    color={addTab === 'manual' ? 'coral' : 'white'}
                    onClick={() => {
                      soundEngine.playPop();
                      setAddTab('manual');
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t(lang, 'teacher.tabManual')}</span>
                  </Button25D>
                  <Button25D
                    size="sm"
                    color={addTab === 'pick' ? 'sky' : 'white'}
                    onClick={handleOpenPickTab}
                  >
                    <Search className="h-4 w-4" />
                    <span>{t(lang, 'teacher.tabPickHsk')}</span>
                  </Button25D>
                  <Button25D
                    size="sm"
                    color={addTab === 'bulk' ? 'lavender' : 'white'}
                    onClick={() => {
                      soundEngine.playPop();
                      setAddTab('bulk');
                    }}
                  >
                    <Upload className="h-4 w-4" />
                    <span>{t(lang, 'teacher.tabBulkCsv')}</span>
                  </Button25D>
                </div>

                {wordAddedToast && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-extrabold text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    <span>{t(lang, 'teacher.wordAdded')}</span>
                  </span>
                )}
              </div>

              {addTab === 'manual' && (
                <form onSubmit={handleAddManualItem} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={hanzi}
                      onChange={(e) => setHanzi(e.target.value)}
                      placeholder={t(lang, 'teacher.hanziLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold font-hanzi focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={pinyin}
                      onChange={(e) => setPinyin(e.target.value)}
                      placeholder={t(lang, 'teacher.pinyinLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={meaningVi}
                      onChange={(e) => setMeaningVi(e.target.value)}
                      placeholder={t(lang, 'teacher.meaningViLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold focus:border-[#FF7A59] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={exampleZh}
                      onChange={(e) => setExampleZh(e.target.value)}
                      placeholder={t(lang, 'teacher.exampleZhOptional')}
                      className="rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-hanzi focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={exampleVi}
                      onChange={(e) => setExampleVi(e.target.value)}
                      placeholder={t(lang, 'teacher.exampleViOptional')}
                      className="rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#FF7A59] focus:outline-none"
                    />
                  </div>
                  <Button25D type="submit" color="coral" size="sm">
                    <Plus className="h-4 w-4" />
                    <span>{t(lang, 'teacher.addWord')}</span>
                  </Button25D>
                </form>
              )}

              {addTab === 'pick' && (
                <div className="space-y-3">
                  {/* HSK Level Filter Pills (pick by HSK 1, HSK 2, ..., HSK 7-9 or All) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setPickHskLevel('all');
                        setPickLimit(60);
                      }}
                      className={[
                        'rounded-full border-2 px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer',
                        pickHskLevel === 'all'
                          ? 'bg-[#1E293B] border-[#0F172A] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300',
                      ].join(' ')}
                    >
                      {t(lang, 'dictionary.all')}
                    </button>
                    {ALL_HSK_LEVELS.map((lvl) => {
                      const active = pickHskLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setPickHskLevel(lvl);
                            setPickLimit(60);
                          }}
                          className={[
                            'rounded-full border-2 px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer',
                            active
                              ? 'bg-[#38BDF8] border-[#0284C7] text-white'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300',
                          ].join(' ')}
                        >
                          {formatHskLabel(lvl)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={pickQuery}
                      onChange={(e) => {
                        setPickQuery(e.target.value);
                        setPickLimit(60);
                      }}
                      placeholder={t(lang, 'teacher.pickSearchPlaceholder')}
                      className="min-w-0 flex-1 rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold focus:border-[#38BDF8] focus:outline-none"
                    />
                    {!loadingHsk && (
                      <span className="shrink-0 text-xs font-extrabold text-slate-400">
                        {t(lang, 'dictionary.resultsCount', { count: allFilteredHskPick.length })}
                      </span>
                    )}
                  </div>

                  {loadingHsk ? (
                    <p className="text-xs font-bold text-slate-400 py-8 text-center">
                      Loading HSK...
                    </p>
                  ) : filteredHskPick.length === 0 ? (
                    <div className="rounded-xl border-2 border-dashed border-slate-200 py-8 text-center text-xs font-bold text-slate-400">
                      {t(lang, 'teacher.allPickedHint')}
                    </div>
                  ) : (
                    <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 rounded-xl border-2 border-slate-200/80">
                      {filteredHskPick.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handlePickHskEntry(entry)}
                          className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-sky-50/70 transition-colors cursor-pointer group"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-hanzi font-bold text-base text-[#1E293B]">
                                {entry.hanzi}
                              </span>
                              <span className="text-xs font-semibold text-slate-500">
                                {entry.pinyin}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-500">
                                HSK {entry.hsk === 7 ? '7–9' : entry.hsk}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 truncate">
                              {getDisplayMeaning(entry, lang)}
                            </p>
                          </div>
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-[#0284C7] group-hover:bg-[#38BDF8] group-hover:text-white transition-colors">
                            <Plus className="h-4 w-4" />
                          </span>
                        </button>
                      ))}
                      {allFilteredHskPick.length > filteredHskPick.length && (
                        <div className="p-2.5 flex justify-center bg-slate-50/70">
                          <Button25D
                            color="white"
                            size="sm"
                            onClick={() => setPickLimit((prev) => prev + 60)}
                          >
                            {t(lang, 'dictionary.loadMore')} (+
                            {allFilteredHskPick.length - filteredHskPick.length})
                          </Button25D>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {addTab === 'bulk' && (
                <div className="space-y-3">
                  <textarea
                    rows={6}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={t(lang, 'teacher.bulkPlaceholder')}
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-mono focus:border-[#8B5CF6] focus:outline-none"
                  />
                  <Button25D
                    color="lavender"
                    size="sm"
                    disabled={!bulkText.trim()}
                    onClick={handleBulkImport}
                  >
                    <Upload className="h-4 w-4" />
                    <span>{t(lang, 'teacher.bulkImport')}</span>
                  </Button25D>
                </div>
              )}
            </Card25D>
          </div>

          {/* Right: Current Deck Words with Multi-Select & Clear All */}
          <Card25D className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-extrabold text-[#1E293B]">
                {t(lang, 'teacher.wordCount', { count: editingDeck.items.length })}
              </h3>
              <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-xs font-extrabold text-[#EA580C]">
                {editingDeck.shareCode}
              </span>
            </div>

            {editingDeck.items.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/90 px-2.5 py-2">
                <button
                  type="button"
                  onClick={toggleSelectAllWords}
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-600 hover:text-[#1E293B] cursor-pointer"
                >
                  {allSelected ? (
                    <CheckSquare className="h-4 w-4 text-[#FF7A59]" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400" />
                  )}
                  <span>
                    {allSelected ? t(lang, 'teacher.deselectAll') : t(lang, 'teacher.selectAll')}
                  </span>
                </button>

                <div className="flex items-center gap-1.5">
                  {selectedWordIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setPendingConfirm({
                          kind: 'selectedWords',
                          ids: Array.from(selectedWordIds),
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500 hover:bg-rose-600 px-2.5 py-1 text-xs font-extrabold text-white transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>
                        {t(lang, 'teacher.deleteSelected', { count: selectedWordIds.size })}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setPendingConfirm({
                        kind: 'clearAllWords',
                        count: editingDeck.items.length,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t(lang, 'teacher.clearAllWords')}</span>
                  </button>
                </div>
              </div>
            )}

            {editingDeck.items.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center text-xs font-bold text-slate-400">
                + {t(lang, 'teacher.addWord')}
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
                {editingDeck.items.map((item) => {
                  const isChecked = selectedWordIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className={[
                        'flex items-start justify-between gap-2.5 py-2.5 px-1.5 rounded-lg transition-colors',
                        isChecked ? 'bg-orange-50/70' : '',
                      ].join(' ')}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelectWord(item.id)}
                        aria-label={`Select ${item.hanzi}`}
                        className="mt-1 shrink-0 text-slate-400 hover:text-[#FF7A59] cursor-pointer"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-[#FF7A59]" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-hanzi font-bold text-lg text-[#1E293B]">
                            {item.hanzi}
                          </span>
                          <TonePinyin
                            pinyin={item.pinyin}
                            tones={item.tones}
                            colored
                            className="text-xs font-bold"
                          />
                        </div>
                        <p className="text-xs font-semibold text-slate-600">
                          {item.meaningVi || item.meaningEn}
                        </p>
                        {item.exampleZh && (
                          <p className="text-[11px] text-slate-400 mt-0.5 font-hanzi">
                            {item.exampleZh} {item.exampleVi ? `— ${item.exampleVi}` : ''}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingConfirm({ kind: 'word', item })}
                        aria-label="Remove word"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card25D>
        </div>
      </div>
    );
  }

  // --- DECK LIBRARY VIEW (Full-Width with flexible Drag & Drop + Multi-Folder) ---
  const isCustomFolderSelected =
    activeFolder !== '__all__' && activeFolder !== '__none__';

  return (
    <div className="w-full space-y-5">
      {renderConfirmModal()}

      {/* Duplicate Deck Modal — creates a brand-new independent copy in chosen folder */}
      {duplicateTargetDeck && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'teacher.duplicateTitle')}
          onClick={() => setDuplicateTargetDeck(null)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <Card25D className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-extrabold text-[#1E293B] flex items-center gap-2">
                    <CopyPlus className="h-5 w-5 text-[#8B5CF6]" />
                    <span>{t(lang, 'teacher.duplicateTitle')}</span>
                  </h2>
                  <p className="text-xs font-semibold text-slate-500">
                    {t(lang, 'teacher.duplicateDesc', {
                      title: duplicateTargetDeck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck'),
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDuplicateTargetDeck(null)}
                  aria-label="Close"
                  className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmDuplicate} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
                    {t(lang, 'teacher.duplicateDestFolder')}
                  </label>
                  <select
                    value={duplicateDestFolder}
                    onChange={(e) => setDuplicateDestFolder(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#1E293B] focus:border-[#8B5CF6] focus:outline-none"
                  >
                    <option value="">{t(lang, 'teacher.noFolder')}</option>
                    {allFolderNames.map((fname) => (
                      <option key={fname} value={fname}>
                        {fname}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button25D
                    type="button"
                    color="white"
                    size="sm"
                    fullWidth
                    className="sm:w-auto"
                    onClick={() => setDuplicateTargetDeck(null)}
                  >
                    {t(lang, 'confirm.cancel')}
                  </Button25D>
                  <Button25D type="submit" color="lavender" size="sm" fullWidth className="sm:w-auto">
                    <CopyPlus className="h-4 w-4" />
                    <span>{t(lang, 'teacher.duplicateConfirm')}</span>
                  </Button25D>
                </div>
              </form>
            </Card25D>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B]">
            {t(lang, 'teacher.title')}
          </h1>
          <p className="text-sm font-semibold text-slate-500 mt-0.5">
            {t(lang, 'teacher.subtitle')}
          </p>
        </div>
        <Button25D color="coral" size="md" onClick={handleCreateNewDeckDirect}>
          <Plus className="h-4 w-4" />
          <span>{t(lang, 'teacher.createDeck')}</span>
        </Button25D>
      </div>

      {moderationError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-bold text-rose-700"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
            <span>{moderationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setModerationError(null)}
            aria-label="Close"
            className="rounded-lg p-1 text-rose-500 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!isSignedIn && (
        <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/80 px-4 py-3 text-xs sm:text-sm font-bold text-sky-800">
          {t(lang, 'teacher.localOnlyHint')}
        </div>
      )}

      {/* Join by Code Bar */}
      <Card25D className="p-4 sm:p-5">
        <form
          onSubmit={handleJoinByCode}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#1E293B] shrink-0">
            <BookOpen className="h-5 w-5 text-[#FF7A59]" />
            <span>{t(lang, 'teacher.joinByCode')}</span>
          </div>
          <input
            type="text"
            value={joinCode}
            onChange={(e) => {
              setJoinCode(e.target.value);
              setJoinError(null);
            }}
            placeholder={t(lang, 'teacher.joinPlaceholder')}
            className="flex-1 rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-extrabold uppercase tracking-wider text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
          />
          <Button25D type="submit" color="sky" size="sm" disabled={joining || !joinCode.trim()}>
            <Play className="h-4 w-4 fill-current" />
            <span>{t(lang, 'teacher.joinBtn')}</span>
          </Button25D>
        </form>
        {joinError && <p className="mt-2 text-xs font-bold text-rose-600">{joinError}</p>}
      </Card25D>

      {/* Folder Bar (Drop targets for dragging decks into folders!) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setActiveFolder('__all__');
              }}
              className={[
                'inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold transition-all cursor-pointer',
                activeFolder === '__all__'
                  ? 'bg-[#1E293B] border-[#0F172A] text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
              ].join(' ')}
            >
              <span>{t(lang, 'teacher.allFolders')}</span>
              <span className="opacity-75">({decks.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setActiveFolder('__none__');
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (draggingDeckId) setDragOverFolder('__none__');
              }}
              onDragLeave={() => setDragOverFolder((curr) => (curr === '__none__' ? null : curr))}
              onDrop={(e) => handleDropOnFolder(e, '__none__')}
              className={[
                'inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold transition-all cursor-pointer',
                dragOverFolder === '__none__'
                  ? 'bg-amber-50 border-amber-400 text-amber-800 ring-2 ring-amber-300 scale-105'
                  : draggingDeckId
                    ? 'border-dashed border-slate-400 bg-white text-slate-700'
                    : activeFolder === '__none__'
                      ? 'bg-[#1E293B] border-[#0F172A] text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
              ].join(' ')}
            >
              <span>{t(lang, 'teacher.noFolder')}</span>
              <span className="opacity-75">
                ({decks.filter((d) => getDeckFolders(d).length === 0).length})
              </span>
            </button>

            {allFolderNames.map((fname) => {
              const count = decks.filter((d) => getDeckFolders(d).includes(fname)).length;
              const isSelected = activeFolder === fname;
              const isDropTarget = dragOverFolder === fname;
              return (
                <button
                  key={fname}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setActiveFolder(fname);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (draggingDeckId) setDragOverFolder(fname);
                  }}
                  onDragLeave={() =>
                    setDragOverFolder((curr) => (curr === fname ? null : curr))
                  }
                  onDrop={(e) => handleDropOnFolder(e, fname)}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold transition-all cursor-pointer',
                    isDropTarget
                      ? 'bg-violet-100 border-[#8B5CF6] text-violet-900 ring-2 ring-violet-300 scale-105'
                      : draggingDeckId
                        ? 'border-dashed border-violet-400 bg-violet-50/70 text-violet-800'
                        : isSelected
                          ? 'bg-[#8B5CF6] border-[#6D28D9] text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-violet-300',
                  ].join(' ')}
                >
                  <Folder className="h-3.5 w-3.5" />
                  <span>{fname}</span>
                  <span className="opacity-75">({count})</span>
                </button>
              );
            })}

            {showNewFolderInput ? (
              <form onSubmit={handleCreateFolderSubmit} className="inline-flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={t(lang, 'teacher.folderPlaceholder')}
                  className="rounded-full border-2 border-violet-300 bg-white px-3.5 py-1 text-xs sm:text-sm font-bold text-[#1E293B] focus:outline-none w-52"
                />
                <Button25D type="submit" color="lavender" size="sm" disabled={!newFolderName.trim()}>
                  <Plus className="h-3.5 w-3.5" />
                </Button25D>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewFolderInput(false);
                    setNewFolderName('');
                  }}
                  className="rounded-full p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setShowNewFolderInput(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-dashed border-violet-300 bg-violet-50/70 hover:bg-violet-100/80 px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold text-violet-700 transition-colors cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>{t(lang, 'teacher.newFolder')}</span>
              </button>
            )}
          </div>

          {/* Dedicated Safe Delete Folder Button */}
          {isCustomFolderSelected && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setPendingConfirm({ kind: 'folder', name: activeFolder });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-rose-200 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-extrabold text-rose-600 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t(lang, 'teacher.deleteFolderBtn', { name: activeFolder })}</span>
            </button>
          )}
        </div>

        {/* Drag-and-drop helper + Move toast */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-h-[24px]">
          {decks.length > 0 && (
            <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
              <GripVertical className="h-3.5 w-3.5 text-slate-300" />
              <span>{t(lang, 'teacher.dragHint')}</span>
            </p>
          )}
          {moveToast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-extrabold text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              <span>{moveToast}</span>
            </span>
          )}
        </div>
      </div>

      {/* Draggable Deck Grid (scales up to 4 cols on wide screens) */}
      {visibleDecks.length === 0 ? (
        <Card25D className="p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-[#FF7A59]">
            <Folder className="h-7 w-7" />
          </div>
          <p className="text-sm font-bold text-slate-500 max-w-md mx-auto">
            {t(lang, 'teacher.emptyDecks')}
          </p>
          <Button25D color="coral" size="md" onClick={handleCreateNewDeckDirect}>
            <Plus className="h-4 w-4" />
            <span>{t(lang, 'teacher.createDeck')}</span>
          </Button25D>
        </Card25D>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
          {visibleDecks.map((deck) => {
            const isDragging = draggingDeckId === deck.id;
            const isDropTarget = dragOverDeckId === deck.id && draggingDeckId !== deck.id;
            const deckFolderList = getDeckFolders(deck);
            return (
              <div
                key={deck.id}
                draggable
                onDragStart={(e) => handleDeckDragStart(e, deck.id)}
                onDragEnd={handleDeckDragEnd}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (draggingDeckId && draggingDeckId !== deck.id) {
                    setDragOverDeckId(deck.id);
                  }
                }}
                onDragLeave={() =>
                  setDragOverDeckId((curr) => (curr === deck.id ? null : curr))
                }
                onDrop={(e) => handleDropOnDeck(e, deck.id)}
                className={[
                  'rounded-3xl transition-all',
                  isDragging ? 'opacity-45 scale-[0.98]' : '',
                  isDropTarget ? 'ring-2 ring-[#FF7A59] ring-offset-2 scale-[1.01]' : '',
                ].join(' ')}
              >
                <Card25D className="h-full p-5 flex flex-col justify-between gap-4 cursor-grab active:cursor-grabbing">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <GripVertical
                          className="h-4 w-4 text-slate-300 mt-1 shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {deckFolderList.map((fname) => (
                              <span
                                key={fname}
                                className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10px] font-extrabold text-violet-700"
                              >
                                <Folder className="h-2.5 w-2.5" />
                                <span>{fname}</span>
                              </span>
                            ))}
                            <span
                              className={[
                                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold border',
                                deck.isPublic
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-500',
                              ].join(' ')}
                            >
                              {deck.isPublic ? (
                                <Globe className="h-2.5 w-2.5" />
                              ) : (
                                <Lock className="h-2.5 w-2.5" />
                              )}
                              <span>
                                {deck.isPublic
                                  ? t(lang, 'teacher.publicBadge')
                                  : t(lang, 'teacher.privateBadge')}
                              </span>
                            </span>
                          </div>
                          <h3 className="font-display text-lg font-extrabold text-[#1E293B] leading-tight">
                            {deck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck')}
                          </h3>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600">
                        {t(lang, 'teacher.wordCount', { count: deck.items.length })}
                      </span>
                    </div>
                    {deck.description && (
                      <p className="text-xs font-semibold text-slate-500 line-clamp-2 pl-6">
                        {deck.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-400">
                      <span>{deck.shareCode}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenDuplicateModal(deck)}
                          title={t(lang, 'teacher.duplicateBtn')}
                          aria-label={t(lang, 'teacher.duplicateBtn')}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-violet-50 hover:text-violet-700 cursor-pointer"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                          <span>{t(lang, 'teacher.duplicateBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyShare(deck)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          {copiedId === deck.id ? (
                            <Check className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {copiedId === deck.id
                              ? t(lang, 'teacher.copied')
                              : t(lang, 'teacher.copyShare')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setPendingConfirm({ kind: 'deck', deck });
                          }}
                          aria-label={t(lang, 'teacher.deleteDeck')}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Button25D
                        color="white"
                        size="sm"
                        onClick={() => handleOpenEditDeck(deck)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{t(lang, 'teacher.saveDeck')}</span>
                      </Button25D>
                      <Button25D
                        color="mint"
                        size="sm"
                        disabled={deck.items.length === 0}
                        onClick={() => {
                          soundEngine.playPop();
                          onStudyDeck(deck);
                        }}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>{t(lang, 'teacher.studyNow')}</span>
                      </Button25D>
                    </div>
                  </div>
                </Card25D>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
