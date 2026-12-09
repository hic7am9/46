import { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowRight, Send, Users, User as UserIcon, Plus, MessageCircle, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';

interface Conversation {
  id: string;
  kind: 'group' | 'direct';
  owner_id: string;
  name: string | null;
  created_by: string;
  created_at: string;
}

interface Contact {
  user_id: string;
  full_name: string | null;
  email: string;
  role: string;
  owner_id: string;
}

interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'مالك',
  host: 'مضيف',
  cleaner: 'عامل نظافة',
};

function initialsOf(name: string | null, email: string): string {
  const source = name?.trim() || email || '؟';
  const parts = source.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '؟';
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
}

export function Chat() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showContacts, setShowContacts] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('chat_conversations')
      .select('*')
      .order('created_at', { ascending: true });
    if (err) {
      setError(err.message);
    } else {
      setConversations((data as Conversation[]) ?? []);
    }
    setLoading(false);
  }, []);

  const loadContacts = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('get_my_chat_contacts');
    if (err) {
      console.error('contacts failed:', err.message);
      setContacts([]);
    } else {
      setContacts((data as Contact[]) ?? []);
    }
  }, []);

  useEffect(() => {
    loadConversations();
    loadContacts();
  }, [loadConversations, loadContacts]);

  // Realtime: new messages in the open conversation + new/changed conversations
  useEffect(() => {
    if (!activeConv) return;
    const channel = supabase
      .channel(`chat-${activeConv.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${activeConv.id}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((cur) => (cur.some((m) => m.id === msg.id) ? cur : [...cur, msg]));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeConv]);

  useEffect(() => {
    const channel = supabase
      .channel('chat-conversations')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversations' }, () => loadConversations())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadConversations]);

  const openConversation = async (conv: Conversation) => {
    setActiveConv(conv);
    setMessages([]);
    const { data, error: err } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true })
      .limit(200);
    if (err) {
      setError(err.message);
    } else {
      setMessages((data as Message[]) ?? []);
    }
  };

  const startDirect = async (userId: string) => {
    setError(null);
    const { data, error: err } = await supabase.rpc('ensure_direct_conversation', { p_other: userId });
    if (err || !data) {
      setError(err?.message ?? 'تعذر بدء المحادثة');
      return;
    }
    await loadConversations();
    const { data: fresh } = await supabase.from('chat_conversations').select('*').eq('id', data).maybeSingle();
    if (fresh) {
      await openConversation(fresh as Conversation);
    }
    setShowContacts(false);
  };

  const createGroup = async () => {
    if (!profile) return;
    const name = window.prompt('اسم الجروب (اتركه فارغاً لاستخدام اسم حسابك):');
    if (name === null) return;
    const { data, error: err } = await supabase
      .from('chat_conversations')
      .insert({ kind: 'group', owner_id: profile.id, name: name.trim() || null, created_by: profile.id })
      .select('*')
      .single();
    if (err) {
      setError(err.message);
      return;
    }
    if (data) {
      setConversations((cur) => [...cur, data as Conversation]);
      await openConversation(data as Conversation);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !activeConv || sending) return;
    setSending(true);
    const { error: err } = await supabase
      .from('chat_messages')
      .insert({ conversation_id: activeConv.id, body });
    if (err) setError(err.message);
    else setDraft('');
    setSending(false);
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const contactName = useCallback((senderId: string) => {
    if (senderId === profile?.id) return 'أنت';
    const c = contacts.find((x) => x.user_id === senderId);
    return c?.full_name?.trim() || c?.email || 'مستخدم';
  }, [profile?.id, contacts]);

  const convTitle = (conv: Conversation): string => {
    if (conv.kind === 'group') return conv.name?.trim() || 'جروب العمل';
    const otherId = conv.created_by === profile?.id
      ? contacts.find((c) => c.owner_id === conv.owner_id)?.user_id
      : conv.created_by;
    const other = contacts.find((c) => c.user_id === otherId);
    return other?.full_name?.trim() || other?.email || 'محادثة';
  };

  // ---------- open conversation view ----------
  if (activeConv) {
    return (
      <div className="max-w-2xl mx-auto flex flex-col h-[calc(100dvh-8rem)] sm:h-[calc(100dvh-7rem)]">
        <div className="flex items-center gap-3 pb-3">
          <button
            onClick={() => { setActiveConv(null); setMessages([]); }}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            aria-label="رجوع"
          >
            <ArrowRight size={18} className="rotate-180" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0">
              {activeConv.kind === 'group' ? <Users size={15} /> : <UserIcon size={15} />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{convTitle(activeConv)}</p>
              <p className="text-[10px] text-slate-400">{activeConv.kind === 'group' ? 'جروب عمل' : 'محادثة خاصة'}</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto card p-4 space-y-2.5">
          {messages.length === 0 && (
            <p className="text-center text-xs text-slate-400 py-8">لا توجد رسائل بعد — ابدأ المحادثة</p>
          )}
          {messages.map((m) => {
            const mine = m.sender_id === profile?.id;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${
                  mine
                    ? 'bg-emerald-600 text-white rounded-br-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                }`}>
                  {!mine && (
                    <p className="text-[10px] font-bold text-sky-600 dark:text-sky-400 mb-0.5">{contactName(m.sender_id)}</p>
                  )}
                  <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                  <p className={`text-[9px] mt-1 ${mine ? 'text-emerald-100/80' : 'text-slate-400'}`}>
                    {timeOf(m.created_at)}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {error && <p className="text-[11px] text-red-500 py-1.5">{error}</p>}

        <form onSubmit={send} className="flex items-center gap-2 pt-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="اكتب رسالة..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            className="p-2.5 rounded-xl bg-emerald-600 text-white disabled:opacity-40 hover:bg-emerald-700 transition-colors"
            aria-label="إرسال"
          >
            {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} className="-scale-x-100" />}
          </button>
        </form>
      </div>
    );
  }

  // ---------- conversations list ----------
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30">
            <MessageCircle size={20} className="text-violet-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('chat_title')}</h2>
            <p className="text-xs text-slate-400">جروبات العمل والمحادثات الخاصة مع فريقك</p>
          </div>
        </div>
        <button
          onClick={createGroup}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
        >
          <Plus size={14} />
          جروب جديد
        </button>
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}
      {loading && (
        <div className="flex justify-center py-12">
          <Loader2 size={24} className="animate-spin text-slate-400" />
        </div>
      )}

      {!loading && (
        <div className="card p-3 space-y-1.5">
          {conversations.length === 0 && (
            <p className="text-center text-xs text-slate-400 py-8">
              لا توجد محادثات بعد — أنشئ جروباً أو ابدأ محادثة مع أحد أعضاء فريقك
            </p>
          )}
          {conversations.map((conv) => (
            <button
              key={conv.id}
              onClick={() => openConversation(conv)}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-start hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span className="w-10 h-10 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0">
                {conv.kind === 'group' ? <Users size={16} /> : <UserIcon size={16} />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{convTitle(conv)}</span>
                <span className="block text-[11px] text-slate-400">{conv.kind === 'group' ? 'جروب عمل' : 'محادثة خاصة'}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Start direct chat with a teammate */}
      <div className="card p-4">
        <button
          onClick={() => setShowContacts((v) => !v)}
          className="w-full flex items-center justify-between text-start"
        >
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">بدء محادثة خاصة</span>
          <span className="text-xs text-slate-400">{showContacts ? 'إخفاء' : `(${contacts.length})`}</span>
        </button>
        {showContacts && (
          <div className="mt-3 space-y-1.5">
            {contacts.length === 0 && (
              <p className="text-[11px] text-slate-400">لا يوجد أعضاء للتواصل معهم بعد — يجب أن تكون مرتبطاً بفريق (كمالك أو مضيف أو عامل).</p>
            )}
            {contacts.map((c) => (
              <button
                key={`${c.user_id}-${c.owner_id}`}
                onClick={() => startDirect(c.user_id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-start"
              >
                <span className="w-8 h-8 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  {initialsOf(c.full_name, c.email)}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {c.full_name?.trim() || c.email}
                  </span>
                  <span className="block text-[10px] text-slate-400 truncate" dir="ltr">{c.email}</span>
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400 shrink-0">
                  {ROLE_LABELS[c.role] ?? c.role}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
