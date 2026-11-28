import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Folder,
  Globe,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import type { Lang } from '../../data/types';
import {
  getDeckFolders,
  listPublicCommunityDecks,
  type TeacherDeck,
} from '../../storage/teacherStore';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { t } from '../../i18n';

export interface CommunityDecksScreenProps {
  lang: Lang;
  localPublicDecks?: TeacherDeck[];
  onStudyDeck: (deck: TeacherDeck) => void;
  onCreateDeck: () => void;
}

export function CommunityDecksScreen({
  lang,
  localPublicDecks = [],
  onStudyDeck,
  onCreateDeck,
}: CommunityDecksScreenProps): React.JSX.Element {
  const [cloudDecks, setCloudDecks] = useState<TeacherDeck[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [query, setQuery] = useState<string>('');

  const loadDecks = useCallback(async () => {
    setLoading(true);
    try {
      const remote = await listPublicCommunityDecks();
      setCloudDecks(remote);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDecks();
  }, [loadDecks]);

  // Merge cloud public decks with any local public decks (deduplicated by id)
  const allPublicDecks = useMemo(() => {
    const byId = new Map<string, TeacherDeck>();
    for (const d of cloudDecks) {
      byId.set(d.id, d);
    }
    for (const d of localPublicDecks) {
      if (d.isPublic && !byId.has(d.id)) {
        byId.set(d.id, d);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt)),
    );
  }, [cloudDecks, localPublicDecks]);

  const filteredDecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allPublicDecks;
    return allPublicDecks.filter((deck) => {
      if (deck.title.toLowerCase().includes(q)) return true;
      if (deck.description?.toLowerCase().includes(q)) return true;
      if (getDeckFolders(deck).some((f) => f.toLowerCase().includes(q))) return true;
      if (deck.authorName?.toLowerCase().includes(q)) return true;
      if (deck.shareCode.toLowerCase().includes(q)) return true;
      return deck.items.some(
        (item) =>
          item.hanzi.includes(q) ||
          item.pinyin.toLowerCase().includes(q) ||
          item.meaningVi.toLowerCase().includes(q),
      );
    });
  }, [allPublicDecks, query]);

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#1E293B] flex items-center gap-2.5">
            <Globe className="w-7 h-7 text-rose-500" />
            <span>{t(lang, 'community.title')}</span>
          </h1>
          <p className="text-sm font-bold text-slate-500 mt-0.5">
            {t(lang, 'community.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button25D
            color="white"
            size="sm"
            onClick={() => {
              soundEngine.playPop();
              void loadDecks();
            }}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button25D>
          <Button25D
            color="coral"
            size="sm"
            onClick={() => {
              soundEngine.playPop();
              onCreateDeck();
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'community.createYours')}</span>
          </Button25D>
        </div>
      </div>

      {/* Search Bar */}
      <Card25D className="p-3.5 sm:p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, 'community.searchPlaceholder')}
            className="w-full rounded-xl border-2 border-slate-200 pl-10 pr-4 py-2.5 text-sm font-bold focus:border-[#FF7A59] focus:outline-none"
          />
        </div>
      </Card25D>

      {/* Decks Grid */}
      {loading && allPublicDecks.length === 0 ? (
        <Card25D className="p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-7 h-7 text-[#FF7A59] animate-spin" />
          <p className="text-sm font-bold text-slate-500">{t(lang, 'community.loading')}</p>
        </Card25D>
      ) : filteredDecks.length === 0 ? (
        <Card25D className="p-10 text-center space-y-4">
          <Globe className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm sm:text-base font-bold text-slate-500 max-w-md mx-auto">
            {t(lang, 'community.empty')}
          </p>
          <Button25D color="coral" size="md" onClick={onCreateDeck}>
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'community.createYours')}</span>
          </Button25D>
        </Card25D>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredDecks.map((deck) => (
            <Card25D key={deck.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display font-extrabold text-lg text-[#1E293B] truncate">
                      {deck.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-slate-600">
                        <User className="w-3 h-3" />
                        <span>
                          {t(lang, 'community.byAuthor', {
                            author: deck.authorName || t(lang, 'community.anonymous'),
                          })}
                        </span>
                      </span>
                      {getDeckFolders(deck).map((fname) => (
                        <span
                          key={fname}
                          className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2 py-0.5 text-[11px] font-extrabold text-violet-700"
                        >
                          <Folder className="w-3 h-3" />
                          <span>{fname}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-xs font-extrabold text-[#EA580C] shrink-0">
                    {t(lang, 'teacher.wordCount', { count: deck.items.length })}
                  </span>
                </div>

                {deck.description && (
                  <p className="text-xs font-bold text-slate-500 line-clamp-2">
                    {deck.description}
                  </p>
                )}

                {deck.items.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {deck.items.slice(0, 6).map((item) => (
                      <span
                        key={item.id}
                        className="rounded-lg bg-slate-50 border border-slate-200 px-2 py-0.5 font-hanzi font-bold text-xs text-[#1E293B]"
                      >
                        {item.hanzi}
                      </span>
                    ))}
                    {deck.items.length > 6 && (
                      <span className="rounded-lg bg-slate-50 px-2 py-0.5 text-[11px] font-extrabold text-slate-400">
                        +{deck.items.length - 6}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-bold text-slate-400">
                  {deck.shareCode}
                </span>
                <Button25D
                  color="mint"
                  size="sm"
                  disabled={deck.items.length === 0}
                  onClick={() => {
                    soundEngine.playPop();
                    onStudyDeck(deck);
                  }}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t(lang, 'community.studyDeck')}</span>
                </Button25D>
              </div>
            </Card25D>
          ))}
        </div>
      )}
    </div>
  );
}
