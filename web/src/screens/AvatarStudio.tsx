import { useEffect, useState } from 'react';
import type { Accessory, AvatarConfig, ClothingStyle, FaceShape, HairStyle, LanguageCode, PersonalityTone, Presentation } from '@shared/types';
import { LANGUAGES } from '@shared/types';
import { PORTRAIT_PRESETS } from '@shared/portraits';
import { AvatarStage } from '../avatar/AvatarStage';
import { useApp } from '../state/AppState';
import { Badge, Button, Card, ColorField, Notice, Segmented, SelectField, Slider, TextArea, TextField } from '../ui/controls';
import { useVoices } from '../voice/useVoices';
import { AiLab } from './AiLab';
import { AssistantPanel } from './AssistantPanel';

const SKIN_PRESETS = ['#f2d3bb', '#e3b596', '#cf9a74', '#b9835d', '#96613f', '#6f4429'];
const HAIR_PRESETS = ['#1d1a17', '#3b2418', '#6b4127', '#a3682c', '#c9a15b', '#8d8d94'];

const PRESENTATION_OPTIONS: Array<{ value: Presentation; label: string }> = [
  { value: 'feminine', label: 'Feminino' },
  { value: 'masculine', label: 'Masculino' },
  { value: 'neutral', label: 'Neutro' },
];

const FACE_OPTIONS: Array<{ value: FaceShape; label: string }> = [
  { value: 'oval', label: 'Oval' },
  { value: 'round', label: 'Redondo' },
  { value: 'square', label: 'Quadrado' },
  { value: 'heart', label: 'Coração' },
  { value: 'long', label: 'Longo' },
];

const HAIR_OPTIONS: Array<{ value: HairStyle; label: string }> = [
  { value: 'short', label: 'Curto' },
  { value: 'medium', label: 'Médio' },
  { value: 'long', label: 'Longo' },
  { value: 'bun', label: 'Coque' },
  { value: 'curly', label: 'Cacheado' },
  { value: 'bald', label: 'Sem cabelo' },
];

const CLOTHING_OPTIONS: Array<{ value: ClothingStyle; label: string }> = [
  { value: 'casual', label: 'Casual' },
  { value: 'formal', label: 'Formal' },
  { value: 'lab', label: 'Técnico / jaleco' },
  { value: 'sport', label: 'Esportivo' },
];

const ACCESSORY_OPTIONS: Array<{ value: Accessory; label: string }> = [
  { value: 'none', label: 'Nenhum' },
  { value: 'glasses', label: 'Óculos' },
  { value: 'earrings', label: 'Brincos' },
  { value: 'glasses-earrings', label: 'Óculos + brincos' },
];

const TONE_OPTIONS: Array<{ value: PersonalityTone; label: string }> = [
  { value: 'acolhedor', label: 'Acolhedor' },
  { value: 'profissional', label: 'Profissional' },
  { value: 'animado', label: 'Animado' },
  { value: 'calmo', label: 'Calmo' },
  { value: 'analitico', label: 'Analítico' },
];

export function AvatarStudio(): JSX.Element {
  const { selected, saveAvatar, createAvatar, removeAvatar, setError, refresh } = useApp();
  const [draft, setDraft] = useState<AvatarConfig | null>(selected);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    setDraft(selected);
  }, [selected?.id, selected]);

  const voices = useVoices(draft?.voice.language ?? 'pt-BR');
  const dirty = draft && selected ? JSON.stringify(draft) !== JSON.stringify(selected) : false;

  if (!draft) {
    return (
      <Card title="Avatar Studio" subtitle="Nenhum avatar selecionado">
        <p className="muted small">Crie um avatar na biblioteca para começar a personalização.</p>
        <Button
          variant="primary"
          onClick={() => {
            void createAvatar().catch((error: unknown) =>
              setError(error instanceof Error ? error.message : 'Falha ao criar avatar.'),
            );
          }}
        >
          Criar avatar
        </Button>
      </Card>
    );
  }

  const patch = (patchValue: Partial<AvatarConfig>): void => {
    setDraft((current) => (current ? { ...current, ...patchValue } : current));
    setSavedAt(null);
  };

  const patchAppearance = (patchValue: Partial<AvatarConfig['appearance']>): void => {
    setDraft((current) => (current ? { ...current, appearance: { ...current.appearance, ...patchValue } } : current));
    setSavedAt(null);
  };

  const handleSave = async (): Promise<void> => {
    setSaving(true);
    try {
      await saveAvatar(draft);
      setSavedAt(new Date().toLocaleTimeString('pt-BR'));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Falha ao salvar o avatar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Avatar Studio</h1>
          <p className="page-sub">
            Aparência, voz e personalidade no mesmo lugar. O palco aceita retratos fotorrealistas ou o rig 3D
            paramétrico, e as alterações aparecem ao vivo antes de salvar.
          </p>
        </div>
        <div className="section-actions">
          {dirty && <Badge tone="warn">alterações não salvas</Badge>}
          {savedAt && <Badge tone="ok">salvo às {savedAt}</Badge>}
          <Button
            onClick={() => {
              void createAvatar({
                name: `${draft.name} (cópia)`,
                appearance: draft.appearance,
                personality: draft.personality,
                voice: draft.voice,
              }).catch((error: unknown) =>
                setError(error instanceof Error ? error.message : 'Falha ao duplicar avatar.'),
              );
            }}
          >
            Duplicar
          </Button>
          <Button variant="primary" onClick={() => void handleSave()} disabled={saving || !dirty}>
            {saving ? 'Salvando…' : 'Salvar alterações'}
          </Button>
        </div>
      </div>

      <div className="studio-layout">
        <div className="studio-preview">
          <AvatarStage avatar={draft} />
          <Card title="Identidade" subtitle="Como o avatar se apresenta">
            <TextField label="Nome" value={draft.name} onChange={(value) => patch({ name: value })} maxLength={48} />
            <Segmented
              label="Apresentação visual"
              value={draft.appearance.presentation}
              options={PRESENTATION_OPTIONS}
              onChange={(value) => patchAppearance({ presentation: value })}
            />
            <Slider
              label="Idade aparente"
              value={draft.appearance.age}
              min={18}
              max={70}
              step={1}
              onChange={(value) => patchAppearance({ age: Math.round(value) })}
              format={(value) => `${Math.round(value)} anos`}
            />
          </Card>
          <Button
            variant="danger"
            fullWidth
            onClick={() => {
              if (!window.confirm(`Excluir o avatar "${draft.name}"? Esta ação não pode ser desfeita.`)) return;
              void removeAvatar(draft.id).catch((error: unknown) =>
                setError(error instanceof Error ? error.message : 'Falha ao excluir avatar.'),
              );
            }}
          >
            Excluir avatar
          </Button>
        </div>

        <div className="studio-controls">
          <Card title="Retrato fotorrealista" subtitle="Retratos originais animados na GPU">
            <div className="portrait-picker">
              <button
                type="button"
                className={`portrait-option${draft.appearance.portrait ? '' : ' is-active'}`}
                onClick={() => patchAppearance({ portrait: null })}
              >
                <span className="portrait-option-rig" aria-hidden="true">
                  3D
                </span>
                <span>Rig 3D</span>
                <small>Modelo paramétrico</small>
              </button>
              {PORTRAIT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`portrait-option${draft.appearance.portrait?.presetId === preset.id ? ' is-active' : ''}`}
                  onClick={() => patchAppearance({ portrait: { presetId: preset.id, src: preset.src } })}
                  title={preset.description}
                >
                  <img src={preset.src} alt="" />
                  <span>{preset.label.split(' · ')[0]}</span>
                  <small>{preset.label.split(' · ')[1]}</small>
                </button>
              ))}
            </div>
            <p className="muted small">
              {draft.appearance.portrait
                ? 'O palco aplica lip sync, piscadas e microexpressões diretamente sobre o retrato. Cores de pele e cabelo valem apenas para o rig 3D.'
                : 'Sem retrato selecionado, o palco usa o rig 3D paramétrico. Escolha um retrato para conversar com um avatar fotorrealista.'}
            </p>
          </Card>

          <Card title="Rosto" subtitle="Estrutura óssea e traços">
            <SelectField
              label="Formato do rosto"
              value={draft.appearance.faceShape}
              options={FACE_OPTIONS}
              onChange={(value) => patchAppearance({ faceShape: value })}
            />
            <Slider
              label="Largura do nariz"
              value={draft.appearance.features.noseWidth}
              onChange={(value) =>
                patchAppearance({ features: { ...draft.appearance.features, noseWidth: value } })
              }
            />
            <Slider
              label="Espessura das sobrancelhas"
              value={draft.appearance.features.browThickness}
              onChange={(value) =>
                patchAppearance({ features: { ...draft.appearance.features, browThickness: value } })
              }
            />
            <Slider
              label="Largura da mandíbula"
              value={draft.appearance.features.jawWidth}
              onChange={(value) =>
                patchAppearance({ features: { ...draft.appearance.features, jawWidth: value } })
              }
            />
            <Slider
              label="Maçãs do rosto"
              value={draft.appearance.features.cheekbones}
              onChange={(value) =>
                patchAppearance({ features: { ...draft.appearance.features, cheekbones: value } })
              }
            />
            <div className="grid grid-2">
              <ColorField
                label="Tom de pele"
                value={draft.appearance.skinTone}
                onChange={(value) => patchAppearance({ skinTone: value })}
              />
              <ColorField
                label="Cor dos olhos"
                value={draft.appearance.eyeColor}
                onChange={(value) => patchAppearance({ eyeColor: value })}
              />
            </div>
            <div className="chip-row">
              {SKIN_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className="swatch"
                  style={{ background: color, width: 34, height: 24, cursor: 'pointer' }}
                  aria-label={`Tom de pele ${color}`}
                  onClick={() => patchAppearance({ skinTone: color })}
                />
              ))}
            </div>
          </Card>

          <Card title="Cabelo" subtitle="Estilo e cor">
            <SelectField
              label="Estilo"
              value={draft.appearance.hair.style}
              options={HAIR_OPTIONS}
              onChange={(value) => patchAppearance({ hair: { ...draft.appearance.hair, style: value } })}
            />
            <ColorField
              label="Cor do cabelo"
              value={draft.appearance.hair.color}
              onChange={(value) => patchAppearance({ hair: { ...draft.appearance.hair, color: value } })}
            />
            <div className="chip-row">
              {HAIR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className="swatch"
                  style={{ background: color, width: 34, height: 24, cursor: 'pointer' }}
                  aria-label={`Cor de cabelo ${color}`}
                  onClick={() => patchAppearance({ hair: { ...draft.appearance.hair, color } })}
                />
              ))}
            </div>
          </Card>

          <Card title="Vestuário e acessórios">
            <SelectField
              label="Estilo de vestimenta"
              value={draft.appearance.clothing.style}
              options={CLOTHING_OPTIONS}
              onChange={(value) => patchAppearance({ clothing: { ...draft.appearance.clothing, style: value } })}
            />
            <ColorField
              label="Cor da vestimenta"
              value={draft.appearance.clothing.color}
              onChange={(value) => patchAppearance({ clothing: { ...draft.appearance.clothing, color: value } })}
            />
            <SelectField
              label="Acessórios"
              value={draft.appearance.accessory}
              options={ACCESSORY_OPTIONS}
              onChange={(value) => patchAppearance({ accessory: value })}
            />
          </Card>

          <Card title="Personalidade" subtitle="Como o avatar pensa e responde">
            <TextField
              label="Papel / ocupação"
              value={draft.personality.role}
              onChange={(value) => patch({ personality: { ...draft.personality, role: value } })}
              maxLength={60}
            />
            <SelectField
              label="Tom"
              value={draft.personality.tone}
              options={TONE_OPTIONS}
              onChange={(value) => patch({ personality: { ...draft.personality, tone: value } })}
            />
            <Slider
              label="Expressividade facial"
              value={draft.personality.expressivity}
              onChange={(value) => patch({ personality: { ...draft.personality, expressivity: value } })}
              format={(value) => `${Math.round(value * 100)}%`}
              hint="Controla a intensidade de movimentos de cabeça, olhar e expressões."
            />
            <TextArea
              label="Instruções para o Hermes"
              value={draft.personality.instructions}
              onChange={(value) => patch({ personality: { ...draft.personality, instructions: value } })}
              placeholder="Ex.: responda de forma direta, use no máximo duas frases."
              hint="Enviadas como instruções do operador no contexto do orquestrador."
            />
          </Card>

          <Card title="Voz" subtitle="Usada na sala e nos testes">
            <SelectField
              label="Idioma"
              value={draft.voice.language}
              options={LANGUAGES.map((language) => ({ value: language.code as LanguageCode, label: language.label }))}
              onChange={(value) => patch({ voice: { ...draft.voice, language: value, voiceURI: null } })}
            />
            <Segmented
              label="Gênero vocal"
              value={draft.voice.gender}
              options={[
                { value: 'feminine', label: 'Feminino' },
                { value: 'masculine', label: 'Masculino' },
                { value: 'neutral', label: 'Neutro' },
              ]}
              onChange={(value) => patch({ voice: { ...draft.voice, gender: value } })}
            />
            <SelectField
              label="Voz do dispositivo"
              value={draft.voice.voiceURI ?? ''}
              options={[
                { value: '', label: 'Automática (recomendada)' },
                ...voices.map((voice) => ({ value: voice.voiceURI, label: `${voice.name} (${voice.lang})` })),
              ]}
              onChange={(value) => patch({ voice: { ...draft.voice, voiceURI: value === '' ? null : value } })}
              hint={voices.length === 0 ? 'Nenhuma voz encontrada para este idioma neste dispositivo.' : undefined}
            />
            <Slider
              label="Velocidade"
              value={draft.voice.rate}
              min={0.5}
              max={1.8}
              step={0.02}
              onChange={(value) => patch({ voice: { ...draft.voice, rate: value } })}
              format={(value) => `${value.toFixed(2)}x`}
            />
            <Slider
              label="Tom (pitch)"
              value={draft.voice.pitch}
              min={0.5}
              max={1.6}
              step={0.02}
              onChange={(value) => patch({ voice: { ...draft.voice, pitch: value } })}
              format={(value) => value.toFixed(2)}
            />
          </Card>

          <Notice tone="info" title="Sobre o realismo">
            O modo fotorrealista anima um retrato estático deformando a imagem na GPU: boca, pálpebras,
            sobrancelhas e paralaxe de cabeça seguem a mesma pose facial do rig 3D. Não é vídeo gerado nem
            modelo de difusão — e não exige GPU no servidor. Os retratos são ativos originais do projeto.
          </Notice>

          <AiLab onPromptGenerated={(text) => patch({ personality: { ...draft.personality, instructions: text } })} />

          <AssistantPanel onAvatarCreated={() => void refresh()} />
        </div>
      </div>
    </>
  );
}
