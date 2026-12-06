# Fase 2 — Auditoria e diagnóstico

> **Estado deste documento:** diagnóstico produzido **antes** de qualquer alteração de código da Fase 2.
> Nenhum arquivo de implementação foi modificado para escrevê-lo. As únicas operações executadas foram
> leitura de código, medição de funções puras fora do navegador e execução da suíte existente.
>
> Data: 06/12/2026 · Node v24.22.1 · three 0.169.0

---

## 1. Método

| O que foi feito | Como |
| --- | --- |
| Leitura integral dos motores de avatar, voz, lip sync, orquestração e telas envolvidas | `web/src/avatar/*`, `web/src/avatar/portrait/*`, `web/src/voice/*`, `server/src/orchestrator/*`, `web/src/screens/{Room,VoiceSettings,Personality}.tsx` |
| Busca por recursos 3D avançados (morph targets, skeleton, glTF/VRM, clips, sombras, pós-processamento) | `rg` em `web/src`, `shared`, `server/src` — **zero ocorrências** |
| Medição de custo por quadro das funções puras do motor de animação | script descartável em `/tmp`, executado com `tsx`, 200 000 iterações por função |
| Medição de peso real dos ativos e do bundle | `ls -l`, `du`, `gzip` sobre `dist/` e `web/public/portraits/` |
| Linha de base antes da Fase 2 | `npm test` → **9 arquivos / 77 testes, todos verdes**; `npm run typecheck` → **0 erros** |
| Licenças dos motores de voz candidatos | consulta às páginas oficiais/model cards em 06/12/2026 (ver §7) |
| Desempenho em hardware real (totem, WebGL, áudio) | **não medido** — o ambiente é headless, sem GPU e sem dispositivo de áudio. Ver §9 |

---

## 2. Inventário do que existe hoje

| Dimensão | Número medido |
| --- | --- |
| Linhas nos arquivos centrais de avatar/voz/orquestração/telas/testes | 7 255 |
| Testes automatizados | 9 arquivos, 77 testes (Vitest) |
| Bundle de produção | `index.js` 722 421 B (**197 174 B gzip**), `index.css` 18 998 B |
| Ativos de retrato | 9 JPEG (3 por avatar), 959 kB no total, cada um 880×1184 |
| Dependências de runtime | `express`, `cors`, `dotenv`, `react`, `react-dom`, `three` — nenhuma biblioteca de áudio, ML ou animação |
| Módulos de interface | 10 (`Dashboard`, `AvatarStudio`, `Library`, `Room`, `VoiceSettings`, `Personality`, `Languages`, `Integrations`, `History`, `Admin`) |

### Documentação desatualizada (achado)

`README.md` (tabela de scripts) e `docs/TESTING.md` §6 ainda dizem **43 testes**; `docs/ARCHITECTURE.md` §3 diz
**55 testes (7 arquivos)**. O valor real é **77 testes em 9 arquivos**. Não corrigi nesta etapa para não misturar
mudança de código com diagnóstico — está registrado como pendência **P-09**.

---

## 3. Motor de renderização — diagnóstico

Existem **dois motores**, escolhidos por `AvatarStage` conforme `appearance.portrait`:

| Motor | Arquivo | Tecnologia | Quando é usado |
| --- | --- | --- | --- |
| Retrato fotorrealista | `web/src/avatar/portrait/PortraitScene.ts` (265 linhas) | `WebGLRenderer` + `ShaderMaterial` próprio sobre um quad (câmera **ortográfica**) | avatar com `appearance.portrait` (Aurora→Íris, Kenji, Naia) |
| Rig 3D paramétrico | `web/src/avatar/scene.ts` (578 linhas) | `WebGLRenderer` + `MeshStandardMaterial`, câmera **perspectiva** 32° | avatar sem retrato (ex.: Heitor) |

### 3.1 Modelos e formatos

- **Não há nenhum formato de modelo 3D.** Nenhum `.glb`, `.gltf`, `.fbx`, `.vrm`, `.obj` no repositório.
- **Não há loader**: `GLTFLoader`, `FBXLoader`, `VRMLoader` não são importados em lugar algum.
- O rig 3D é **construído por código** a partir de `SphereGeometry`/`CylinderGeometry`/`TorusGeometry`/`BoxGeometry`
  (elipsoides escalados). Formato de "modelo" = parâmetros de `AvatarConfig`.
- O palco fotorrealista usa **3 JPEG alinhados** por avatar (repouso, boca aberta, olhos fechados) e um shader que
  mistura as três com máscaras elípticas + warp gaussiano de 16 pontos ativos (de 22 slots no shader).

### 3.2 Rigs, bones e blendshapes

| Recurso | Presente? | Evidência |
| --- | --- | --- |
| `SkinnedMesh` / `Skeleton` / bones | ❌ | busca sem ocorrências |
| `morphTargets` / `morphTargetInfluences` | ❌ | busca sem ocorrências |
| `AnimationMixer` / `AnimationClip` (clips) | ❌ | busca sem ocorrências |
| Hierarquia de grupos animável (`head`, `jawPivot`, `mouth`, `eyeLeft/Right`, `browLeft/Right`) | ✅ | `scene.ts` (`Rig`) |

O rig tem **juntas por hierarquia de `Object3D`**, não por esqueleto: `jawPivot` gira, `mouth` escala, pálpebras
giram, cabeça rotaciona. Isso é suficiente para a pose atual (18 parâmetros) e **insuficiente** para braços/mãos
(ver §5, Gesture Engine).

### 3.3 Camada de controle facial

`FacePose` (`web/src/avatar/pose.ts`) tem **18 parâmetros**: `jawOpen, mouthWide, mouthRound, lipPress, smile,
browRaise, browInnerUp, browFurrow, eyeSquint, eyeWide, blink, headTiltX/Y/Z, gazeX, gazeY, nod, breath`.

É uma camada de controle **própria**, não um padrão de blendshapes. Consequências:

- não existe equivalência 1:1 com ARKit 52 / Meta visemes; hoje nada no projeto consome ARKit;
- o mesmo `FacePose` alimenta **os dois** motores (`AvatarScene.setPose` e `PortraitScene.setPose`), o que é um bom
  ponto de extensão: um terceiro motor (VRM/glTF, ou renderizador remoto) só precisa de um adaptador
  `FacePose → influências de blendshape`;
- o limite de 18 parâmetros explica por que algumas expressões do Prompt Mestre (nojo, concentração, desprezo)
  **não** existem: elas exigiriam novos parâmetros (pálpebra inferior, lábio superior levantado, compressão labial
  assimétrica, dilatação de narina) e novos alvos.

### 3.4 Iluminação, câmera e pós-processamento

| Item | Rig 3D | Retrato |
| --- | --- | --- |
| Câmera | `PerspectiveCamera(32°, 4.75 z)` | `OrthographicCamera` + quad escalado por proporção 3:4 |
| Luzes | `HemisphereLight` + 3 `DirectionalLight` (key/fill/rim) | nenhuma (a foto já traz a luz) |
| Tone mapping | `ACESFilmic`, exposição 1.06, saída sRGB | **desligado** (`LinearSRGBColorSpace`, `NoColorSpace` nas texturas, para não alterar a cor do ativo) |
| Sombras | ❌ (`castShadow` nunca usado) | ❌ |
| Pós-processamento | ❌ (sem `EffectComposer`) | ❌ |
| DPR | limitado a 2 | limitado a 2 |

Não há bloom, DOF, SSAO nem antialiasing pós-render — só `antialias: true` no contexto. Para "humanização" isso é
uma boa notícia de custo: **não há orçamento de GPU sendo gasto em efeitos**.

### 3.5 Ciclo de quadro

Um único `requestAnimationFrame` em `AvatarStage` (um por palco montado):

```
dt → AvatarAnimator.update(dt) → engine.setPose(pose) → engine.render()
```

Observação relevante para a Fase 2: **só existe um palco ativo por vez na sala**, mas as telas `Personality`,
`AvatarStudio` e a miniatura da `Library` também montam palcos. Em `Room`, o mesmo avatar aparece no palco e no
log; não há duplicação de canvas.

---

## 4. O que já existe de expressão, voz e lip sync

### 4.1 Motor de expressões — **parcial**

| Requisito do Prompt Mestre | Estado | Evidência |
| --- | --- | --- |
| Piscar natural | ✅ | `AvatarAnimator.advanceBlink`: intervalo 1,9–5,6 s, 14% de piscada dupla, 160 ms de fechamento |
| Movimento independente dos olhos | ⚠️ | sacadas por olhar global (`gazeX/gazeY`) aplicadas aos **dois** olhos juntos; não há convergência/divergência nem deriva independente |
| Direção do olhar | ✅ | sacadas a cada 0,9–3,3 s, suavização 90 ms |
| Sorriso natural | ⚠️ | `smile` único (sorriso simétrico); sem sorriso assimétrico, sem sorriso com dentes |
| Atenção | ✅ | emoção `attention` + inclinação de escuta |
| Surpresa | ✅ | `surprise` (sobrancelha, olho aberto, mandíbula) |
| Dúvida | ✅ | `doubt` (franzido + inclinação + olhar lateral) |
| Tristeza | ✅ | `sad` (canto da boca para baixo, sobrancelha interna) |
| Alegria | ✅ | `happy` (sorriso + squint) |
| Concentração | ❌ | não existe alvo; exigiria novos parâmetros (ver §3.3) |
| Movimentos naturais da cabeça | ✅ | 3 senoides (0,17–0,31 Hz) + nod aleatório |
| Microexpressões | ⚠️ | só nod na escuta e jitter de visema; não há sobressalto/contração breve |
| Expressões durante a escuta | ⚠️ | um único alvo `attention` fixo; sem alternância, sem reação a pausa longa |
| Transições suaves | ✅ | mistura exponencial `1 - exp(-dt/0,22)` |
| Evitar repetição robótica | ⚠️ | há aleatoriedade em piscada/sacada/nod, mas as senoides de cabeça são **periódicas e determinísticas** (mesmo padrão a cada ~20 s) |

**Limite estrutural:** `expressionWeightsFor()` devolve **uma** emoção com peso 1; o misturador
(`computeExpressionPose`) sabe somar várias, mas nada hoje gera mais de uma ao mesmo tempo. Não existe camada de
"expressão + intensidade + duração + sobreposição" — que é exatamente o que o Emotion Engine pede.

### 4.2 Motor de voz — **mínimo (só navegador)**

| Requisito | Estado |
| --- | --- |
| TTS | ⚠️ `BrowserSpeaker` (Web Speech API) — sem seleção de engine, sem cache |
| STT | ⚠️ `BrowserRecognizer` (Web Speech API) — no Chrome usa serviço remoto do navegador |
| Vozes femininas/masculinas | ⚠️ heurística por nome (`female`, `luciana`, `daniel`…) entre as vozes instaladas no SO |
| Tonalidades | ⚠️ `rate` (0,5–1,8) e `pitch` (0,5–1,6) |
| Entonação natural / pausas contextuais | ❌ a Web Speech API não expõe SSML nem prosódia |
| Emoção na fala | ❌ só `pitch/rate` manuais; a emoção da resposta **não** altera a voz hoje |
| Interrupção de áudio | ✅ `cancel()` + barge-in por `onspeechstart` |
| Detecção de silêncio | ❌ não há VAD; o fim de turno vem do `isFinal` do reconhecedor |
| Conversação em tempo real | ❌ turnos explícitos, sem streaming de tokens nem áudio contínuo |
| Arquitetura trocável de provedor | ❌ `BrowserSpeaker`/`BrowserRecognizer` são **classes concretas** usadas direto na `Room`; não há `interface TtsProvider` / `SttProvider` nem registro — ao contrário do que já foi feito para renderizadores (`server/src/renderers.ts`) |

Ou seja: o requisito "trocar provedores de voz sem reconstruir o sistema" **não está atendido** hoje. O padrão para
isso já existe no projeto (registro de renderizadores com `requested`/`effective`), e é o modelo a replicar.

### 4.3 Lip sync — **grafema→visema, não fonema→visema**

- 12 visemas (`A E I O U M F L R S W` + `rest`), mapeados de **letras** (`CHAR_VISEME`), com tratamento de acentos
  pt-BR (`á à â ã ç`). Isso é um bom ponto de partida e hoje produz resultado aceitável para pt-BR.
- A linha do tempo é **estimada por custo de caractere/vogal** (`estimateSpeechDuration`), reancorada nos eventos
  `boundary` da síntese.
- **Não há fonemas nem visemas por fonema.** O Prompt Mestre pede "reconhecimento de fonemas → visemas"; isso só é
  possível com um TTS que exponha fonemas/durações (Piper/espeak-ng, Kokoro/misaki) ou com forced alignment
  (WhisperX/MFA). A Web Speech API **não expõe PCM nem fonemas** — é o bloqueio técnico central da etapa 5.
- **Não há sincronização com o relógio do áudio.** O driver usa `performance.now()` + estimativa. Se a voz real
  falar mais devagar que a estimativa, a boca "termina antes"; o inverso também acontece. Não existe medição de
  desvio (offset) áudio↔visema — e sem PCM não há como medir no navegador.

### 4.4 Emoção

`server/src/orchestrator/emotion.ts` faz heurística determinística por regex (tristeza, dúvida, pergunta,
entusiasmo) e aceita `emotion` estruturada quando o Hermes a envia. **Não há intensidade, duração, prosódia nem
coordenação com gesto/voz.** O `Emotion` tem 6 valores; o Prompt Mestre pede um motor com intensidade e coordenação.

### 4.5 Conversação em tempo real e Hermes

| Requisito | Estado |
| --- | --- |
| Captura de microfone | ✅ `getUserMedia` (teste) + Web Speech |
| Início/fim de fala | ✅ `onspeechstart` / `isFinal` |
| Respostas em streaming | ❌ `stream: false` fixo no payload do Hermes |
| Interrupção/cancelamento | ✅ barge-in + watchdog de 3 s |
| Gerenciamento de turnos | ⚠️ implícito em `busyRef`/`speakingRef`; sem fila, sem "fala pendente" |
| Feedback visual | ✅ pílula de estado + barras + legenda |
| Tratamento de erro de áudio | ✅ mensagens específicas + degradação para lip sync silencioso |
| WebRTC | ❌ apenas declarado como pendente |
| Contrato Hermes | ✅ documentado (`docs/HERMES-CONTRACT.md`), adaptador com Bearer, timeout, tolerância de formato; **sem conexão real validada** |
| Eventos estruturados de fala/emoção/animação | ❌ `ChatResponse` devolve `reply` + `emotion`; não há evento de animação, intensidade ou prosódia |

### 4.6 Multilíngue

`LanguageCode` cobre `pt-BR, en-US, es-ES, fr-FR`; a tela `Idiomas` mede vozes reais do dispositivo. **O mapa
grafema→visema é enviesado para pt-BR** (ex.: `y`→`I`, `h`→`E` muda conforme a ortografia de cada idioma; inglês
precisa de regras muito diferentes). Escala de qualidade hoje: pt-BR > es > fr > en.

### 4.7 Interface de configuração

| Item pedido | Onde está | Estado |
| --- | --- | --- |
| Seleção de voz | `VoiceSettings` | ✅ |
| Seleção de idioma | `VoiceSettings`, `Languages` | ✅ |
| Controle de velocidade | `VoiceSettings` | ✅ (rate + pitch) |
| Intensidade das expressões | `Personality` | ⚠️ existe só `expressivity` global (0–1), não por emoção |
| Personalidade | `Personality` | ✅ (papel, tom, instruções) |
| Teste de voz | `VoiceSettings` | ✅ |
| Teste de expressões | `Personality` | ⚠️ 6 botões, sem intensidade/duração |
| Teste de lip sync | — | ❌ |
| Teste de gestos | — | ❌ (não há gestos) |
| Pré-visualização em tempo real | `AvatarStudio`, `Personality` | ✅ |

---

## 5. Compatibilidade e desempenho — números reais

### 5.1 Custo de CPU por quadro (medido, 200 000 iterações, Node 24, sem GPU)

| Função | Custo médio |
| --- | --- |
| `AvatarAnimator.update(1/60)` (pose completa: piscada, sacada, nod, respiração, expressão, visema, clamp) | **7,1 µs** |
| `warpPoints(pose)` + `mouthOpenAmount` (16 pontos) | **1,6 µs** |
| `estimateSpeechDuration(texto de 60 chars)` | 8,9 µs |
| `buildVisemeTimeline` (mesmo texto, 45 spans) | 16,3 µs |

Conclusão: a lógica de animação é **irrelevante** no orçamento de 16,6 ms (60 fps). Mesmo com um Emotion Engine e
um Gesture Engine 10× mais caros, a CPU do navegador não é o gargalo. **O gargalo é o fragment shader.**

### 5.2 Custo de GPU do retrato (derivado, não medido)

- O shader executa, **por pixel da tela**, um laço de 22 iterações com `exp(-dot(delta,delta)/(r*r))`.
- Em 1920×1080: ~2,07 M pixels → **~45,6 M iterações `exp` por quadro**, ~2,7 G/s a 60 fps.
- Área coberta é o painel 3:4 (não a tela toda), o que reduz o número, mas a ordem de grandeza permanece.
- Memória de textura por avatar: 880×1184×4 B × 3 ≈ **12,5 MB** (sem mipmaps, filtro linear).

Isso é aceitável em GPU integrada moderna, mas é o primeiro lugar a investigar num totem fraco. Alternativas de
otimização já identificadas (não implementadas): baixar de 22 para 12 pontos; pré-calcular pesos numa textura;
rodar o warp só na região facial (scissor/quad menor).

### 5.3 Ativos e carregamento

- 959 kB em retratos (3 por avatar, ~100–143 kB cada), carregados como texturas, sem `decode` progressivo.
- Bundle 197 kB gzip — dominado por React + three. Aceitável para totem em rede local.
- Não há cache de textura entre telas: cada montagem de palco recarrega os 3 JPEG do avatar.

### 5.4 O que **não** foi medido

FPS real, GPU, aquecedamento térmico, áudio e latência ponta a ponta dependem de hardware e de um dispositivo de
áudio. O ambiente desta auditoria é headless. **Não declaro nenhum número de FPS ou de latência.**

---

## 6. Componentes reutilizáveis (aproveitamento obrigatório)

| Componente | Arquivo | Papel na Fase 2 |
| --- | --- | --- |
| `AvatarStage` + `AvatarEngine` | `web/src/avatar/AvatarStage.tsx` | ponto único de entrada do palco; aceita um terceiro motor sem tocar nas telas |
| `AvatarAnimator` | `web/src/avatar/animator.ts` | recebe estado, emoção e visema; é onde entram intensidade, microexpressões e "respiração de escuta" |
| `FacePose` / `computeExpressionPose` / `blendPose` | `web/src/avatar/pose.ts` | camada de controle já testada; base para o Emotion Engine |
| `LipsyncDriver` + `buildVisemeTimeline` | `web/src/voice/lipsync.ts` | troca da fonte de tempo (estimativa → fonemas) sem mudar a interface |
| Registro de renderizadores (`requested`/`effective`) | `server/src/renderers.ts` | **padrão a replicar** para provedores de voz |
| `pipelineOverview()` | `server/src/renderers.ts` | já declara estágios `pending`/`implemented`; é onde a Fase 2 reporta o que é real |
| `Orchestrator` + `HermesOrchestrator` | `server/src/orchestrator/` | entrada do Emotion Engine (contexto/intenção da resposta) |
| `ChatResponse` | `shared/types.ts` | contrato a estender com eventos estruturados de fala/emoção/animação |
| `AvatarConfig.voice/personality` | `shared/types.ts` | onde cabem engine de voz, idioma, intensidades e personalidade |
| `LANGUAGES` + `useVoices` | `shared/types.ts`, `web/src/voice/useVoices.ts` | base multilíngue |

---

## 7. Avaliação dos motores de voz open-source (licença conferida em 06/12/2026)

| Motor | Licença do código | Licença dos pesos/vozes | pt-BR | Veredito para este projeto |
| --- | --- | --- | --- | --- |
| **Kokoro-82M** | repositório sem licença publicada | **Apache-2.0** (model card) | ✅ 1 voz feminina + 2 masculinas; G2P pt-BR via espeak-ng/misaki | **Recomendado** para TTS de servidor: licença permissiva, 82 M de parâmetros, roda em CPU |
| **Piper** | **GPL-3.0** (`piper1-gpl`) | vozes com licença própria; `pt_BR-cadu/faber/jeff` são **CC0** | ✅ 3 vozes oficiais | **Uso permitido com cautela**: GPL-3.0 no código obriga a cumprir a licença do componente (processo separado/CLI, não linkado). Vozes CC0 são seguras |
| **XTTS-v2** | MPL-2.0 (biblioteca) | **Coqui Public Model License 1.0.0 — somente não comercial**, e vale também para o **áudio gerado** | ✅ | ❌ **Bloqueado** para produto comercial. A Coqui encerrou as atividades em 2024, então não há licença comercial a comprar |
| **Whisper** | MIT (openai/whisper e faster-whisper) | MIT | ✅ | **Recomendado** para STT de servidor (confirmar a licença na página oficial antes de integrar) |
| Web Speech API | API do navegador | — | ✅ | Mantido como padrão de zero custo e como *fallback* |

**Fato de projeto que decide a etapa 5:** Piper e Kokoro **fonemizam com espeak-ng**. Isso dá fonemas e é o que
permite visemas por fonema; mas **nenhum dos dois expõe, pela CLI padrão, os tempos por fonema** — é preciso
instrumentar o modelo de duração (Piper VITS) ou alinhar forçado. Ou seja: "fonema→visema sincronizado" é
**factível**, mas é trabalho de integração, não um `npm install`.

---

## 8. Lacunas por bloco do Prompt Mestre

| # | Bloco | Estado hoje | Lacuna principal |
| --- | --- | --- | --- |
| 1 | Auditoria | ✅ este documento | — |
| 2 | Compatibilidade do modelo 3D | ⚠️ não há modelo externo; rig próprio sem blendshapes | decidir se a Fase 2 fica no rig próprio ou adota glTF/VRM (§10, D1) |
| 3 | Facial Expression Engine | ⚠️ ~60% | concentração, assimetria, microexpressões, intensidade, não-periodicidade, olhos independentes |
| 4 | Voice Engine | ⚠️ ~25% | abstração de provedor, TTS de servidor, emoção na fala, pausas, VAD, streaming |
| 5 | Lip Sync Engine | ⚠️ ~40% | fonemas, tempo real de áudio, mandíbula/lábios por fonema, multilíngue |
| 6 | Gesture Engine | ❌ 0% | **o rig não tem braços nem mãos** |
| 7 | Emotion Engine | ⚠️ ~20% | intensidade, duração, coordenação rosto/voz/corpo, contrato de eventos |
| 8 | Conversação em tempo real | ⚠️ ~55% | streaming, VAD, turnos explícitos, WebRTC |
| 9 | Multilíngue | ⚠️ ~40% | visemas por idioma, vozes por idioma, preparação de Libras |
| 10 | Integração Hermes | ⚠️ ~50% | conexão real inexistente; eventos estruturados de emoção/animação não existem |
| 11 | Interface de configuração | ⚠️ ~45% | testes de lip sync/gesto, intensidade por emoção, seleção de engine |
| 12 | Validação | ⚠️ 77 testes unitários | zero teste de áudio, latência, sincronia, estabilidade longa, totem |

---

## 9. Riscos técnicos identificados (com impacto)

| Risco | Impacto | Mitigação proposta |
| --- | --- | --- |
| **Web Speech API não expõe PCM nem fonemas** | lip sync fonêmico e medição de sincronia são impossíveis só no navegador | TTS de servidor (Kokoro/Piper) devolvendo áudio **e** fonemas/durações; navegador toca o áudio via `AudioBufferSourceNode` e recebe a timeline |
| **Rig sem braços/mãos** | Gesture Engine não tem onde atuar | decisão D1 abaixo |
| XTTS bloqueado comercialmente | perda da opção de clonagem de voz | Kokoro (Apache-2.0) como padrão; clonagem fica fora de escopo |
| Piper GPL-3.0 | obrigações de licença se o código for embarcado | usar como processo separado (CLI/serviço) ou preterir em favor do Kokoro |
| Shader de 22 pontos por pixel | queda de FPS em GPU fraca de totem | medir `renderer.info`/FPS no totem; reduzir pontos ou restringir a região |
| Senoides de cabeça periódicas | sensação robótica em sessões longas | ruído 1D (Perlin) + envelope por estado no animator |
| Hermes não configurado | Emotion Engine não pode ser validado ponta a ponta | contrato de eventos + modo local determinístico que também emite eventos, sem se passar por Hermes |
| Nenhum dispositivo de áudio no ambiente | não posso declarar qualidade de áudio/latência | declarar explicitamente e entregar medidor visível na UI para o usuário rodar no totem |

---

## 10. Decisões necessárias **antes** de codificar

**D1 — Corpo para o Gesture Engine.** O rig atual termina no tronco.
- (a) **Estender o rig procedural** com ombros, braços e mãos (malhas + juntas próprias). Sem licença de terceiros,
  mesmo motor, mas exige modelagem por código e novos parâmetros de pose (~2–3 dias de trabalho).
- (b) **Adotar um avatar glTF/VRM** com rig humanoide e blendshapes ARKit, de licença compatível. Dá gestos e
  expressões ricas de imediato, mas introduz ativo de terceiros (o projeto exige ativos próprios) e um segundo
  motor a manter.
- (c) **Gestos sem mãos**: apenas ombros, tronco, cabeça e respiração. Honesto e barato, mas não cumpre "movimento
  natural das mãos".

Recomendação: **(a) com escopo enxuto** — ombros + braços + mãos de 5 dedos simplificados, animados por parâmetros
de pose (não por captura), mantendo tudo próprio.

**Decisão (06/12/2026): (a)** — estender o rig procedural. Trade-off aceito: ~2–3 dias de modelagem por código e novos parâmetros de pose, em troca de manter o motor próprio e sem ativo de terceiros.

**D2 — Fonte de fonemas para o lip sync.** 
- (a) **Kokoro no servidor** devolvendo áudio + timeline de fonemas (instrumentando o G2P/durations). Melhor
  qualidade de sincronia e habilita emoção na fala, mas exige serviço Python/ONNX e infraestrutura de áudio.
- (b) **Manter grafema→visema** e melhorar só a reancoragem e o multilíngue. Barato, sem nova infraestrutura, mas
  não cumpre "fonemas" do §5 do Prompt Mestre.

Recomendação: (a) como caminho principal, mantendo (b) como *fallback* explícito.

**Decisão (06/12/2026): (a)** — Kokoro no servidor devolvendo áudio + timeline de fonemas, com Piper como fallback explícito. Trade-off aceito: exige serviço Python/ONNX e instrumentação das durações (nenhum dos dois expõe tempos por fonema pela API padrão); Kokoro RTF ~0,8–1,0 em 2 vCPUs (limite), Piper RTF ~0,1 (folga). (b) permanece como fallback quando o provedor não expuser fonemas.

**D3 — Autorização para tocar o código.** A Fase 2 vai alterar `shared/types.ts` (contratos), `AvatarConfig`
(persistência), a `Room` e o servidor. Sem isso não há evolução possível. Nada será publicado em produção.

**Decisão (06/12/2026): autorizado.** Alterações podem tocar contratos, persistência, Room e servidor, sem publicação em produção.

---

## 11. Plano de execução proposto (revisado após a auditoria)

| Etapa | Entrega | Critério de aceite verificável |
| --- | --- | --- |
| 1. Auditoria | este documento | ✅ concluída |
| 2. Compatibilidade do rig | corpo (D1), parâmetros novos de pose, contrato `GesturePose`, adaptador `FacePose`→motor | `npm run typecheck` + testes de pose; palco renderiza sem regressão |
| 3. Facial Expression Engine | intensidade, duração, sobreposição, microexpressões, olhos independentes, ruído não periódico, expressões de escuta | testes unitários de mistura/intensidade/clamp; demonstração em `Personality` |
| 4. Voice Engine | `TtsProvider`/`SttProvider` + registro `requested`/`effective` (mesmo padrão dos renderizadores), Web Speech como provedor padrão, Kokoro como segundo provedor no servidor | testes do registro; rota `/api/voice`; troca de provedor sem tocar na UI |
| 5. Lip Sync Engine | visemas por fonema com timeline do provedor; fallback grafema; offset áudio↔visema mensurável | teste de timeline; medição de offset publicada (não estimada) |
| 6. Gesture Engine | estados de gesto, fila sem conflito, gestos por emoção | teste de máquina de estados; palco demonstrando |
| 7. Emotion Engine | contexto/intenção → emoção + intensidade + prosódia + gesto + duração; sem inferir estado do usuário pela aparência | testes de mapeamento; contrato em `shared/types.ts` |
| 8. Integração Hermes | eventos estruturados no contrato; conexão real só se credenciais existirem | teste HTTP contra stand-in (como já existe) + recusa explícita sem credenciais |
| 9. Interface | seleção de engine/voz/idioma, intensidade, testes de voz/expressão/lip sync/gesto | telas reais; nenhum botão que não faça o que diz |
| 10. Validação | testes de latência/sincronia/estabilidade que rodam **neste** ambiente + medidor para o totem | relatório com números medidos e o que não foi possível medir |

---

## 12. Conclusão do diagnóstico

A base é sólida e **aproveitável sem reconstrução**: o palco já abstrai o motor, a pose facial já é uma camada de
controle testável, o lip sync já tem timeline e reancoragem, e o projeto já tem o padrão certo de "provedor
plugável" no registro de renderizadores.

O que a Fase 2 realmente exige, em ordem de custo:

1. **Um corpo** para os gestos existirem (hoje não existe) — D1.
2. **Uma fonte de fonemas** com tempo real de áudio (hoje a Web Speech API não fornece) — D2.
3. **Abstração de provedores de voz** (hoje são classes concretas).
4. **Emoção com intensidade e coordenação** (hoje é uma etiqueta de 6 valores).
5. **Streaming/turnos** e, por fim, o contrato de eventos do Hermes.

Nada disso exige GPU NVIDIA, modelo de terceiros ou reescrita do que existe — desde que D1 e D2 sejam decididas.

```chart
{
  "type": "bar",
  "title": "Chart title",
  "x": "label",
  "series": [
    {
      "key": "value",
      "label": "Value"
    }
  ],
  "data": [
    {
      "label": "A",
      "value": 3
    },
    {
      "label": "B",
      "value": 5
    },
    {
      "label": "C",
      "value": 4
    }
  ]
}
```
