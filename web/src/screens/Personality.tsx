import { useEffect, useRef, useState } from 'react';
import type { AvatarConfig, Emotion, PersonalityTone } from '@shared/types';
import { AvatarStage, type AvatarStageHandle } from '../avatar/AvatarStage';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, EmptyState, Notice, SelectField, Slider, TextArea, TextField } from '../ui/controls';

const TONES: Array<{ value: PersonalityTone; label: string }> = [
  { value: 'acolhedor', label: 'Acolhedor' },
  { value: 'profissional', label: 'Profissional' },
  { value: 'animado', label: 'Animado' },
  { value: 'calmo', label: 'Calmo' },
  { value: 'analitico', label: 'Analítico' },
];

const EXPRESSIONS: Array<{ emotion: Emotion; label: string }> = [
  { emotion: 'happy', label: 'Felicidade' },
  { emotion: 'surprise', label: 'Surpresa' },
  { emotion: 'doubt', label: 'Dúvida' },
  { emotion: 'attention', label: 'Atenção' },
  { emotion: 'sad', label: 'Tristeza' },
  { emotion: 'neutral', label: 'Neutro' },
];

export function Personality(): JSX.Element {
  const { selected, saveAvatar, setError } = useApp();
  const [draft, setDraft] = useState<AvatarConfig | null>(selected);
  const [active, setActive] = useState<Emotion | null>(null);
  const stageRef = useRef<AvatarStageHandle | null>(null);

  useEffect(() => {
    setDraft(selected);
  }, [selected]);

  if (!draft) {
    return (
      <Card title="Personalidade">
        <EmptyState title="Nenhum avatar selecionado">Selecione um avatar para configurar o comportamento.</EmptyState>
      </Card>
    );
  }

  const patchPersonality = (patch: Partial<AvatarConfig['personality']>): void => {
    setDraft((current) => (current ? { ...current, personality: { ...current.personality, ...patch } } : current));
  };

  const demo = (emotion: Emotion): void => {
    setActive(emotion);
    stageRef.current?.react(emotion, 3);
    window.setTimeout(() => setActive((current) => (current === emotion ? null : current)), 2600);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Personalidade</h1>
          <p className="page-sub">
            Papel, tom e instruções formam o contexto enviado ao orquestrador. A expressividade controla o motor de
            animação facial — ela é visual, não textual.
          </p>
        </div>
        <div className="section-actions">
          <Button
            variant="primary"
            onClick={() => {
              void saveAvatar(draft).catch((error: unknown) =>
                setError(error instanceof Error ? error.message : 'Falha ao salvar personalidade.'),
              );
            }}
          >
            Salvar personalidade
          </Button>
        </div>
      </div>

      <div className="grid-2">
        <Card title={draft.name} subtitle="Prévia ao vivo do motor de animação">
          <AvatarStage ref={stageRef} avatar={draft} />
          <div className="field">
            <span className="field-label">
              Demonstração de expressões
              {active && <Badge tone="accent">{active}</Badge>}
            </span>
            <div className="chip-row">
              {EXPRESSIONS.map((expression) => (
                <Button key={expression.emotion} onClick={() => demo(expression.emotion)}>
                  {expression.label}
                </Button>
              ))}
            </div>
          </div>
          <p className="small muted">
            Cada botão injeta a emoção no misturador de expressões. Piscadas, sacadas oculares e respiração
            continuam automáticas.
          </p>
        </Card>

        <div className="stack">
          <Card title="Identidade e tom">
            <TextField
              label="Papel / ocupação"
              value={draft.personality.role}
              onChange={(value) => patchPersonality({ role: value })}
              maxLength={60}
              hint="Aparece na apresentação do avatar."
            />
            <SelectField
              label="Tom conversacional"
              value={draft.personality.tone}
              options={TONES}
              onChange={(value) => patchPersonality({ tone: value })}
            />
            <Slider
              label="Expressividade facial"
              value={draft.personality.expressivity}
              onChange={(value) => patchPersonality({ expressivity: value })}
              format={(value) => `${Math.round(value * 100)}%`}
              hint="0% = quase estático; 100% = movimentos amplos de cabeça, olhar e sobrancelhas."
            />
          </Card>

          <Card title="Instruções do operador" subtitle="Enviadas ao Hermes em toda mensagem">
            <TextArea
              label="Diretrizes"
              value={draft.personality.instructions}
              onChange={(value) => patchPersonality({ instructions: value })}
              rows={6}
              placeholder="Ex.: atenda como recepcionista da clínica, confirme o nome do paciente e nunca dê diagnósticos."
            />
            <Notice tone="info" title="Como o contexto é montado">
              O servidor envia: papel, tom, idioma, expressividade, instruções do operador, fatos recordados da
              conversa (nome e preferências declaradas) e o histórico recente limitado por orçamento de
              caracteres. Nada disso fica exposto no navegador como chave de API.
            </Notice>
          </Card>
        </div>
      </div>
    </>
  );
}
