import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Lang, VocabEntry } from '../../data/types';
import { getDisplayMeaning, loadAllHskLevels } from '../../data/vocabLoader';
import { filterDictionary } from '../../engine/dictionarySearch';
import {
  createNewDeck,
  extractTonesFromMarkedPinyin,
  fetchDeckByShareCode,
  parseBulkCsvLines,
  type TeacherDeck,
  type TeacherDeckItem,
} from '../../storage/teacherStore';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { TonePinyin } from '../../components/TonePinyin';
import { t } from '../../i18n';

export interface TeacherStudioScreenProps {
  lang: Lang;
  decks: TeacherDeck[];
  isSignedIn: boolean;
  onSaveDeck: (deck: TeacherDeck) => void;
  onDeleteDeck: (deckId: string) => void;
  onStudyDeck: (deck: TeacherDeck) => void;
}

type AddTab = 'manual' | 'pick' | 'bulk';

export function TeacherStudioScreen({
  lang,
  decks,
  isSignedIn,
  onSaveDeck,
  onDeleteDeck,
  onStudyDeck,
}: TeacherStudioScreenProps): React.JSX.Element {
  const [editingDeck, setEditingDeck] = useState<TeacherDeck | null>(null);
  const [addTab, setAddTab] = useState<AddTab>('manual');
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  // Bulk paste CSV state
  const [bulkText, setBulkText] = useState('');

  const handleCreateDeck = () => {
    soundEngine.playPop();
    const fresh = createNewDeck(lang === 'vi' ? 'Bài học mới' : 'New Lesson Deck');
    setEditingDeck(fresh);
    setAddTab('manual');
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

  const filteredHskPick = useMemo(() => {
    if (!hskPool) return [];
    const q = pickQuery.trim();
    if (!q) return hskPool.slice(0, 24);
    return filterDictionary(hskPool, q, 'all', {}).slice(0, 30);
  }, [hskPool, pickQuery]);

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDeck || !hanzi.trim() || !pinyin.trim() || !meaningVi.trim()) return;
    soundEngine.playPop();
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
    const updated: TeacherDeck = {
      ...editingDeck,
      items: [...editingDeck.items, newItem],
      updatedAt: new Date().toISOString(),
    };
    setEditingDeck(updated);
    onSaveDeck(updated);
    setHanzi('');
    setPinyin('');
    setMeaningVi('');
    setExampleZh('');
    setExampleVi('');
  };

  const handlePickHskEntry = (entry: VocabEntry) => {
    if (!editingDeck) return;
    if (editingDeck.items.some((it) => it.hanzi === entry.hanzi)) return;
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
    const updated: TeacherDeck = {
      ...editingDeck,
      items: [...editingDeck.items, newItem],
      updatedAt: new Date().toISOString(),
    };
    setEditingDeck(updated);
    onSaveDeck(updated);
  };

  const handleBulkImport = () => {
    if (!editingDeck || !bulkText.trim()) return;
    const parsed = parseBulkCsvLines(bulkText);
    if (parsed.length === 0) return;
    soundEngine.playCorrect(1);
    const updated: TeacherDeck = {
      ...editingDeck,
      items: [...editingDeck.items, ...parsed],
      updatedAt: new Date().toISOString(),
    };
    setEditingDeck(updated);
    onSaveDeck(updated);
    setBulkText('');
  };

  const handleRemoveItem = (itemId: string) => {
    if (!editingDeck) return;
    soundEngine.playPop();
    const updated: TeacherDeck = {
      ...editingDeck,
      items: editingDeck.items.filter((i) => i.id !== itemId),
      updatedAt: new Date().toISOString(),
    };
    setEditingDeck(updated);
    onSaveDeck(updated);
  };

  // --- EDITOR VIEW ---
  if (editingDeck) {
    return (
      <div className="w-full max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button25D
            color="white"
            size="sm"
            onClick={() => {
              soundEngine.playPop();
              onSaveDeck(editingDeck);
              setEditingDeck(null);
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t(lang, 'teacher.backToList')}</span>
          </Button25D>

          <div className="flex flex-wrap items-center gap-2">
            <Button25D
              color="white"
              size="sm"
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

            <Button25D
              color="mint"
              size="sm"
              disabled={editingDeck.items.length === 0}
              onClick={() => {
                soundEngine.playPop();
                onSaveDeck(editingDeck);
                onStudyDeck(editingDeck);
              }}
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{t(lang, 'teacher.studyNow')}</span>
            </Button25D>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-5 items-start">
          {/* Left: Metadata + Add Vocabulary */}
          <div className="space-y-5">
            <Card25D className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-600 mb-1">
                    {t(lang, 'teacher.deckTitle')}
                  </label>
                  <input
                    type="text"
                    value={editingDeck.title}
                    onChange={(e) => {
                      const next = { ...editingDeck, title: e.target.value };
                      setEditingDeck(next);
                    }}
                    onBlur={() => onSaveDeck(editingDeck)}
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-bold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-slate-600 mb-1">
                    {t(lang, 'teacher.deckDesc')}
                  </label>
                  <input
                    type="text"
                    value={editingDeck.description}
                    onChange={(e) =>
                      setEditingDeck({ ...editingDeck, description: e.target.value })
                    }
                    onBlur={() => onSaveDeck(editingDeck)}
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-semibold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-600 mb-1">
                  <FileText className="h-3.5 w-3.5 text-[#FF7A59]" />
                  <span>{t(lang, 'teacher.lessonNotes')}</span>
                </label>
                <textarea
                  rows={3}
                  value={editingDeck.lessonNotes}
                  placeholder={t(lang, 'teacher.lessonNotesPlaceholder')}
                  onChange={(e) =>
                    setEditingDeck({ ...editingDeck, lessonNotes: e.target.value })
                  }
                  onBlur={() => onSaveDeck(editingDeck)}
                  className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-medium text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                />
              </div>
            </Card25D>

            {/* 3 Fast Ways to Add Words */}
            <Card25D className="p-5 space-y-4">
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

              {addTab === 'manual' && (
                <form onSubmit={handleAddManualItem} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={hanzi}
                      onChange={(e) => setHanzi(e.target.value)}
                      placeholder={t(lang, 'teacher.hanziLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-bold font-hanzi focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={pinyin}
                      onChange={(e) => setPinyin(e.target.value)}
                      placeholder={t(lang, 'teacher.pinyinLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-bold focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={meaningVi}
                      onChange={(e) => setMeaningVi(e.target.value)}
                      placeholder={t(lang, 'teacher.meaningViLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-bold focus:border-[#FF7A59] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={exampleZh}
                      onChange={(e) => setExampleZh(e.target.value)}
                      placeholder={t(lang, 'teacher.exampleZhLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-hanzi focus:border-[#FF7A59] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={exampleVi}
                      onChange={(e) => setExampleVi(e.target.value)}
                      placeholder={t(lang, 'teacher.exampleViLabel')}
                      className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#FF7A59] focus:outline-none"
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
                  <input
                    type="text"
                    value={pickQuery}
                    onChange={(e) => setPickQuery(e.target.value)}
                    placeholder={t(lang, 'teacher.pickSearchPlaceholder')}
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-bold focus:border-[#38BDF8] focus:outline-none"
                  />
                  {loadingHsk ? (
                    <p className="text-xs font-bold text-slate-400 py-4 text-center">
                      Loading HSK 3.0...
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {filteredHskPick.map((entry) => {
                        const alreadyAdded = editingDeck.items.some(
                          (it) => it.hanzi === entry.hanzi,
                        );
                        return (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-hanzi font-bold text-base text-[#1E293B]">
                                  {entry.hanzi}
                                </span>
                                <span className="text-xs font-semibold text-slate-500">
                                  {entry.pinyin}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 truncate">
                                {getDisplayMeaning(entry, lang)}
                              </p>
                            </div>
                            <Button25D
                              size="sm"
                              color={alreadyAdded ? 'white' : 'sky'}
                              disabled={alreadyAdded}
                              onClick={() => handlePickHskEntry(entry)}
                            >
                              {alreadyAdded ? (
                                <Check className="h-3.5 w-3.5 text-[#059669]" />
                              ) : (
                                <Plus className="h-3.5 w-3.5" />
                              )}
                            </Button25D>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {addTab === 'bulk' && (
                <div className="space-y-3">
                  <textarea
                    rows={5}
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

          {/* Right: Current Deck Words */}
          <Card25D className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-[#1E293B]">
                {t(lang, 'teacher.wordCount', { count: editingDeck.items.length })}
              </h3>
              <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-xs font-extrabold text-[#EA580C]">
                {editingDeck.shareCode}
              </span>
            </div>

            {editingDeck.items.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-xs font-bold text-slate-400">
                + {t(lang, 'teacher.addWord')}
              </div>
            ) : (
              <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100">
                {editingDeck.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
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
                      onClick={() => handleRemoveItem(item.id)}
                      aria-label="Remove word"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card25D>
        </div>
      </div>
    );
  }

  // --- DECK LIBRARY VIEW ---
  return (
    <div className="w-full max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B]">
            {t(lang, 'teacher.title')}
          </h1>
          <p className="text-sm font-semibold text-slate-500 mt-0.5">
            {t(lang, 'teacher.subtitle')}
          </p>
        </div>
        <Button25D color="coral" size="md" onClick={handleCreateDeck}>
          <Plus className="h-4 w-4" />
          <span>{t(lang, 'teacher.createDeck')}</span>
        </Button25D>
      </div>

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
            <GraduationCap className="h-5 w-5 text-[#FF7A59]" />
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
            <BookOpen className="h-4 w-4" />
            <span>{t(lang, 'teacher.joinBtn')}</span>
          </Button25D>
        </form>
        {joinError && <p className="mt-2 text-xs font-bold text-rose-600">{joinError}</p>}
      </Card25D>

      {/* Deck Grid */}
      {decks.length === 0 ? (
        <Card25D className="p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-[#FF7A59]">
            <GraduationCap className="h-7 w-7" />
          </div>
          <p className="text-sm font-bold text-slate-500 max-w-md mx-auto">
            {t(lang, 'teacher.emptyDecks')}
          </p>
          <Button25D color="coral" size="md" onClick={handleCreateDeck}>
            <Plus className="h-4 w-4" />
            <span>{t(lang, 'teacher.createDeck')}</span>
          </Button25D>
        </Card25D>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {decks.map((deck) => (
            <Card25D key={deck.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-lg font-extrabold text-[#1E293B] leading-tight">
                    {deck.title || 'Untitled Deck'}
                  </h3>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600">
                    {t(lang, 'teacher.wordCount', { count: deck.items.length })}
                  </span>
                </div>
                {deck.description && (
                  <p className="text-xs font-semibold text-slate-500 line-clamp-2">
                    {deck.description}
                  </p>
                )}
                {deck.lessonNotes && (
                  <p className="rounded-xl bg-amber-50/80 border border-amber-200/70 px-3 py-2 text-xs font-medium text-amber-900 line-clamp-2">
                    {deck.lessonNotes}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-400">
                  <span>{deck.shareCode}</span>
                  <div className="flex items-center gap-1">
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
                        onDeleteDeck(deck.id);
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
                    onClick={() => {
                      soundEngine.playPop();
                      setEditingDeck(deck);
                    }}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t(lang, 'teacher.saveDeck').replace('Lưu', 'Sửa').replace('Save', 'Edit')}</span>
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
          ))}
        </div>
      )}
    </div>
  );
}
