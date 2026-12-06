import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, Notice } from '../ui/controls';

const TOKEN_KEY = 'central-on-avatar:admin-token';

export function Admin(): JSX.Element {
  const { runtime, refresh, refreshConversations, setError } = useApp();
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async (): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
      setOverview(await api.admin.overview(token));
    } catch (error) {
      setOverview(null);
      setError(error instanceof Error ? error.message : 'Falha ao consultar a administração.');
    } finally {
      setBusy(false);
    }
  };

  const clearHistory = async (): Promise<void> => {
    if (!window.confirm('Apagar TODAS as conversas registradas? Avatares e configurações permanecem.')) return;
    setBusy(true);
    try {
      const result = await api.admin.clearConversations(token);
      setFeedback(`${result.removed} conversa(s) removida(s).`);
      await Promise.all([refresh(), refreshConversations()]);
      setOverview(await api.admin.overview(token));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao limpar o histórico.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Administração</h1>
          <p className="page-sub">
            Diagnóstico de operação protegido por token. As rotas administrativas ficam desativadas enquanto{' '}
            <span className="mono">ADMIN_TOKEN</span> não estiver definido no servidor.
          </p>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Acesso administrativo" subtitle="O token não é gravado no servidor nem no código">
          <label className="field">
            <span className="field-label">Token administrativo</span>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="x-admin-token"
              autoComplete="off"
            />
          </label>
          <div className="row">
            <Button variant="primary" onClick={() => void load()} disabled={busy || token === ''}>
              {busy ? 'Consultando…' : 'Carregar diagnóstico'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                sessionStorage.removeItem(TOKEN_KEY);
                setToken('');
                setOverview(null);
              }}
            >
              Limpar sessão
            </Button>
          </div>
          {feedback && <Badge tone="ok">{feedback}</Badge>}
          {!overview && (
            <Notice tone="info" title="Como habilitar">
              Defina <span className="mono">ADMIN_TOKEN</span> no arquivo <span className="mono">.env</span> do
              servidor e reinicie a API. Sem isso, as rotas <span className="mono">/api/admin/*</span> respondem 503.
            </Notice>
          )}
        </Card>

        <Card title="Estado da plataforma" subtitle="Dados do servidor em execução">
          <dl className="kv">
            <dt>Versão</dt>
            <dd>
              {runtime?.version ?? '—'} · Node {runtime?.node ?? '—'}
            </dd>
            <dt>Uptime</dt>
            <dd>{runtime ? `${Math.floor(runtime.uptimeSeconds / 60)} min` : '—'}</dd>
            <dt>Avatares</dt>
            <dd>{runtime?.avatars ?? '—'}</dd>
            <dt>Conversas</dt>
            <dd>{runtime?.conversations ?? '—'}</dd>
            <dt>Mensagens</dt>
            <dd>{runtime?.messages ?? '—'}</dd>
            <dt>Orquestrador</dt>
            <dd className="mono">{runtime?.provider.mode ?? '—'}</dd>
          </dl>
          <Notice tone="warn" title="Zona de risco">
            A limpeza de histórico é irreversível e deve ser executada apenas em ambiente de desenvolvimento ou com
            autorização do responsável de dados.
          </Notice>
          <Button variant="danger" onClick={() => void clearHistory()} disabled={busy || token === ''}>
            Apagar todo o histórico
          </Button>
        </Card>
      </div>

      {overview && (
        <Card title="Resposta de /api/admin/overview">
          <pre className="mono small" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(overview, null, 2)}
          </pre>
        </Card>
      )}
    </>
  );
}
