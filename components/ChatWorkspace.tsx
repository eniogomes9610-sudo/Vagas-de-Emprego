'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Send, ShieldCheck } from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';

interface ThreadMessage {
  id: number;
  senderUserId: number;
  recipientUserId: number;
  body: string;
  createdAt: string;
}

interface ChatThread {
  peer: {
    id: number;
    fullName: string;
    role: string;
    province: string | null;
    businessName: string | null;
  };
  hasFundedContract?: boolean;
  lastMessage: ThreadMessage | null;
  unreadCount: number;
  messages: ThreadMessage[];
}

interface ChatWorkspaceProps {
  initialPeerUserId: number | null;
  initialPeerName: string | null;
  onMessagesRead: () => void;
}

export function ChatWorkspace({
  initialPeerUserId,
  initialPeerName,
  onMessagesRead,
}: ChatWorkspaceProps) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [selectedPeerId, setSelectedPeerId] = useState<number | null>(initialPeerUserId);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = useCallback(
    async (peerId?: number | null) => {
      try {
        const query = peerId ? `?peerUserId=${peerId}` : '';
        const res = await authFetch(`/api/messages${query}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar mensagens');
        setCurrentUserId(data.currentUserId);
        setThreads(data.threads ?? []);
        if (!peerId && !selectedPeerId && data.threads?.length > 0) {
          setSelectedPeerId(data.threads[0].peer.id);
        }
        onMessagesRead();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Erro no chat interno.');
      } finally {
        setLoading(false);
      }
    },
    [onMessagesRead, selectedPeerId],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const query = initialPeerUserId ? `?peerUserId=${initialPeerUserId}` : '';
        const res = await authFetch(`/api/messages${query}`);
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar mensagens');
        setCurrentUserId(data.currentUserId);
        setThreads(data.threads ?? []);
        if (!initialPeerUserId && data.threads?.length > 0) {
          setSelectedPeerId((curr) => curr ?? data.threads[0].peer.id);
        }
        onMessagesRead();
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro no chat interno.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialPeerUserId, onMessagesRead]);

  const activeThread = threads.find((t) => t.peer.id === selectedPeerId) ?? null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeerId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await authFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: selectedPeerId,
          body: draft.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar mensagem');
      setDraft('');
      await loadThreads(selectedPeerId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-20">
      <div className="border-b border-white/[0.08] pb-5">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-400">
          Comunicação Direta
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 tracking-tight">
          Chat Interno
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Alinhe detalhes técnicos, datas de visita e condições de proposta diretamente com a outra
          parte.
        </p>
      </div>

      {error && (
        <div className="p-3.5 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-xl">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden min-h-[540px]">
        {/* Conversation List */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.08] divide-y divide-white/[0.06]">
          <div className="p-4 bg-[#0C1018]">
            <p className="text-xs font-semibold text-slate-300">Conversas ({threads.length})</p>
          </div>

          {loading ? (
            <div className="p-4 space-y-3">
              <div className="h-12 bg-white/[0.04] rounded animate-pulse" />
              <div className="h-12 bg-white/[0.04] rounded animate-pulse" />
            </div>
          ) : threads.length === 0 ? (
            <div className="p-6 text-sm text-slate-400 leading-relaxed">
              Ainda não tem conversas. Abra o perfil de qualquer profissional ou uma proposta
              recebida para iniciar o chat.
            </div>
          ) : (
            threads.map((t) => {
              const active = t.peer.id === selectedPeerId;
              return (
                <button
                  key={t.peer.id}
                  type="button"
                  onClick={() => {
                    setSelectedPeerId(t.peer.id);
                    void loadThreads(t.peer.id);
                  }}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    active ? 'bg-blue-600/15' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white truncate">
                      {t.peer.businessName || t.peer.fullName}
                    </p>
                    {t.unreadCount > 0 && (
                      <span className="font-mono text-xs font-semibold text-sky-400">
                        {t.unreadCount} nova(s)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-1">
                    {t.lastMessage ? t.lastMessage.body : 'Iniciar conversa'}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        {/* Active Conversation Panel */}
        <div className="lg:col-span-8 flex flex-col justify-between">
          {activeThread ? (
            <>
              <div className="px-6 py-4 border-b border-white/[0.08] bg-[#0C1018] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">
                      {activeThread.peer.businessName || activeThread.peer.fullName}
                    </p>
                    <p className="text-xs text-slate-400">
                      {activeThread.peer.fullName}
                      {activeThread.peer.province ? ` · ${activeThread.peer.province}` : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      activeThread.hasFundedContract ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {activeThread.hasFundedContract ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        Custódia Vagas de emprego Ativa
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        Pré-Contrato · Escudo Anti-Desvio Ativo
                      </>
                    )}
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed border-t border-white/[0.06] pt-2">
                  {activeThread.hasFundedContract
                    ? 'Contrato em custódia confirmado. A coordenação operacional está liberada, mas todos os pagamentos permanecem exclusivamente vinculados à plataforma Vagas de emprego.'
                    : 'Para evitar burlas e fugas de comissão, a partilha de telefones, WhatsApp, e-mails, IBAN/PIX e propostas fora da plataforma é bloqueada automaticamente até à ativação da Custódia Vagas de emprego (3 infrações = suspensão).'}
                </p>
              </div>

              <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[400px]">
                {activeThread.messages.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-8">
                    Envie a primeira mensagem para {initialPeerName || activeThread.peer.fullName}.
                  </p>
                ) : (
                  activeThread.messages.map((msg) => {
                    const mine = msg.senderUserId === currentUserId;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                            mine
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#0C1018] text-slate-100 border border-white/[0.08]'
                          }`}
                        >
                          <p>{msg.body}</p>
                          <p
                            className={`text-[10px] mt-1 font-mono ${
                              mine ? 'text-sky-200' : 'text-slate-500'
                            }`}
                          >
                            {new Date(msg.createdAt).toLocaleTimeString('pt-PT', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="p-4 border-t border-white/[0.08] flex items-center gap-3 bg-[#0C1018]"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Escreva a sua mensagem..."
                  className="flex-1 px-4 py-2.5 text-sm bg-[#10151F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Enviar
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
              Selecione uma conversa à esquerda para visualizar e enviar mensagens.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
