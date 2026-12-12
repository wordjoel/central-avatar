# AUDITORIA TÉCNICA — Central ON Avatar (IA Estúdio)

> Fase 1 do Prompt Mestre. Auditoria read-only do repositório
> `D:\projetos\central avatar\central-avatar` (https://github.com/wordjoel/central-avatar.git)
> cruzada com a lista de referência de 260 projetos (1–260) fornecida pelo usuário.
> **Nenhuma funcionalidade nova foi implementada nesta fase.** Os engines criados por
> sessões anteriores fora do repositório estão registrados como achado (item 6).

Data: 2026-12-12 · Branch auditada: `main` @ `a95c5af` · Testes: **77/77 passando** · Typecheck: **OK** (web + server)

---

## 1. Inventário do repositório

### 1.1 Estrutura atual (58 arquivos de código indexados)

```
central-avatar/
├── api/index.ts                 # ⚠️ entry serverless DUPLICADO e divergente (ver §4)
├── web/                         # Vite root — React 18 + TS
│   ├── index.html, src/
│   │   ├── avatar/              # pose, animator, expression, scene (rig 3D),
│   │   │                        # AvatarPortrait, AvatarStage,
│   │   │                        # portrait/ (PortraitScene + warp WebGL)
│   │   ├── screens/             # Room, AvatarStudio, Dashboard, Library,
│   │   │                        # Personality, VoiceSettings, Languages,
│   │   │                        # History, Admin, Integrations
│   │   ├── api/client.ts        # cliente HTTP tipado
│   │   ├── state/               # AppState (context), NavContext
│   │   └── ui/controls.tsx      # Button, Card, Slider, SelectField...
│   └── public/portraits/        # 9 imagens calibradas (3 trios) + 9 duplicatas untracked ⚠️
├── server/src/                  # Express 4 + tsx (Node ≥20)
│   ├── app.ts config.ts store.ts (JSON file) routes.ts renderers.ts
│   ├── avatar-schema.ts memory.ts
│   ├── orchestrator/            # hermes.ts (HTTP), local.ts (fallback), emotion.ts, types.ts
│   └── tools/registry.ts        # ferramentas internas do orquestrador local
├── shared/                      # tipos e dados compartilhados web↔server
│   ├── types.ts portraits.ts render-profiles.ts
├── scripts/voice-benchmark/     # benchmarks Python: Kokoro, Moss, Piper, Qwen (TTS)
├── tests/                       # 9 arquivos Vitest — 77 testes
├── docs/ (9 arquivos)           # ARCHITECTURE, PHOTOREAL-AVATAR, RENDERER-ADAPTERS,
│                                # HERMES-CONTRACT, DEPENDENCIES, TESTING, etc.
├── vercel.json  vite.config.ts  tsconfig.json  tsconfig.server.json  vitest.config.ts
└── README.md
```

### 1.2 Dependências (`package.json` — nome interno `central-on-avatar` v0.1.0)

| Runtime | Versão | Uso |
|---|---|---|
| express, cors, dotenv | ^4.19 / ^2.8 / ^16 | API HTTP |
| react, react-dom | ^18.3 | Frontend |
| three | ^0.169 | Rig 3D paramétrico (`scene.ts`) |

Dev: vite ^5.4, @vitejs/plugin-react, typescript ^5.6, vitest ^2.1, tsx, concurrently, @types/*.

**Não há** `requirements.txt`/`pyproject.toml` na raiz — Python existe só em
`scripts/voice-benchmark/` (Kokoro/Moss/Piper/Qwen), sem dependências declaradas.
**Não há** `.env.example`, `Dockerfile`, `docker-compose.yml`, Redis ou fila.

Scripts: `dev` (api+web), `dev:api` (tsx watch), `dev:web` (vite :3000, proxy `/api` → :8787),
`build` (typecheck + vite build), `start` (tsx server), `test` (vitest).

### 1.3 Backend × Frontend

- Vite (web, porta 3000) faz proxy de `/api` para o Express (porta 8787) em dev.
- Em produção local, o Express serve `dist/` estaticamente a partir de `server/src/app.ts`.
- Em produção Vercel, `vercel.json` roteia `/api/*` para `api/index.ts` — **que NÃO usa
  `server/src/app.ts`** (ver §4, falha nº 1).
- O cliente (`web/src/api/client.ts`) consome CRUD de avatares/conversas, `/chat`,
  `/renderers`, `/pipeline`, `/runtime`, `/provider`, `/languages`, `/admin/*`.

---

## 2. Engenharia reversa funcional — o que é real, simulado ou ausente

### 2.1 Fluxo de imagem atual (real, já funciona)

```
retrato.jpg + variantes open/closed (pixel-alinhadas, geradas para o projeto)
  → PortraitScene (WebGL) carrega textura + calibração manual (âncoras 0..1)
  → warp.ts deforma boca/olhos/sobrancelhas na GPU por pose (FacePose)
  → animator.ts: piscar, gaze, head bob, emoção, visemas com timing
  → AvatarStage expõe setConversationState / setSpeech / react(emotion)
```

Presets calibrados em `shared/portraits.ts`: **kenji** (clinical), **íris** (copper),
**naia** (noir) — cada um com `src`, `open`, `closed`, `aspect` e calibração medida
da diferença entre variantes (procedimento em `docs/PHOTOREAL-AVATAR.md`).

Fallback real: rig 3D paramétrico em Three.js (`scene.ts`) quando não há retrato.

### 2.2 Fluxo de conversa atual (real, com limites)

```
usuário fala → Web Speech API (STT, Chromium) ─┐
usuário digita ─────────────────────────────────┴→ POST /api/chat
  → orchestrator: Hermes HTTP (se HERMES_BASE_URL) ou fallback local determinístico
  → memória (fatos extraídos + histórico resumido) injeta contexto no prompt
  → resposta texto → Web Speech API (TTS) com boundary events
  → visemas derivados do TEXTO (lipsync.test.ts), reancorados pelos boundary do TTS
  → barge-in no cliente (<800 ms p/ voltar a Aguardando)
```

### 2.3 Matriz de funcionalidades

| Recurso | Estado | Evidência |
|---|---|---|
| Retrato fotorreal 2D com warp GPU (boca/olhos/sobrancelha) | ✅ Implementado | `portrait/warp.ts`, `PortraitScene.ts`, testes `portrait-warp` |
| Rig 3D paramétrico (Three.js) | ✅ Implementado | `scene.ts`, `AvatarPortrait.tsx` |
| Pose/expressão procedural (blink, gaze, bob, emoção) | ✅ Implementado | `pose.ts`, `animator.ts`, `expression.ts` |
| Lip sync por texto → visemas | ✅ Implementado | `lipsync.test.ts` (sem análise de áudio) |
| STT/TTS via Web Speech API | ✅ Implementado | `Room.tsx`, `VoiceSettings.tsx` (só Chromium) |
| CRUD avatares + conversas, persistência JSON | ✅ Implementado | `server/src/routes.ts`, `store.ts` |
| Orquestrador Hermes HTTP + fallback local | ✅ Implementado | `orchestrator/hermes.ts`, `local.ts` |
| Memória conversacional (fatos + contexto) | ✅ Implementado | `memory.ts`, `memory.test.ts` |
| Registro honesto de renderizadores (client-warp/mock/remote) | ✅ Implementado | `renderers.ts` — `remote` = `connected:false` com motivo |
| Perfis de modelo com licença auditada (Wav2Lip/MuseTalk/LivePortrait/FasterLivePortrait) | ✅ Documentado | `shared/render-profiles.ts` (`integrated: false` explícito) |
| Avatar Studio (UI de criação/edição de aparência e personalidade) | ✅ Implementado | `screens/AvatarStudio.tsx` |
| Benchmarks de TTS (Kokoro/Moss/Piper/Qwen) | 🧪 Scripts | `scripts/voice-benchmark/*.py` (fora do produto) |
| Geração de imagem (FLUX) / endpoint `/api/generate` | ❌ Ausente | — |
| Animação por IA (FasterLivePortrait/MuseTalk/Wav2Lip) / `/api/animate` | ❌ Ausente | só perfis documentados |
| OCR (`/api/vision/ocr`), reconhecimento de objetos | ❌ Ausente | — |
| Reconstrução 3D (`img2threejs`) | ❌ Ausente | — |
| Whisper local/API, Voice Isolator (limpeza de áudio) | ❌ Ausente | STT é só Web Speech API |
| Servidor MCP + tools (`generate_avatar`, `adjust_face`, …) | ❌ Ausente | existe apenas `server/src/tools/registry.ts` interno |
| Agentes especializados (Gerador/Editor/Animator/Visão) | ❌ Ausente | orquestrador único Hermes/local |
| Streaming SSE/WebRTC, fila Redis, docker-compose | ❌ Ausente | `pipelineOverview` marca transport como `pending` |

**Não há simulação silenciosa no servidor principal**: `renderers.ts` e a tela
Integrations declaram explicitamente o que está conectado ou não — padrão a manter.

---

## 3. Os avatares de referência (Downloads\avatares) já estão no projeto

Verificação por hash MD5 (2026-12-12): os 9 arquivos de
`C:\Users\wordi\Downloads\avatares` são **byte a byte idênticos** aos 3 trios
calibrados que já vivem em `web/public/portraits/`:

| Arquivo em Downloads | Arquivo no projeto (preset) |
|---|---|
| `photorealistic-studio-portrait-of-an-original.jpg` | `clinical.jpg` (kenji) |
| `keep-this-exact-photograph-identical-same (2).jpg` | `clinical-open.jpg` |
| `keep-this-exact-photograph-identical-same (3).jpg` | `clinical-closed.jpg` |
| `photorealistic-beauty-portrait-of-an-original.jpg` | `copper.jpg` (íris) |
| `keep-this-exact-photograph-identical-same.jpg` | `copper-open.jpg` |
| `keep-this-exact-photograph-identical-same (1).jpg` | `copper-closed.jpg` |
| `photorealistic-studio-portrait-of-an-original (1).jpg` | `noir.jpg` (naia) |
| `keep-this-exact-photograph-identical-same (4).jpg` | `noir-open.jpg` |
| `keep-this-exact-photograph-identical-same (5).jpg` | `noir-closed.jpg` |

**Conclusão**: os avatares enviados como inspiração/modelo **já foram incorporados**
como os retratos-base dos 3 presets. As cópias com nomes genéricos (espaços/parênteses)
estão como arquivos _untracked duplicados_ em `web/public/portraits/` — devem ser
removidos na limpeza da Fase 2 (não referenciadas por nenhum preset; URLs inválidas).

Novos avatares futuros exigirão o mesmo procedimento: trio `base + open + closed`
pixel-alinhado + calibração — sem isso o warp não tem como deformar. Automação
dessa calibração (landmarks) entra na Fase 3 via serviço de visão.

---

## 4. Pontos de falha e ineficiência (ordenados por severidade)

1. **`api/index.ts` duplicado e divergente (crítico).** O entry serverless da Vercel
   reimplementa stubs: `/avatars` retorna ids/nomes fixos com arquivos inexistentes
   (`/portraits/kenji.jpg`), `/conversations` retorna `[]` sempre, sem persistência,
   sem memory/orchestrator/renderers. É **dead code conflitante** com
   `server/src/{app,routes}.ts` e está fora do typecheck (`tsconfig*.json` não o inclui),
   por isso o erro de import só apareceu em runtime (500 em produção, corrigido em
   `a95c5af`). Correção: `api/index.ts` deve importar `createApp()` de `server/src/app.ts`.
2. **Duplicatas untracked em `web/public/portraits/`** (9 arquivos, nomes com espaços
   e parênteses). Peso morto no deploy; risco de URL quebrada se referenciados.
3. **Artefato `server.out` na raiz** (log untracked) — adicionar ao `.gitignore`.
4. **Sem `.env.example`**: variáveis (`HERMES_*`, `AVATAR_RENDERER*`, `DATA_DIR`,
   `ADMIN_TOKEN`, `RATE_LIMIT_*`, `CORS_ORIGIN`) só existem espalhadas no código/vercel.json.
5. **Persistência em arquivo JSON** (`store.ts`): ok para MVP single-instance, mas
   incompatível com serverless persistence real (Vercel usa `/tmp/data` — efêmero) e
   sem locking/concorrência. Gargalo nº 1 ao escalar.
6. **Engines órfãos fora do repo (sessões anteriores).** Agentes autônomos criaram
   `C:\Users\wordi\central-on-avatar\` com `facialExpressionEngine.ts`,
   `lipSyncEngine.ts`, `emotionEngine.ts`, `voiceIntegration.ts`, `avatarController.ts`
   — **não estão no repositório nem integrados**; duplicam responsabilidades de
   `pose.ts`/`animator.ts`/`expression.ts`. Não importar sem revisão; tratar como
   rascunho arquivável (ver §6).
7. **STT/TTS só Web Speech API**: indisponível fora do Chromium, sem Whisper local,
   sem isolamento de ruído (VAD/voice-isolator) → barge-in e escuta sofrem em ambiente ruidoso.
8. **Lip sync textual**: visemas vêm do texto, não do áudio — dessincroniza com
   provedores externos de TTS e não cobre fala de terceiros/áudio gravado.
9. **Sem streaming**: resposta do LLM chega completa (HTTP req/res); latência percebida
   alta. `pipelineOverview` já declara `transport: pending`.
10. **Sem fila, GPU ou serviços de IA**: geração/animação pesada (FLUX/MuseTalk) não
    pode rodar no Express atual nem na Vercel — exige serviço separado (Fase 3).
11. **Benchmarks Python sem ambiente declarada**: `scripts/voice-benchmark/` não tem
    requirements; resultados não alimentam o produto.

### Performance (estado atual)
Renderização é 100% no cliente (warp WebGL barato, sem inferência) — gargalo atual é
latência de rede/LLM e carregamento das texturas. Não há medição de FPS/memória no
produto (só nos benchmarks de TTS offline).

---

## 5. Triagem da lista de 260 referências — o que é útil aqui

Critérios: encaixe na arquitetura (client-warp + renderer `remote` já previstos),
licença para uso comercial, custo de integração, risco. Itens marcados com o número
da lista do usuário.

### 5.1 Útil direto (adotar/integrar na Fase 3–4)

| Item | Projeto | Uso no IA Estúdio |
|---|---|---|
| 19 | NousResearch/hermes-agent | Já é o orquestrador (`orchestrator/hermes.ts`) — manter |
| 247 | warmshao/FasterLivePortrait | Motor de animação prioritário (perfil já auditado); roda como serviço `remote` via `AVATAR_RENDERER_URL` |
| 246 | TMElyralab/MuseTalk | Lip sync prioritário (perfil já auditado; auditar cadeia de licenças antes de comercializar) |
| 129 | RapidAI/RapidOCR | Pipeline `/api/vision/ocr` (leve, ONNX) |
| 109 | openai/whisper | STT local/API substituindo Web Speech API |
| 187 | inworld/voice-isolator | Limpeza de áudio pré-STT (microfone ruidoso) |
| 241 | black-forest-labs/flux | Serviço de geração `/api/generate` — ⚠️ pesos FLUX.1 [dev] não-comerciais; usar API/variante licenciada |
| 49 | Get-Concord-AI/concord-mcp | Referência de implementação MCP (Fase 4), após revisão de licença |
| 48 | evoiz/Agentic-Design-Patterns | Padrões para Agent_Gerador/Editor/Animator/Visao |
| 212 | img2threejs/img2threejs | Módulo experimental de reconstrução 3D |
| 60 | ollama/ollama | Fallback LLM local (substituir/aumentar `local.ts`) |
| 31 | agentmemory/agentmemory | Referência/reuso para `memory` (RAG leve) |
| 47 | Open-LLM-VTuber/Open-LLM-VTuber | Referência de pipeline ao vivo (STT→LLM→TTS→avatar) p/ streaming |

### 5.2 Útil com avaliação (Fase 2/3 decide com protótipo)

| Item | Projeto | Nota |
|---|---|---|
| 245 | Rudrabha/Wav2Lip | Só pesquisa — licença **proíbe uso comercial** (já documentado em `render-profiles.ts`) |
| 161 | yakhyo/uniface | Landmarks faciais → automação da calibração de novos retratos |
| 174 | NiazMorshed2007/reanimate · 248 FlashTalk | Animação alternativa; comparar com FasterLivePortrait |
| 253 | NVlabs/SANA | Geração de imagem eficiente; alternativa ao FLUX (licença dos pesos a conferir) |
| 124 | Zyphra/ZONOS3-Mini | TTS/voice cloning; conferir licença e latência vs Kokoro já benchmarkado |
| 126 | MinerU | OCR de documentos pesados; RapidOCR é mais simples para o caso de uso |
| 128 | RAG-Anything/RAG-Anything | Memória/RAG de documentos do avatar (Fase posterior) |
| 139 | janhq/jan · 140 OpenJarvis | Runtimes LLM locais alternativos ao Ollama |
| 117/118/120 | awesome-mcp-servers · mcp-compass · mcphub | Descoberta de MCPs nas Fases 4+ (não dependência de runtime) |
| 141 (=154) | Codebase-Memory-MCP · 214 Graphify · 221 Codegraph | Ferramentas de **desenvolvimento/auditoria**, não do produto |
| 27 | Anil-matcha/Open-Generative-AI | Referência de UI de estúdio generativo |
| 156 | nexu-io/open-design · 208 openmotion · 185 Remotion · 184 hyperframes | UI/motion/video — só se o Estúdio gerar vídeo editável |

### 5.3 Somente desenvolvimento (não entram no produto)

Números 2–18, 20–26, 28–30, 32–46, 50–55 (OpenHands, claude-code, Cline, Aider,
Continue, browser-use, opencode etc.) e 222–239: agentes/IDEs de codificação.
Úteis para **operar** este repo (vários já são o ambiente atual), mas não são
dependência nem arquitetura do IA Estúdio. Duplicatas na lista: OpenHands (1=222),
Cline (14=230), opencode (43=231), Codebase-Memory (141=154), trycarlos (104=110=258),
nfse (111=256), Free-My-TV (180=255), laya-coreml/mizorewww (138=152), OpenJarvis (140=153).

### 5.4 Descartar para este produto

- **Segurança ofensiva/OSINT/pirataria**: 39, 59 (uso em produto), 86–88, 95, 112,
  149, 177, 183, 195, 206, 216, 249 — fora do escopo; risco legal.
- **Face-swap**: 162 Deep-Live-Cam — não adotar no núcleo (consentimento/licença);
  no máximo referência técnica de landmarks, com política de uso documentada.
- **Entradas inválidas/duplicadas**: 112 (URL quebrada), 228–229 (sites, não repos),
  191 (página web), 260 (aitmpl.com), 244 (sora, produto fechado), 242/243 (Seedance/Kling,
  APIs fechadas — só como provedores remotos futuros, se houver contrato).
- **157 meta/astryx**: verificar antes de citar — é design system, não “laboratório de
  realismo” de pele/upscale; não encaixa na Fase 2 sem justificativa adicional.
- Infra genérica (56–58, 63–85, 89–108, 115–125 etc.): considerar apenas peças
  pontuais já listadas em 5.1/5.2 (Ollama, Whisper, FFmpeg p/ transcoding se necessário).

---

## 6. Achado lateral — scaffold órfão em C:\Users\wordi\central-on-avatar

Sessões de agentes anteriores escreveram engines nesse diretório (fora do repo git):
`facialExpressionEngine.ts`, `lipSyncEngine.ts`, `emotionEngine.ts`,
`voiceIntegration.ts`, `avatarController.ts`, `shared/types/{emotion,voice}.ts` +
docs. **Não estão integrados, não foram testados contra o repo e duplicam**
`pose.ts`/`animator.ts`/`expression.ts`/`orchestrator/emotion.ts` já existentes e testados.

Plano: **não copiar**. Na Fase 2, fazer diff função a função e reaproveitar apenas
conceitos ausentes (ex.: visualizador PAD da emoção), reimplementados dentro do repo.

---

## 7. Plano de refatoração (Fases 2–4) — aguardando aprovação

### Manter (não tocar na essência)
- `web/src/avatar/portrait/` (warp WebGL) + `animator.ts`/`pose.ts` — motor atual, barato e testado.
- `server/src/{routes,store,memory}.ts`, `orchestrator/` (Hermes+local), `tools/registry.ts`.
- `server/src/renderers.ts` como **fronteira**: novo serviço de IA entra como `remote`.
- `shared/portraits.ts` (trios calibrados) e `shared/render-profiles.ts` (licenças).

### Refatorar primeiro (Fase 2 — saneamento, baixo risco)
1. `api/index.ts` → importar `createApp()` de `server/src/app.ts`; incluir no typecheck.
2. Remover as 9 duplicatas untracked de `web/public/portraits/`; `.gitignore`: `server.out`, `data/`.
3. Criar `.env.example` (todas as variáveis de `config.ts`/`vercel.json`).
4. Mover benchmarks Python para `scripts/voice-benchmark/` com `requirements.txt` próprio (já estão lá; só declarar deps).
5. Persistência: avaliar Turso/SQLite (substitui JSON file) antes de qualquer escala serverless.

### Descartar
- Stubs de `api/index.ts` (substituídos pelo item 1); scaffold órfão de
  `C:\Users\wordi\central-on-avatar` (após diff/conceitos); duplicatas de retratos.

### Construir (Fase 3 — serviços modulares, cada um desligável sem derrubar o resto)
Estrutura alvo **sem reescrever o repo**: manter `web/` e `server/` atuais e adicionar
`services/{generation,animation,vision,audio}` como processos separados atrás do
contrato `remote` já existente (`docs/RENDERER-ADAPTERS.md`):

- `services/generation` — FLUX (API ou variante licenciada): `POST /api/generate {prompt, reference}`
- `services/animation` — FasterLivePortrait (áudio→frames) + MuseTalk (lip sync):
  `POST /api/animate {avatar_id, audio}` → fila; Wav2Lip só como referência de pesquisa.
- `services/vision` — RapidOCR: `POST /api/vision/ocr`; landmarks p/ calibrar novos trios.
- `services/audio` — Whisper (STT) + Voice Isolator (pré-processamento); TTS por provedor configurável.
- UI "IA Estúdio": evoluir `AvatarStudio.tsx` (preview central + painel de propriedades +
  sliders faciais ligados à API; mock apenas onde o motor 3D ainda não existir — sinalizado na UI).
- `docker-compose.yml` sobe web+api+serviços presentes; cada serviço é opcional
  (sistema funciona só com `client-warp` + Hermes/local, como hoje).

### Construir (Fase 4 — MCP e agentes)
- `mcp/server` expondo `generate_avatar`, `adjust_face`, `apply_animation`, `read_object`
  sobre as APIs da Fase 3 (referência: concord-mcp; padrões: Agentic-Design-Patterns).
- Agentes finos sobre o MCP: Gerador, Editor, Animator, Visão + Orquestrador que
  encadeia chamadas (teste: “concierge de farmácia… diga ‘Bem-vindo’”).
- Testes: unitários com mock de provedor + integração MCP (ordem de chamadas) —
  mesmo padrão dos 77 testes atuais (`renderers.test.ts` já testa `remote` desconectado).

### Regras para as próximas fases
- Nenhum modelo com licença não-comercial (Wav2Lip, pesos FLUX.1-dev, InsightFace)
  entra no caminho comercial sem substituição/auditoria registrada em `render-profiles.ts`.
- Nada simulado silenciosamente: todo estágio novo nasce com estado honesto
  (`implemented`/`pending`/motivo), como já fazem `renderers.ts`/`pipelineOverview`.
- Testes Vitest verdes e typecheck limpo antes de cada merge de fase.

---

**Fim da Fase 1.** Próximo passo sugerido: aprovar o saneamento da Fase 2
(itens 1–4) para então iniciar a Fase 3.
