import { useCallback, useEffect, useState } from 'react';
import type { PipelineOverview, RendererOverview } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, Notice } from '../ui/controls';

const ENV_VARS: Array<{ name: string; purpose: string }> = [
  { name: 'HERMES_BASE_URL', purpose: 'URL base do Hermes (obrigatória para ativar a integração).' },
  { name: 'HERMES_CHAT_PATH', purpose: 'Caminho do endpoint de conversa (padrão /v1/chat).' },
  { name: 'HERMES_API_KEY', purpose: 'Credencial enviada como Authorization: Bearer. Fica apenas no servidor.' },
  { name: 'HERMES_MODEL', purpose: 'Modelo/perfil a solicitar (opcional).' },
  { name: 'HERMES_TIMEOUT_MS', purpose: 'Timeout da chamada em milissegundos (padrão 20000).' },
  { name: 'HERMES_MODE', purpose: 'auto | hermes | local. Em "hermes", falha explícita se não configurado.' },
  { name: 'AVATAR_RENDERER', purpose: 'client-warp | mock | remote. Define o renderizador pedido pelo servidor.' },
  { name: 'AVATAR_RENDERER_URL', purpose: 'URL do serviço externo de reencenação. Sem ela, o remoto aparece como indisponível.' },
];

export function Integrations(): JSX.Element {
  const { provider, runtime, refresh, setError } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [renderers, setRenderers] = useState<RendererOverview | null>(null);
  const [pipeline, setPipeline] = useState<PipelineOverview | null>(null);

  const loadMedia = useCallback(async (): Promise<void> => {
    try {
      const [rendererData, pipelineData] = await Promise.all([api.renderers(), api.pipeline()]);
      setRenderers(rendererData);
      setPipeline(pipelineData);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao ler renderizadores e pipeline.');
    }
  }, [setError]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  const check = async (): Promise<void> => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), loadMedia()]);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao verificar integrações.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Integrações</h1>
          <p className="page-sub">
            A plataforma fala com o Hermes por HTTP usando um contrato documentado. Não há endpoints inventados:
            URL e caminho vêm de variáveis de ambiente.
          </p>
        </div>
        <div className="section-actions">
          <Button onClick={() => void check()} disabled={refreshing}>
            {refreshing ? 'Verificando…' : 'Verificar novamente'}
          </Button>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Hermes" subtitle="Orquestrador de IA do projeto ON">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className={`badge ${provider?.mode === 'hermes' ? 'badge-ok' : 'badge-warn'}`}>
              {provider?.mode === 'hermes' ? 'Conectado' : 'Não configurado'}
            </span>
            <Badge tone="neutral">{provider?.mode ?? '—'}</Badge>
          </div>
          <dl className="kv">
            <dt>Host</dt>
            <dd className="mono">{provider?.hermesHost ?? '— não definido —'}</dd>
            <dt>Caminho</dt>
            <dd className="mono">{provider?.chatPath ?? '—'}</dd>
            <dt>Modelo</dt>
            <dd className="mono">{provider?.model ?? 'definido pelo Hermes'}</dd>
            <dt>Chave de API</dt>
            <dd>{provider?.hermesConfigured ? 'configurada no servidor (nunca exposta ao navegador)' : 'ausente'}</dd>
          </dl>
          <p className="small muted">{provider?.detail}</p>

          {provider?.mode !== 'hermes' && (
            <Notice tone="warn" title="Nada está sendo simulado">
              Enquanto o Hermes não estiver configurado, as respostas vêm do respondedor local determinístico e a
              interface marca explicitamente “modo local”. Não há chamada falsa ao Hermes.
            </Notice>
          )}
        </Card>

        <Card title="Configuração necessária" subtitle="Variáveis lidas apenas pelo servidor">
          <table className="table">
            <thead>
              <tr>
                <th>Variável</th>
                <th>Função</th>
              </tr>
            </thead>
            <tbody>
              {ENV_VARS.map((item) => (
                <tr key={item.name}>
                  <td className="mono">{item.name}</td>
                  <td className="small muted">{item.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">
            Copie <span className="mono">.env.example</span> para <span className="mono">.env</span>, preencha e
            reinicie a API. O arquivo <span className="mono">.env</span> é ignorado pelo Git.
          </p>
        </Card>
      </div>

      <Card title="Contrato de integração (proposta)" subtitle="Detalhes completos em docs/HERMES-CONTRACT.md">
        <div className="grid grid-2">
          <div>
            <h4 className="small muted" style={{ marginBottom: 6 }}>
              Requisição POST {provider?.chatPath ?? '/v1/chat'}
            </h4>
            <pre className="mono small" style={{ margin: 0, whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
{`{
  "model": "...opcional...",
  "stream": false,
  "messages": [
    { "role": "system", "content": "<papel, tom, idioma, instruções, memória>" },
    { "role": "user", "content": "..." }
  ],
  "language": "pt-BR",
  "session": { "id": "<conversationId>" },
  "avatar": { "id", "name", "role", "tone", "expressivity" },
  "tools": [ ...especificações... ],
  "facts": [ "<fatos recordados>" ]
}`}
            </pre>
          </div>
          <div>
            <h4 className="small muted" style={{ marginBottom: 6 }}>
              Resposta aceita
            </h4>
            <ul className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
              <li>
                <span className="mono">{'{ "reply": "..." }'}</span> (contrato principal)
              </li>
              <li>
                <span className="mono">{'{ "content": "..." }'}</span>
              </li>
              <li>
                <span className="mono">{'{ "choices": [{ "message": { "content": "..." } }] }'}</span>
              </li>
              <li>
                <span className="mono">{'{ "output_text": "..." }'}</span>
              </li>
              <li>
                Emoção opcional: <span className="mono">{'{ "emotion": "happy" }'}</span>
              </li>
            </ul>
            <p className="small muted" style={{ marginTop: 10 }}>
              O adaptador tolera essas variações e rejeita respostas sem texto reconhecível com erro explícito
              (HTTP 502), em vez de inventar conteúdo.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid-2">
        <Card title="Renderizadores de avatar" subtitle="Fronteira de adaptador resolvida pelo servidor">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className={`badge ${renderers?.effective ? 'badge-ok' : 'badge-warn'}`}>
              ativo: {renderers?.effective ?? '—'}
            </span>
            <Badge tone="neutral">pedido: {renderers?.requested ?? '—'}</Badge>
          </div>
          {renderers && (
            <table className="table">
              <thead>
                <tr>
                  <th>Backend</th>
                  <th>Onde executa</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {renderers.renderers.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.label}</strong>
                      <div className="small muted">{item.notes}</div>
                    </td>
                    <td className="mono small">{item.executes}</td>
                    <td>
                      {item.connected ? <Badge tone="ok">conectado</Badge> : <Badge tone="warn">indisponível</Badge>}{' '}
                      {item.id === renderers.effective && <Badge tone="accent">ativo</Badge>}
                      {item.reason && <div className="small muted">{item.reason}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="small muted">{renderers?.detail}</p>
          <Notice tone="info" title="Nada é simulado">
            O renderizador remoto (Wav2Lip/MuseTalk/LivePortrait-like) exige um serviço com GPU próprio e aparece como
            indisponível até <span className="mono">AVATAR_RENDERER_URL</span> existir. O contrato esperado está em{' '}
            <span className="mono">docs/RENDERER-ADAPTERS.md</span>.
          </Notice>
        </Card>

        <Card title="Pipeline real do MVP" subtitle="STT → LLM → TTS → render → transporte">
          {pipeline && (
            <table className="table">
              <thead>
                <tr>
                  <th>Estágio</th>
                  <th>Implementação</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {pipeline.stages.map((stage) => (
                  <tr key={stage.id}>
                    <td>
                      <strong>{stage.label}</strong>
                      <div className="small muted">{stage.detail}</div>
                    </td>
                    <td className="mono small">{stage.implementation}</td>
                    <td>
                      {stage.status === 'implemented' ? (
                        <Badge tone="ok">implementado</Badge>
                      ) : (
                        <Badge tone="warn">pendente</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="small muted" style={{ marginTop: 10 }}>
            {pipeline?.interruption}
          </p>
          <ul className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
            {(pipeline?.events ?? []).map((event) => (
              <li key={event} className="mono">
                {event}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        title="Perfis de modelo de referência"
        subtitle="Licenças conferidas nos repositórios oficiais — nenhum destes modelos está conectado"
      >
        <div style={{ display: 'grid', gap: 14 }}>
          {(renderers?.profiles ?? []).map((profile, index) => (
            <div
              key={profile.id}
              style={{
                borderTop: index === 0 ? 'none' : '1px solid var(--line)',
                paddingTop: index === 0 ? 0 : 14,
                display: 'grid',
                gap: 8,
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>{profile.label}</strong>
                  <div className="small muted">
                    {profile.family} · {profile.throughput}
                  </div>
                </div>
                <div>
                  {profile.license.commercial === 'allowed' && <Badge tone="ok">comercial liberado</Badge>}
                  {profile.license.commercial === 'conditional' && <Badge tone="warn">comercial com ressalva</Badge>}
                  {profile.license.commercial === 'blocked' && <Badge tone="danger">não comercial</Badge>}
                </div>
              </div>
              <dl className="kv">
                <dt>Dirigido por</dt>
                <dd>{profile.drivenBy}</dd>
                <dt>O que edita</dt>
                <dd>{profile.edits}</dd>
                <dt>Composição</dt>
                <dd>{profile.compositing}</dd>
                <dt>Hardware</dt>
                <dd>{profile.hardware}</dd>
                <dt>Licença</dt>
                <dd>
                  {profile.license.name} — {profile.license.note}
                </dd>
                <dt>Pesos</dt>
                <dd>{profile.license.weights}</dd>
              </dl>
              <p className="small muted" style={{ margin: 0 }}>
                {profile.caveats.join(' · ')}
              </p>
            </div>
          ))}
        </div>
        <Notice tone="info" title="O que foi aproveitado, sem copiar código nem pesos">
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
            <li>
              <strong>Editar por região e colar de volta</strong> (Wav2Lip, MuseTalk): o palco fotorrealista já compõe
              boca e olhos por máscaras suaves sobre o retrato original, sem regenerar o quadro inteiro.
            </li>
            <li>
              <strong>Contexto temporal do áudio</strong>: os visemas são ancorados nos eventos de fronteira da
              síntese, não animados por frame solto.
            </li>
            <li>
              <strong>Latência medida com pré e pós-processamento</strong> (FasterLivePortrait): é o critério que o
              renderizador <span className="mono">remote</span> terá de cumprir para ser ativado.
            </li>
            <li>
              <strong>Pose e expressão como sinais separados</strong> (LivePortrait): o motor do retrato já trata
              cabeça e face em camadas distintas.
            </li>
          </ul>
        </Notice>
        <p className="small muted">
          Detalhes, contratos e o motivo de cada item recusado em{' '}
          <span className="mono">docs/RENDERER-ADAPTERS.md</span>.
        </p>
      </Card>

      <div className="grid-2">
        <Card title="Motores de mídia previstos">
          <table className="table">
            <thead>
              <tr>
                <th>Integração</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Whisper (STT de servidor)</td>
                <td>
                  <Badge tone="warn">previsto</Badge>
                </td>
              </tr>
              <tr>
                <td>Piper (TTS local)</td>
                <td>
                  <Badge tone="warn">previsto</Badge>
                </td>
              </tr>
              <tr>
                <td>LiveKit / WebRTC</td>
                <td>
                  <Badge>não implementado</Badge>
                </td>
              </tr>
              <tr>
                <td>PostgreSQL (memória persistente)</td>
                <td>
                  <Badge tone="warn">JSON local no MVP</Badge>
                </td>
              </tr>
              <tr>
                <td>Redis (sessões/cache)</td>
                <td>
                  <Badge>não necessário no MVP</Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </Card>

        <Card title="Recursos do ambiente" subtitle="Diagnóstico em tempo de execução">
          <dl className="kv">
            <dt>Aplicação</dt>
            <dd>
              {runtime?.appName ?? '—'} v{runtime?.version ?? '—'}
            </dd>
            <dt>Node</dt>
            <dd className="mono">{runtime?.node ?? '—'}</dd>
            <dt>Uptime</dt>
            <dd>{runtime ? `${Math.floor(runtime.uptimeSeconds / 60)} min` : '—'}</dd>
            <dt>STT no MVP</dt>
            <dd className="mono">{runtime?.capabilities.stt ?? '—'}</dd>
            <dt>TTS no MVP</dt>
            <dd className="mono">{runtime?.capabilities.tts ?? '—'}</dd>
            <dt>Memória</dt>
            <dd className="mono">{runtime?.capabilities.memory ?? '—'}</dd>
            <dt>Streaming</dt>
            <dd className="mono">{runtime?.capabilities.streaming ?? '—'}</dd>
          </dl>
          <Notice tone="info" title="Privacidade">
            Nenhuma credencial é enviada ao frontend. O cliente só conhece rotas internas da API, e as respostas de
            conversa são marcadas com o provedor que realmente respondeu.
          </Notice>
        </Card>
      </div>
    </>
  );
}
