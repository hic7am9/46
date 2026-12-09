import { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, UserPlus, Check, X, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useApp } from '@/context/AppContext';

interface InviteNotification {
  id: string;
  owner_email: string;
  email: string;
  role: 'host' | 'cleaner' | string;
  token: string;
  created_at: string;
}

export function InviteNotifications() {
  const { session, refreshProfile } = useAuth();
  const { triggerRefresh } = useApp();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [invites, setInvites] = useState<InviteNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadInvites = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    const { data, error } = await supabase.rpc('get_my_invite_notifications');
    if (!error && Array.isArray(data)) {
      setInvites(data as InviteNotification[]);
    } else if (error) {
      console.error('get_my_invite_notifications failed:', error.message);
    }
    setLoading(false);
  }, [session]);

  useEffect(() => {
    if (!session) return;
    loadInvites();
    const interval = setInterval(loadInvites, 60000);
    return () => clearInterval(interval);
  }, [session, loadInvites]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const respond = async (notification: InviteNotification, accept: boolean) => {
    setRespondingId(notification.id);
    setFeedback(null);
    const { data, error } = await supabase.rpc('respond_to_invite', {
      p_notification_id: notification.id,
      p_accept: accept,
    });
    setRespondingId(null);
    if (error) {
      console.error('respond_to_invite failed:', error.message);
      setFeedback({ ok: false, text: 'حدث خطأ أثناء الرد على الدعوة. حاول مرة أخرى.' });
      return;
    }
    if (data && typeof data === 'object' && 'success' in data) {
      const result = data as { success: boolean; message?: string };
      setFeedback({ ok: result.success, text: result.message ?? (result.success ? 'تم' : 'فشل') });
      if (result.success) {
        setInvites((prev) => prev.filter((i) => i.id !== notification.id));
        // Refresh role + data so the newly joined owner's apartments appear
        // immediately without a page reload.
        await refreshProfile();
        triggerRefresh();
        window.dispatchEvent(new CustomEvent('app-undo-completed'));
        window.dispatchEvent(new CustomEvent('team-membership-changed'));
        setTimeout(() => setFeedback(null), 6000);
      }
    }
  };

  if (!session) return null;

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => { setOpen((v) => !v); if (!open) loadInvites(); }}
        className="relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl transition-all text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        title="دعوات الفريق"
        aria-label="دعوات الفريق"
      >
        <div className="relative">
          <UserPlus size={22} />
          {invites.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center leading-none animate-pulse">
              {invites.length}
            </span>
          )}
        </div>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center">الدعوات</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 animate-fade-in" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="absolute bottom-16 sm:bottom-auto sm:top-16 left-1/2 -translate-x-1/2 sm:left-auto sm:right-4 sm:translate-x-0 w-full max-w-sm sm:w-96 max-h-[75vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-l from-emerald-600 to-sky-600 text-white shrink-0 sm:rounded-t-2xl">
              <Bell size={18} />
              <h3 className="text-sm font-bold">دعوات الفريق</h3>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {feedback && (
                <div className={`flex items-start gap-2 rounded-xl p-3 text-xs font-bold ${
                  feedback.ok
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                }`}>
                  {feedback.ok ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
                  <span className="leading-relaxed">{feedback.text}</span>
                </div>
              )}
              {loading && invites.length === 0 ? (
                <div className="flex justify-center py-6">
                  <Loader2 size={20} className="animate-spin text-slate-400" />
                </div>
              ) : invites.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">لا توجد دعوات جديدة</p>
              ) : (
                invites.map((inv) => (
                  <div key={inv.id} className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/20 p-3 space-y-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                      لديك دعوة للانضمام كـ{' '}
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {inv.role === 'host' ? 'مضيف' : 'منظف'}
                      </span>
                      {' '}من حساب
                    </p>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300" dir="ltr">{inv.owner_email}</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => respond(inv, true)}
                        disabled={respondingId === inv.id}
                        className="btn-success flex-1 text-xs py-2"
                      >
                        {respondingId === inv.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                        قبول
                      </button>
                      <button
                        onClick={() => respond(inv, false)}
                        disabled={respondingId === inv.id}
                        className="btn flex-1 text-xs py-2 bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-400"
                      >
                        <X size={14} />
                        رفض
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
