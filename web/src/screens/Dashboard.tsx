import { AvatarPortrait } from '../avatar/AvatarPortrait';
import { useApp } from '../state/AppState';
import { useNav } from '../state/NavContext';
import { Badge, Button, Card, EmptyState, Notice, Stat } from '../ui/controls';

const MODULES: Array<{ name: string; status: 'ok' | 'warn' | 'pending'; detail: string }> = [
  { name: 'Avatar fotorrealista', status: 'ok', detail: 'Retratos reais com morph de boca e olhos na GPU' },
  { name: 'Avatar 3D paramétrico', status: 'ok', detail: 'Three.js/WebGL, rig facial com 18 parâmetros' },
  { name: 'Expressões e piscadas', status: 'ok', detail: 'Motor de animação com sacadas e respiração' },
  { name: 'Sincronização labial', status: 'ok', detail: '12 visemas guiados por texto + boundaries' },
  { name: 'Reconhecimento de fala', status: 'ok', detail: 'Web Speech API (pt-BR), requer navegador Chromium' },
  { name: 'Síntese de voz', status: 'ok', detail: 'Vozes do dispositivo, sem chave de API' },
  { name: 'Interrupção de fala', status: 'ok', detail: 'Barge-in por voz ou botão' },
  { name: 'Orquestrador Hermes', status: 'warn', detail: 'Contrato pronto; conexão real depende de HERMES_BASE_URL' },
  { name: 'Áudio em streaming (WebRTC)', status: 'pending', detail: 'Próxima etapa: LiveKit/WebRTC bidirecional' },
];

export function Dashboard(): JSX.Element {
  const { avatars, selected, runtime, provider, conversations, createAvatar, setError } = useApp();
  const nav = useNav();

  const uptime = runtime ? `${Math.floor(runtime.uptimeSeconds / 60)} min` : '—';

  const handleCreate = async (): Promise<void> => {
    try {
      await createAvatar();
      nav.go('studio');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao criar avatar.');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Central ON Avatar</h1>
          <p className="page-sub">
            Plataforma própria de avatares humanos com conversação por voz. Todo o código, os dados e a
            infraestrutura pertencem ao projeto ON — Oliveira Nascimento.
          </p>
        </div>
        <div className="section-actions">
          <Button onClick={() => nav.go('room')} variant="primary">
            Abrir sala de conversa
          </Button>
          <Button onClick={() => void handleCreate()}>Novo avatar</Button>
        </div>
      </div>

      {provider && provider.mode === 'local-fallback' && (
        <Notice tone="warn" title="Hermes não configurado">
          {provider.detail} O responder local usado nas conversas é determinístico — não é um LLM. Configure{' '}
          <span className="mono">HERMES_BASE_URL</span> em Integrações para conectar o cérebro real.
        </Notice>
      )}

      <div className="grid grid-4">
        <Stat label="Avatares" value={runtime?.avatars ?? avatars.length} hint="criados neste ambiente" />
        <Stat label="Conversas" value={runtime?.conversations ?? conversations.length} hint="registradas localmente" />
        <Stat label="Mensagens" value={runtime?.messages ?? 0} hint="memória de sessão" />
        <Stat label="Uptime da API" value={uptime} tone="accent" hint={`Node ${runtime?.node ?? ''}`} />
      </div>

      <div className="grid grid-2">
        <Card
          title="Avatar ativo"
          subtitle="Configuração que será usada na sala"
          actions={<Button onClick={() => nav.go('studio')}>Editar</Button>}
        >
          {selected ? (
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <AvatarPortrait avatar={selected} size={104} />
              <div className="stack" style={{ flex: 1 }}>
                <div>
                  <h2>{selected.name}</h2>
                  <p className="muted small">{selected.personality.role}</p>
                </div>
                <div className="chip-row">
                  <Badge tone="accent">{selected.personality.tone}</Badge>
                  <Badge>{selected.voice.language}</Badge>
                  <Badge>{selected.voice.gender === 'feminine' ? 'voz feminina' : selected.voice.gender === 'masculine' ? 'voz masculina' : 'voz neutra'}</Badge>
                  <Badge>expressividade {(selected.personality.expressivity * 100).toFixed(0)}%</Badge>
                </div>
                <p className="small muted">
                  {selected.appearance.portrait
                    ? 'Retrato fotorrealista animado: boca e pálpebras vêm de variantes alinhadas e a cabeça se move por deformação — piscadas, sacadas oculares, respiração e sincronização labial.'
                    : 'Presente no palco 3D com animação contínua: piscadas, sacadas oculares, respiração e sincronização labial.'}
                </p>
              </div>
            </div>
          ) : (
            <EmptyState title="Nenhum avatar configurado">
              Crie o primeiro avatar para habilitar a sala de conversa.
            </EmptyState>
          )}
        </Card>

        <Card title="Orquestrador de IA" subtitle="Camada desacoplada de provedor">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className={`badge ${provider?.mode === 'hermes' ? 'badge-ok' : 'badge-warn'}`}>
              {provider?.mode === 'hermes' ? 'Hermes conectado' : 'Respondedor local'}
            </span>
            <Button onClick={() => nav.go('integrations')}>Configurar</Button>
          </div>
          <dl className="kv">
            <dt>Modo</dt>
            <dd className="mono">{provider?.mode ?? 'desconhecido'}</dd>
            <dt>Host</dt>
            <dd className="mono">{provider?.hermesHost ?? '—'}</dd>
            <dt>Caminho</dt>
            <dd className="mono">{provider?.chatPath ?? '—'}</dd>
            <dt>Modelo</dt>
            <dd className="mono">{provider?.model ?? 'definido pelo Hermes'}</dd>
          </dl>
          <div className="meter">
            <i style={{ width: provider?.mode === 'hermes' ? '100%' : '35%' }} />
          </div>
          <p className="small muted">{provider?.detail}</p>
        </Card>
      </div>

      <div className="grid grid-2">
        <Card title="Estado real dos módulos" subtitle="O que está implementado neste repositório">
          <div className="list">
            {MODULES.map((module) => (
              <div key={module.name} className="list-item">
                <div className="list-item-main">
                  <strong>{module.name}</strong>
                  <span>{module.detail}</span>
                </div>
                <Badge tone={module.status === 'ok' ? 'ok' : module.status === 'warn' ? 'warn' : 'neutral'}>
                  {module.status === 'ok' ? 'implementado' : module.status === 'warn' ? 'depende de config' : 'pendente'}
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card
          title="Conversas recentes"
          subtitle="Histórico salvo no servidor"
          actions={<Button onClick={() => nav.go('history')}>Ver tudo</Button>}
        >
          {conversations.length === 0 ? (
            <EmptyState title="Nenhuma conversa registrada">
              Abra a sala, autorize o microfone e faça a primeira pergunta.
            </EmptyState>
          ) : (
            <div className="list">
              {conversations.slice(0, 4).map((conversation) => (
                <div key={conversation.id} className="list-item">
                  <div className="list-item-main">
                    <strong>{conversation.avatarName}</strong>
                    <span>
                      {conversation.messageCount} mensagens · {new Date(conversation.updatedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <Badge>{conversation.language}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="small muted">
        Dica: o reconhecimento de fala usa o serviço do navegador e exige HTTPS ou localhost. Em rede local sem
        certificado, use o campo de texto da sala — ele exercita o mesmo caminho de IA e voz.
      </p>
    </>
  );
}
