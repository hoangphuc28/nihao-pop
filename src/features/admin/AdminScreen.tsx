import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FlaskConical,
  Globe,
  Lock,
  LogOut,
  MessageCircle,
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
import { isSupabaseConfigured } from '../../lib/supabase';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { ConfirmModal } from '../../components/ConfirmModal';
import { DialogueScreen } from '../dialogue/DialogueScreen';

const ADMIN_SESSION_KEY = 'nihaopop_admin_session_v1';
const ADMIN_USER = 'adminroot';
const ADMIN_PASS = 'Abc@123';

export interface AdminScreenProps {
  lang: Lang;
  progress: ProgressState;
  localDecks: TeacherDeck[];
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onExitAdmin: () => void;
}

type AdminTab = 'overview' | 'preview-dialogue' | 'decks';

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

  useEffect(() => {
    if (!authed) return;
    setLoadingDecks(true);
    void listPublicCommunityDecks()
      .then((rows) => setPublicDecks(rows))
      .finally(() => setLoadingDecks(false));
  }, [authed]);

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
    await deleteCloudDeck(deleteTarget.id);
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
            <span>Tổng quan hệ thống</span>
          </Button25D>
          <Button25D
            size="sm"
            color={activeTab === 'preview-dialogue' ? 'mint' : 'white'}
            onClick={() => setActiveTab('preview-dialogue')}
          >
            <FlaskConical className="h-4 w-4" />
            <span>Bản thử nghiệm: Giao tiếp & Nghe</span>
          </Button25D>
          <Button25D
            size="sm"
            color={activeTab === 'decks' ? 'sky' : 'white'}
            onClick={() => setActiveTab('decks')}
          >
            <Globe className="h-4 w-4" />
            <span>Quản lý Bộ từ cộng đồng ({publicDecks.length})</span>
          </Button25D>
        </div>

        {/* TAB 1: SYSTEM OVERVIEW */}
        {activeTab === 'overview' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card25D className="p-5 space-y-1">
                <div className="text-xs font-extrabold text-slate-400 uppercase">Supabase Cloud</div>
                <div className="flex items-center gap-2 font-display text-xl font-extrabold text-emerald-600">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{isSupabaseConfigured ? 'Đã kết nối' : 'Chế độ Local'}</span>
                </div>
              </Card25D>
              <Card25D className="p-5 space-y-1">
                <div className="text-xs font-extrabold text-slate-400 uppercase">Bộ từ cộng đồng</div>
                <div className="font-display text-2xl font-extrabold text-[#1E293B]">
                  {loadingDecks ? '...' : publicDecks.length}
                </div>
              </Card25D>
              <Card25D className="p-5 space-y-1">
                <div className="text-xs font-extrabold text-slate-400 uppercase">Bộ từ trên máy này</div>
                <div className="font-display text-2xl font-extrabold text-[#1E293B]">
                  {localDecks.length}
                </div>
              </Card25D>
              <Card25D className="p-5 space-y-1">
                <div className="text-xs font-extrabold text-slate-400 uppercase">Từ đã thuộc (Local)</div>
                <div className="font-display text-2xl font-extrabold text-[#EA580C]">
                  {masteredCount}
                </div>
              </Card25D>
            </div>

            <Card25D className="p-6 space-y-4">
              <h2 className="font-display text-lg font-extrabold text-[#1E293B] flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-[#10B981]" />
                <span>Các tính năng đang ở chế độ xem trước (ẩn khỏi người dùng phổ thông)</span>
              </h2>
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                    <MessageCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display font-extrabold text-base text-[#1E293B]">
                      Luyện Nghe & Giao tiếp (Hội thoại tình huống + Tatoeba Open API)
                    </div>
                    <p className="text-xs font-semibold text-slate-600">
                      Đang tạm ẩn trên thanh menu chính. Bạn có thể mở thử nghiệm trực tiếp tại đây.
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

        {/* TAB 2: PREVIEW HIDDEN DIALOGUE FEATURE */}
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

        {/* TAB 3: MANAGE COMMUNITY DECKS */}
        {activeTab === 'decks' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            {publicDecks.length === 0 ? (
              <Card25D className="p-8 text-center text-sm font-bold text-slate-500">
                Chưa có bộ từ công khai nào trên cộng đồng.
              </Card25D>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {publicDecks.map((deck) => (
                  <Card25D key={deck.id} className="p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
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
                        <span>{deck.authorName || 'Thành viên NihaoPop'}</span>
                        <span>·</span>
                        <span className="font-mono">{deck.shareCode}</span>
                      </div>
                    </div>
                    <div className="flex justify-end pt-2 border-t border-slate-100">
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
                ))}
              </div>
            )}
          </motion.div>
        )}
      </main>
    </div>
  );
}
