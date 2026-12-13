/**
 * Memória de curto prazo do orquestrador (Fase 4): guarda os últimos N
 * turnos por sessão para dar continuidade ("faça ela dizer 'olá'" reutiliza
 * o avatar do turno anterior). Em memória do processo — persiste enquanto
 * a API estiver de pé; volátil por desenho (não é o banco de avatares).
 */
export interface TurnRecord {
  command: string;
  avatarId?: string;
  imageUrl?: string;
  videoUrl?: string;
  speech?: string;
  at: string;
}

export class ContextManager {
  private readonly sessions = new Map<string, TurnRecord[]>();

  constructor(
    private readonly maxTurns = 10,
    private readonly now: () => Date = () => new Date(),
  ) {}

  remember(sessionId: string, turn: Omit<TurnRecord, 'at'> & { at?: string }): TurnRecord {
    const record: TurnRecord = { ...turn, at: turn.at ?? this.now().toISOString() };
    const history = this.sessions.get(sessionId) ?? [];
    history.push(record);
    while (history.length > this.maxTurns) history.shift();
    this.sessions.set(sessionId, history);
    return record;
  }

  last(sessionId: string): TurnRecord | undefined {
    const history = this.sessions.get(sessionId);
    return history && history.length > 0 ? history[history.length - 1] : undefined;
  }

  history(sessionId: string): TurnRecord[] {
    return [...(this.sessions.get(sessionId) ?? [])];
  }

  clear(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  get sessionCount(): number {
    return this.sessions.size;
  }
}

/** Instância compartilhada do processo da API (rotas de agentes da Fase 4). */
export const sharedContextManager = new ContextManager();
