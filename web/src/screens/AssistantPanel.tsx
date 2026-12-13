import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Badge, Button, Card, Notice, TextArea } from '../ui/controls';
import type { OrchestrateEvent, OrchestrateResult } from '@contracts/index';

/**
 * Assistente IA (Fase 4) — painel do orquestrador de agentes.
 * O usuário digita um comando natural; o backend planeja (planner) e executa
 * as ferramentas (gerar → salvar → TTS → lip sync) emitindo o "pensamento"
 * via SSE. Geração/animação podem levar 30–240s com provedor real: o log de
 * atividade e o estado "executando" deixam isso explícito.
 */
interface LogEntry {
  kind: 'reasoning' | 'started' | 'completed' | 'failed' | 'error';
  text: string;
}

const EXAMPLE_COMMAND =
  "Crie uma concierge de farmácia de 30 anos, cabelos castanhos, e faça-a dizer 'Bem-vindo à Farmácia Central'.";

export function AssistantPanel({ onAvatarCreated }: { onAvatarCreated?: () => void }): JSX.Element {
  const [command, setCommand] = useState(EXAMPLE_COMMAND);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [result, setResult] = useState<OrchestrateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  if (!sessionRef.current) {
    sessionRef.current = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sessao-${Date.now()}`;
  }

  function handleEvent(event: OrchestrateEvent): void {
    if (!mountedRef.current) return;
    if (event.type === 'reasoning') {
      setLog((prev) => [...prev.slice(-39), { kind: 'reasoning', text: event.message }]);
    } else if (event.type === 'step') {
      setLog((prev) => [
        ...prev.slice(-39),
        { kind: event.status, text: `${event.tool}: ${event.message}` },
      ]);
    } else if (event.type === 'result') {
      setResult(event.data);
      if (event.data.avatarId) onAvatarCreated?.();
    } else if (event.type === 'error') {
      setError(event.message);
    }
  }

  async function handleRun(): Promise<void> {
    setError(null);
    setResult(null);
    setLog([]);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await api.agents.orchestrate(
        { command: command.trim(), sessionId: sessionRef.current },
        handleEvent,
        controller.signal,
      );
    } catch (closeError) {
      if (mountedRef.current && !controller.signal.aborted) {
        setError(
          closeError instanceof ApiError
            ? `${closeError.message} (${closeError.code})`
            : closeError instanceof Error
              ? closeError.message
              : 'Erro inesperado no Assistente IA.',
        );
      }
    } finally {
      if (mountedRef.current) setRunning(false);
      abortRef.current = null;
    }
  }

  const completedSteps = log.filter((entry) => entry.kind === 'completed').length;

  return (
    <Card
      title="Assistente IA — Orquestrador de agentes"
      subtitle="agents/orchestrator · planeja e executa gerar → salvar → TTS → lip sync (SSE em tempo real)"
    >
      <TextArea label="Comando em linguagem natural" value={command} onChange={setCommand} rows={3} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant="primary" onClick={() => void handleRun()} disabled={running || !command.trim()}>
          {running ? 'Executando…' : 'Executar comando'}
        </Button>
        {running && (
          <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
            Cancelar acompanhamento
          </Button>
        )}
        {running && <Badge tone="warn">agente trabalhando… ({completedSteps} passos concluídos)</Badge>}
      </div>
      {running && (
        <p className="muted small" aria-live="polite">
          Geração e animação podem levar de alguns segundos a alguns minutos com provedor real. O log abaixo
          mostra o raciocínio do agente em tempo real.
        </p>
      )}
      {error && (
        <Notice tone="warn" title="Orquestração interrompida">
          {error}
        </Notice>
      )}
      {log.length > 0 && (
        <ul aria-live="polite" style={{ margin: 0, paddingLeft: 18 }}>
          {log.map((entry, index) => (
            <li key={index} className="muted small">
              {entry.kind === 'completed' ? '✓ ' : entry.kind === 'failed' ? '✗ ' : entry.kind === 'started' ? '… ' : ''}
              {entry.text}
            </li>
          ))}
        </ul>
      )}
      {result && (
        <div>
          <Badge tone="ok">concluído</Badge>
          <p className="muted small">
            Passos: {result.steps.join(' → ')}
            {result.avatarId ? ` · avatar ${result.avatarId}` : ''}
          </p>
          {result.imageUrl && (
            <figure>
              <img src={result.imageUrl} alt="Avatar gerado pelo Assistente IA" style={{ width: '100%', borderRadius: 12 }} />
              <figcaption className="muted small">Imagem gerada e salva na biblioteca.</figcaption>
            </figure>
          )}
          {result.videoUrl && (
            <video src={result.videoUrl} controls autoPlay loop style={{ width: '100%', borderRadius: 12 }} />
          )}
          {result.avatarId && (
            <Button variant="secondary" onClick={() => onAvatarCreated?.()}>
              Atualizar biblioteca de avatares
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
