import { useState } from 'react';
import type { ConversationRecord } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, EmptyState, Notice } from '../ui/controls';

export function History(): JSX.Element {
  const { conversations, refreshConversations, setError } = useApp();
  const [open, setOpen] = useState<ConversationRecord | null>(null);
  const [loading, setLoading] = useState(false);

  const openConversation = async (id: string): Promise<void> => {
    setLoading(true);
    try {
      setOpen(await api.conversations.get(id));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao abrir a conversa.');
    } finally {
      setLoading(false);
    }
  };

  const exportConversation = (): void => {
    if (!open) return;
    const blob = new Blob([JSON.stringify(open, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `conversa-${open.id.slice(0, 8)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const removeConversation = async (id: string): Promise<void> => {
    if (!window.confirm('Excluir esta conversa do histórico local?')) return;
    try {
      await api.conversations.remove(id);
      if (open?.id === id) setOpen(null);
      await refreshConversations();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao excluir a conversa.');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Histórico de conversas</h1>
          <p className="page-sub">
            Conversas gravadas pelo servidor da própria plataforma. Nenhum dado de cliente real é usado em testes.
          </p>
        </div>
      </div>

      <div className="grid-2">
        <Card
          title="Sessões"
          subtitle={`${conversations.length} conversa(s) registrada(s)`}
          actions={<Button onClick={() => void refreshConversations()}>Atualizar</Button>}
        >
          {conversations.length === 0 ? (
            <EmptyState title="Nenhuma conversa registrada">
              Abra a sala de conversa, autorize o microfone e faça a primeira pergunta.
            </EmptyState>
          ) : (
            <div className="list">
              {conversations.map((conversation) => (
                <div key={conversation.id} className="list-item">
                  <div className="list-item-main">
                    <strong>{conversation.avatarName}</strong>
                    <span>
                      {conversation.messageCount} mensagens ·{' '}
                      {new Date(conversation.updatedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="row">
                    <Badge>{conversation.language}</Badge>
                    <Button onClick={() => void openConversation(conversation.id)} disabled={loading}>
                      Abrir
                    </Button>
                    <Button variant="ghost" onClick={() => void removeConversation(conversation.id)}>
                      Excluir
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title={open ? `Conversa com ${open.avatarName}` : 'Detalhes da conversa'}
          subtitle={open ? new Date(open.startedAt).toLocaleString('pt-BR') : 'Selecione uma sessão'}
          actions={
            open ? (
              <>
                <Button onClick={exportConversation}>Exportar JSON</Button>
                <Button variant="ghost" onClick={() => setOpen(null)}>
                  Fechar
                </Button>
              </>
            ) : undefined
          }
        >
          {!open ? (
            <EmptyState title="Nenhuma conversa aberta">Escolha uma sessão à esquerda para ver as mensagens.</EmptyState>
          ) : (
            <>
              <div className="chat-log" style={{ maxHeight: 460, borderTop: 'none', padding: 0 }}>
                {open.messages.map((message, index) => (
                  <div
                    key={`${message.at}-${index}`}
                    className={`bubble ${message.role === 'user' ? 'bubble-user' : 'bubble-assistant'}`}
                  >
                    <span>{message.content}</span>
                    <span className="bubble-meta">
                      {message.role === 'user' ? 'usuário' : open.avatarName} ·{' '}
                      {new Date(message.at).toLocaleTimeString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
              <Notice tone="info" title="Identificadores">
                <span className="mono">conversation.id = {open.id}</span>
                <br />
                <span className="mono">avatarId = {open.avatarId}</span>
              </Notice>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
