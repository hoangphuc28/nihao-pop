import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Database,
  FlaskConical,
  Globe,
  Lock,
  LogOut,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import type { Lang } from '../../data/types';
import type { ProgressState } from '../../storage/progressStore';
import {
  deleteCloudDeck,
  listPublicCommunityDecks,
  type TeacherDeck,
} from '../../storage/teacherStore';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { ConfirmModal } from '../../components/ConfirmModal';
import { checkFieldsSafety } from '../../utils/contentFilter';
import { DialogueScreen } from '../dialogue/DialogueScreen';

const ADMIN_SESSION_KEY = 'nihaopop_admin_session_v1';
const ADMIN_USER = 'adminroot';
const ADMIN_PASS = 'Abc@123';

interface AdminUserRow {
  id: string;
  display_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  role?: string | null;
  provider?: string | null;
  total_xp?: number | null;
  daily_streak?: number | null;
  deck_count?: number | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  updated_at?: string | null;
}

export interface AdminScreenProps {
  lang: Lang;
  progress: ProgressState;
  localDecks: TeacherDeck[];
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onExitAdmin: () => void;
}

type AdminTab = 'overview' | 'users' | 'decks' | 'preview-dialogue';

export function AdminScreen({
  lang,
  progress,
  localDecks,
  onRecordPractice,
  onExitAdmin,
}: AdminScreenProps): React.JSX.Element {
  const [authed, setAuthed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [publicDecks, setPublicDecks] = useState<TeacherDeck[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TeacherDeck | null>(null);
  const [deckSearch, setDeckSearch] = useState('');
  const [onlyFlaggedDecks, setOnlyFlaggedDecks] = useState(false);
  const [expandedDeckId, setExpandedDeckId] = useState<string | null>(null);

  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  useEffect(() => {
    if (!authed) return;
    setLoadingDecks(true);
    void listPublicCommunityDecks()
      .then((rows) => setPublicDecks(rows))
      .finally(() => setLoadingDecks(false));

    if (supabase) {
      setLoadingUsers(true);
      void (async () => {
        try {
          // 1. Try Security-Definer Admin RPC first (returns all auth.users + profiles)
          const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_list_users', {
            p_username: ADMIN_USER,
            p_password: ADMIN_PASS,
          });
          if (!rpcErr && Array.isArray(rpcData)) {
            setUsersList(rpcData as AdminUserRow[]);
            return;
          }
          // 2. Fallback to profiles table (columns that actually exist in schema)
          const { data } = await supabase
            .from('profiles')
            .select('id, display_name, avatar_url, role, total_xp, daily_streak, updated_at')
            .order('updated_at', { ascending: false })
            .limit(200);
          setUsersList((data as AdminUserRow[] | null) ?? []);
        } finally {
          setLoadingUsers(false);
        }
      })();
    }
  }, [authed]);

  const deckModerationMap = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const deck of publicDecks) {
      const check = checkFieldsSafety([
        deck.title,
        deck.description,
        deck.lessonNotes,
        ...deck.items.flatMap((it) => [
          it.hanzi,
          it.pinyin,
          it.meaningVi,
          it.meaningEn,
          it.exampleZh,
          it.exampleVi,
        ]),
      ]);
      map.set(deck.id, check.allowed ? null : check.flaggedTerm ?? 'sensitive');
    }
    return map;
  }, [publicDecks]);

  const flaggedDeckCount = useMemo(
    () => Array.from(deckModerationMap.values()).filter(Boolean).length,
    [deckModerationMap],
  );

  const filteredPublicDecks = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    return publicDecks.filter((deck) => {
      if (onlyFlaggedDecks && !deckModerationMap.get(deck.id)) return false;
      if (!q) return true;
      return (
        deck.title.toLowerCase().includes(q) ||
        (deck.authorName ?? '').toLowerCase().includes(q) ||
        deck.shareCode.toLowerCase().includes(q) ||
        deck.items.some(
          (it) =>
            it.hanzi.includes(q) ||
            it.meaningVi.toLowerCase().includes(q) ||
            it.pinyin.toLowerCase().includes(q),
        )
      );
    });
  }, [publicDecks, deckSearch, onlyFlaggedDecks, deckModerationMap]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        (u.display_name ?? '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        (u.role ?? '').toLowerCase().includes(q),
    );
  }, [usersList, userSearch]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim() === ADMIN_USER && password === ADMIN_PASS) {
      soundEngine.playCorrect(1);
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
      } catch {
        // Safe no-op
      }
      setAuthed(true);
      setLoginError(null);
      setPassword('');
    } else {
      soundEngine.playWrong();
      setLoginError('Sai tài khoản hoặc mật khẩu quản trị.');
    }
  };

  const handleLogout = () => {
    soundEngine.playPop();
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Safe no-op
    }
    setAuthed(false);
    setUsername('');
    setPassword('');
  };

  const handleConfirmDeletePublicDeck = async () => {
    if (!deleteTarget) return;
    soundEngine.playPop();
    let deletedViaRpc = false;
    if (supabase) {
      const { error } = await supabase.rpc('admin_delete_deck', {
        p_username: ADMIN_USER,
        p_password: ADMIN_PASS,
        p_deck_id: deleteTarget.id,
      });
      if (!error) deletedViaRpc = true;
    }
    if (!deletedViaRpc) {
      await deleteCloudDeck(deleteTarget.id);
    }
    setPublicDecks((prev) => prev.filter((d) => d.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  // --- ADMIN LOGIN GATE ---
  if (!authed) {
    return (
      <div className="study-canvas min-h-screen w-full flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-md"
        >
          <Card25D className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E293B] text-white shadow-sm">
                  <ShieldCheck className="h-6 w-6 text-[#FF7A59]" />
                </div>
                <div>
                  <h1 className="font-display text-xl font-extrabold text-[#1E293B]">
                    NihaoPop Admin
                  </h1>
                  <p className="text-xs font-bold text-slate-500">
                    Quản trị & xem trước tính năng thử nghiệm
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onExitAdmin}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-extrabold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Trang chủ</span>
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1">
                  Tài khoản quản trị
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="Nhập tài khoản..."
                  className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="••••••••"
                  className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                />
              </div>

              {loginError && (
                <p className="text-xs font-bold text-rose-600">{loginError}</p>
              )}

              <Button25D type="submit" color="coral" size="md" fullWidth>
                <Lock className="h-4 w-4" />
                <span>Đăng nhập Quản trị</span>
              </Button25D>
            </form>
          </Card25D>
        </motion.div>
      </div>
    );
  }

  const masteredCount = Object.values(progress.cards).filter((c) => c.status === 'mastered').length;

  // --- ADMIN DASHBOARD ---
  return (
    <div className="study-canvas min-h-screen w-full text-[#1E293B]">
      {deleteTarget && (
        <ConfirmModal
          title="Xoá bộ từ công khai này?"
          message={`Bộ từ "${deleteTarget.title}" sẽ bị xoá khỏi cơ sở dữ liệu cộng đồng.`}
          confirmLabel="Xoá"
          cancelLabel="Huỷ"
          onConfirm={() => void handleConfirmDeletePublicDeck()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {/* Admin Top Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b-2 border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E293B] text-white shrink-0">
            <ShieldCheck className="h-5 w-5 text-[#FF7A59]" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-extrabold text-base sm:text-lg leading-tight truncate">
              NihaoPop Admin & Staging Lab
            </div>
            <div className="text-[11px] font-bold text-slate-400">
              Đăng nhập với: {ADMIN_USER}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button25D color="white" size="sm" onClick={onExitAdmin}>
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Về website</span>
          </Button25D>
          <Button25D color="coral" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Đăng xuất</span>
          </Button25D>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Admin Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <Button25D
            size="sm"
            color={activeTab === 'overview' ? 'coral' : 'white'}
            onClick={() => setActiveTab('overview')}
          >
            <Database className="h-4 w-4" />
            <span>Tổng quan</span>
          </Button25D>
          <Button25D
            size="sm"
            color={activeTab === 'users' ? 'lavender' : 'white'}
            onClick={() => setActiveTab('users')}
          >
            <Users className="h-4 w-4" />
            <span>Người dùng ({usersList.length})</span>
          </Button25D>
          <Button25D
            size="sm"
            color={activeTab === 'decks' ? 'sky' : 'white'}
            onClick={() => setActiveTab('decks')}
          >
            <Globe className="h-4 w-4" />
            <span>Bộ từ & Kiểm duyệt ({publicDecks.length})</span>
          </Button25D>
          <Button25D
            size="sm"
            color={activeTab === 'preview-dialogue' ? 'mint' : 'white'}
            onClick={() => setActiveTab('preview-dialogue')}
          >
            <FlaskConical className="h-4 w-4" />
            <span>Bản mẫu Beta</span>
          </Button25D>
        </div>

        {/* TAB 1: SYSTEM OVERVIEW */}
        {activeTab === 'overview' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <Card25D className="p-4 space-y-1">
                <div className="text-[11px] font-extrabold text-slate-400 uppercase">Supabase Cloud</div>
                <div className="flex items-center gap-1.5 font-display text-lg font-extrabold text-emerald-600">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{isSupabaseConfigured ? 'Đã kết nối' : 'Chế độ Local'}</span>
                </div>
              </Card25D>
              <Card25D className="p-4 space-y-1">
                <div className="text-[11px] font-extrabold text-slate-400 uppercase">Người dùng</div>
                <div className="font-display text-2xl font-extrabold text-[#1E293B] tabular-nums">
                  {loadingUsers ? '...' : usersList.length}
                </div>
              </Card25D>
              <Card25D className="p-4 space-y-1">
                <div className="text-[11px] font-extrabold text-slate-400 uppercase">Bộ từ cộng đồng</div>
                <div className="font-display text-2xl font-extrabold text-[#1E293B] tabular-nums">
                  {loadingDecks ? '...' : publicDecks.length}
                </div>
              </Card25D>
              <Card25D className="p-4 space-y-1">
                <div className="text-[11px] font-extrabold text-slate-400 uppercase">Cảnh báo nhạy cảm</div>
                <div
                  className={`font-display text-2xl font-extrabold tabular-nums ${
                    flaggedDeckCount > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {flaggedDeckCount}
                </div>
              </Card25D>
            </div>

            <Card25D className="p-4 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 font-display text-base sm:text-lg font-extrabold text-[#1E293B]">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <span>Bộ lọc nội dung nhạy cảm đang hoạt động</span>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
                Hệ thống tự động chặn từ ngữ thô tục, nhạy cảm (tiếng Việt có dấu &amp; không dấu, tiếng Anh, tiếng Trung) ngay khi người dùng tạo thư mục, thêm từ vựng mới, nhập hàng loạt hoặc lưu bộ từ.
              </p>
              <div className="text-xs font-bold text-slate-500">
                Bộ từ trên máy này: <strong>{localDecks.length}</strong> · Từ đã thuộc (Local):{' '}
                <strong>{masteredCount}</strong>
              </div>
            </Card25D>

            <Card25D className="p-4 sm:p-6 space-y-4">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#1E293B] flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-[#10B981]" />
                <span>Tính năng đang ở chế độ xem trước (ẩn khỏi người dùng)</span>
              </h2>
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                    <MessageCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display font-extrabold text-sm sm:text-base text-[#1E293B]">
                      Luyện Nghe &amp; Giao tiếp (Hội thoại + Tatoeba Open API)
                    </div>
                    <p className="text-xs font-semibold text-slate-600">
                      Đang tạm ẩn trên thanh menu chính. Mở thử nghiệm trực tiếp tại đây.
                    </p>
                  </div>
                </div>
                <Button25D color="mint" size="sm" onClick={() => setActiveTab('preview-dialogue')}>
                  <span>Mở bản thử nghiệm</span>
                </Button25D>
              </div>
            </Card25D>
          </motion.div>
        )}

        {/* TAB 2: MANAGE USERS */}
        {activeTab === 'users' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm theo tên hiển thị, vai trò hoặc ID..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white border-2 border-slate-200 text-sm font-bold text-[#1E293B] focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
              <span className="text-xs font-extrabold text-slate-500">
                Hiển thị {filteredUsers.length} / {usersList.length} tài khoản
              </span>
            </div>

            {loadingUsers ? (
              <Card25D className="p-8 text-center text-sm font-bold text-slate-500">
                Đang tải danh sách người dùng...
              </Card25D>
            ) : filteredUsers.length === 0 ? (
              <Card25D className="p-6 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-600">
                  Không tìm thấy hồ sơ người dùng nào.
                </p>
                <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
                  Lưu ý: Bảng <code>profiles</code> trên Supabase có thể đang bật RLS giới hạn chỉ xem tài khoản hiện tại. Bạn có thể quản lý toàn bộ người dùng tại Supabase Dashboard → Authentication → Users.
                </p>
              </Card25D>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredUsers.map((u) => (
                  <Card25D key={u.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {u.avatar_url ? (
                        <img
                          src={u.avatar_url}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 font-display font-extrabold">
                          {(u.display_name || u.email || 'U')[0].toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-sm text-[#1E293B] truncate">
                          {u.display_name || u.email || 'Thành viên NihaoPop'}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-400 truncate">
                          {u.email || `${u.id.slice(0, 14)}…`}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-extrabold text-slate-500">
                          {u.provider && (
                            <span className="rounded bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-sky-700 uppercase">
                              {u.provider}
                            </span>
                          )}
                          <span>{u.total_xp ?? 0} XP</span>
                          <span>·</span>
                          <span>{u.daily_streak ?? 0} ngày</span>
                          {typeof u.deck_count === 'number' && (
                            <>
                              <span>·</span>
                              <span>{u.deck_count} bộ từ</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600">
                      {u.role || 'student'}
                    </span>
                  </Card25D>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 3: PREVIEW HIDDEN DIALOGUE FEATURE */}
        {activeTab === 'preview-dialogue' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div className="mb-4 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-800 flex items-center gap-2">
              <FlaskConical className="h-4 w-4 shrink-0" />
              <span>Chế độ xem trước Admin — Tính năng này hiện đang ẩn với người dùng bên ngoài.</span>
            </div>
            <DialogueScreen lang={lang} onRecordPractice={onRecordPractice} />
          </motion.div>
        )}

        {/* TAB 4: MANAGE & MODERATE COMMUNITY DECKS */}
        {activeTab === 'decks' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={deckSearch}
                  onChange={(e) => setDeckSearch(e.target.value)}
                  placeholder="Tìm bộ từ, tác giả, mã chia sẻ hoặc chữ Hán..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white border-2 border-slate-200 text-sm font-bold text-[#1E293B] focus:border-[#0284C7] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyFlaggedDecks((v) => !v)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-extrabold cursor-pointer transition-colors',
                  onlyFlaggedDecks
                    ? 'bg-rose-500 border-rose-600 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300',
                ].join(' ')}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Chỉ hiện cảnh báo ({flaggedDeckCount})</span>
              </button>
            </div>

            {filteredPublicDecks.length === 0 ? (
              <Card25D className="p-8 text-center text-sm font-bold text-slate-500">
                {onlyFlaggedDecks
                  ? 'Không có bộ từ nào vi phạm bộ lọc từ nhạy cảm.'
                  : 'Chưa có bộ từ công khai nào khớp tìm kiếm.'}
              </Card25D>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredPublicDecks.map((deck) => {
                  const flaggedTerm = deckModerationMap.get(deck.id);
                  const isExpanded = expandedDeckId === deck.id;
                  return (
                    <Card25D
                      key={deck.id}
                      className={[
                        'p-4 flex flex-col justify-between gap-3',
                        flaggedTerm ? '!border-rose-300 bg-rose-50/30' : '',
                      ].join(' ')}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display font-extrabold text-base text-[#1E293B] truncate">
                            {deck.title}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-600 shrink-0">
                            {deck.items.length} từ
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                          <Users className="h-3.5 w-3.5" />
                          <span className="truncate">{deck.authorName || 'Thành viên NihaoPop'}</span>
                          <span>·</span>
                          <span className="font-mono">{deck.shareCode}</span>
                        </div>
                        {flaggedTerm && (
                          <div className="inline-flex items-center gap-1 rounded-lg bg-rose-100 border border-rose-200 px-2 py-0.5 text-[11px] font-extrabold text-rose-700">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Phát hiện từ nhạy cảm: &quot;{flaggedTerm}&quot;</span>
                          </div>
                        )}
                      </div>

                      {isExpanded && deck.items.length > 0 && (
                        <div className="max-h-40 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200/80 p-2 divide-y divide-slate-100 text-xs">
                          {deck.items.map((item) => (
                            <div key={item.id} className="py-1 flex items-center justify-between gap-2">
                              <span className="font-hanzi font-bold text-slate-800">{item.hanzi}</span>
                              <span className="text-slate-500 truncate">{item.meaningVi}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setExpandedDeckId(isExpanded ? null : deck.id)}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Ẩn từ vựng' : 'Xem từ vựng'}</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(deck)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Gỡ bộ từ</span>
                        </button>
                      </div>
                    </Card25D>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </main>
    </div>
  );
}
