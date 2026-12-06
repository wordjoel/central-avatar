# Renderizadores de avatar e pipeline

Este documento registra **o que foi extraído** do projeto de referência
[`datascale-ai/opentalking`](https://github.com/datascale-ai/opentalking) (Apache-2.0) e **como isso entrou** no
Central ON Avatar. Nenhuma linha de código foi copiada: o que foi adotado é a *fronteira de arquitetura*.

## O que o projeto de referência faz

Lido na documentação oficial (`docs/en/docs/architecture.md`, `model-adapter.md`, `render-pipeline.md`):

| Conceito | Como funciona lá |
| --- | --- |
| Pipeline | STT → LLM (streaming) → splitter de frases → TTS → decode PCM → adapter de síntese → empacotamento AV → WebRTC |
| Sessão | `POST /sessions` (avatar, modelo) → negociação WebRTC → `POST /sessions/{id}/speak` → `POST /…/interrupt` |
| Barramento | um canal por sessão + canal de controle; Redis pub/sub ou in-memory no modo unificado |
| Eventos | `session.created`, `speak`, `cancel`, `transcript`, `llm`, `tts`, `frame`, `error` |
| Adaptadores | protocolo `ModelAdapter`: `load_model`, `load_avatar`, `warmup`, `extract_features`, `infer`, `compose_frame`, `idle_frame` |
| Backends | `mock` (sempre conectado), `local` (adapter in-process), `direct_ws` (um serviço por WebSocket), `omnirt` (inferência remota pesada) |
| Disponibilidade | resolver por modelo; se o backend escolhido não existe, `connected=false` com motivo — **sem fallback silencioso** |
| Fora de escopo lá | pesos/modelos, agendamento de GPU, hospedagem de LLM/TTS, autenticação, TURN |

## O que foi adotado aqui

### 1. Fronteira de renderizador (implementado)

`server/src/renderers.ts` mantém um registro com o mesmo desenho de disponibilidade:

| id | backend | executa | conectado |
| --- | --- | --- | --- |
| `client-warp` | `client` | navegador | sempre (é o motor do palco fotorrealista) |
| `mock` | `mock` | servidor | sempre — não gera vídeo, serve para validar sessão/CI |
| `remote` | `remote` | serviço externo | só com `AVATAR_RENDERER_URL`; senão `connected=false` + motivo |

Regras herdadas do projeto de referência:

- o pipeline escolhe por **id + ambiente**, não por `if` espalhado no código;
- backend pedido e não disponível **não** cai em silêncio: `requested` e `effective` vêm separados, com o motivo;
- id inexistente é reportado (`effective: mock` + detalhe), em vez de quebrar a API.

Endpoints novos (documentados, sem invenção):

```
GET /api/renderers  → { requested, effective, renderers[], detail }
GET /api/pipeline   → { stages[], events[], interruption, detail }
```

`GET /api/runtime` passou a incluir `renderer: { requested, effective, connected, detail }`.
A tela **Integrações** mostra os três backends, onde cada um executa e qual está ativo.

### 2. Descritor de pipeline (implementado)

`pipelineOverview()` descreve os cinco estágios reais deste MVP:

| Estágio | Onde | Implementação atual | Estado |
| --- | --- | --- | --- |
| `stt` | navegador | Web Speech API (Chromium, pt-BR) | implementado |
| `llm` | servidor | Hermes por HTTP ou respondedor local | implementado |
| `tts` | navegador | vozes do dispositivo | implementado |
| `render` | navegador/serviço | renderizador resolvido | implementado (client-warp) |
| `transport` | navegador | HTTP requisição/resposta | **pendente** (SSE/WebRTC) |

Os eventos do projeto de referência foram adotados como vocabulário, com o estado honesto de cada um:
`transcript` e `error` implementados; `llm`, `tts` e `frame` ainda não existem aqui (a resposta chega completa e a
renderização é no cliente).

### 3. Barge-in (já existia, agora documentado no mesmo vocabulário)

O projeto de referência define interrupção como cancelamento propagado por estágio. Aqui o barge-in já corta a
síntese, zera visemas e devolve o palco a `Aguardando` em menos de 800 ms — só que inteiramente no cliente.

## O que **não** foi adotado (e por quê)

| Item | Motivo |
| --- | --- |
| FastAPI + worker Python + Redis | O MVP é TypeScript de ponta a ponta e roda em um processo; adicionar barramento e worker agora só criaria peças sem uso. |
| WebRTC / `aiortc` | Exige infraestrutura de sinalização e TURN. Continua como próxima etapa, com LiveKit ou similar. |
| Streaming de tokens e TTS por frase | Muda o contrato do `Orchestrator` e o cliente; é a evolução natural, não um ajuste. |
| `ModelAdapter` em Python e pesos (Wav2Lip, MuseTalk, FasterLivePortrait, FlashTalk) | Exigem GPU e licenças próprias. **Nenhum modelo/peso é empacotado neste repositório.** |
| Backend `omnirt` | Específico daquele projeto; aqui o equivalente é `remote`, com contrato próprio. |

## Contrato esperado do serviço remoto

O Central ON **não chama** esse serviço hoje: ele apenas o declara. Quando existir, o serviço deve expor algo como

> Nota de simplificação (Fase 2): enquanto não existir cliente remoto, `AVATAR_RENDERER_TOKEN` e `AVATAR_RENDERER_TIMEOUT_MS`
> não são lidos pelo servidor. Eles voltam a fazer parte da configuração quando o adapter HTTP remoto for implementado.
(proposta, a ser fechada com o fornecedor antes de implementar — não é um endpoint presumido):

```
POST {AVATAR_RENDERER_URL}/v1/audio-to-video
Authorization: Bearer {AVATAR_RENDERER_TOKEN}
{ "avatar": { "id": "...", "sourceImageUrl": "..." },
  "audio": { "format": "wav", "sampleRate": 16000, "dataBase64": "..." },
  "fps": 25,
  "maxSeconds": 30 }

200 → { "frames": [{ "index": 0, "t": 0.0, "imageBase64": "..." }], "width": 512, "height": 512 }
```

Regra de ouro: enquanto esse serviço não existir e não for testado, `remote` continua `connected=false`. Não há
mock apresentado como integração real.

## Como adicionar um renderizador

1. acrescente uma `RendererDefinition` em `server/src/renderers.ts` (`id`, `backend`, `executes`, capacidades, notas);
2. defina a regra de disponibilidade (o padrão é: configurado = conectado; ausente = motivo explícito);
3. se houver cliente HTTP, implemente-o no servidor, com timeout e erro tipado — nunca no navegador com segredo;
4. cubra a resolução em `tests/renderers.test.ts`;
5. se o renderizador for remoto, atualize `POST /api/pipeline`/`render` automaticamente (já vem do resolvedor).

## Perfis de modelo e licenças

Além da fronteira do OpenTalking, foram lidos os quatro repositórios de talking-head citados como referência:
Wav2Lip (`Rudrabha/Wav2Lip`), MuseTalk (`TMElyralab/MuseTalk`), LivePortrait (`KwaiVGI/LivePortrait`) e
FasterLivePortrait (`warmshao/FasterLivePortrait`). O resultado está em `shared/render-profiles.ts` e sai em
`GET /api/renderers` no campo `profiles`.

| Perfil | Família | Dirigido por | O que edita | Licença comercial |
| --- | --- | --- | --- | --- |
| Wav2Lip | lip sync | áudio + vídeo | só a boca, dentro de um recorte facial | **bloqueada** — o README proíbe uso comercial |
| MuseTalk | lip sync | áudio + vídeo | metade inferior do rosto, por máscara | **com ressalva** — código e pesos MIT, mas dependências e dataset (HDTF) têm termos próprios |
| LivePortrait | reencenação | vídeo de direção | rosto inteiro (pose, expressão, olhos) | **com ressalva** — MIT, mas os detectores InsightFace embarcados são só para pesquisa |
| FasterLivePortrait | reencenação | vídeo, imagem, áudio (JoyVASA), texto (Kokoro) | rosto inteiro, com controle de região | **com ressalva** — código MIT, arquivos de modelo fora da licença |

Essa separação já vale como decisão de arquitetura: os dois modelos que fazem **lip sync a partir de áudio** são os
únicos que serviriam a um serviço `remote` de fala; os dois de **reencenação** precisam de um sinal de movimento
(vídeo de direção ou gerador tipo JoyVASA) e não substituem o lip sync sozinhos.

### O que foi aplicado aqui

| Ideia | De onde veio | Como aparece neste projeto |
| --- | --- | --- |
| Editar por região e colar de volta (paste-back) | Wav2Lip, MuseTalk, LivePortrait | O palco fotorrealista compõe boca e olhos por máscaras suaves sobre o retrato original; nada do resto do quadro é regenerado. |
| Máscara em vez de recorte retangular | MuseTalk | As transições de boca/olhos usam máscara radial, não caixa — a emenda fica invisível. |
| Contexto temporal do áudio | Wav2Lip | Os visemas são ancorados nos eventos `boundary` da síntese, em vez de animar por frame isolado. |
| Pose e expressão como sinais separados | LivePortrait | O motor do retrato trata cabeça (warp) e face (morph/expressão) em camadas distintas. |
| Latência medida com pré e pós-processamento | FasterLivePortrait | É o critério declarado para ativar o renderizador `remote` — não a latência de inferência isolada. |
| Bloco de áudio com janela e lookahead | Wav2Lip, MuseTalk, FasterLivePortrait | Cada perfil declara `chunk { minMs, lookaheadMs }`; o contrato `POST /v1/audio-to-video` aceita blocos, não o áudio inteiro. |
| Dois runtimes para o mesmo modelo | FasterLivePortrait | O adaptador remoto não presume backend: fala HTTP com o serviço, que escolhe ONNX ou TensorRT. |
| MediaPipe no lugar do InsightFace | FasterLivePortrait | Registrado como caminho de licença limpa para quem for comercializar um serviço LivePortrait-like. |

### O que **não** foi trazido

- **Pesos e código dos modelos**: nenhum arquivo, checkpoint ou dependência Python desses projetos entra no repositório.
- **Chamada de inferência**: nada é executado; os perfis são descritivos e `integrated` é `false` por tipo.
- **Métricas LSE-C/LSE-D do Wav2Lip**: exigem o discriminador treinado. Sem ele, números inventados seriam pior que nenhum número.

## Licenças

- **OpenTalking**: Apache-2.0. Aqui foram usados apenas conceitos de arquitetura (pipeline, protocolo de adaptador,
  regras de backend, vocabulário de eventos), sem cópia de código.
- **Modelos de talking-head e serviços externos** (Wav2Lip, MuseTalk, LivePortrait, FasterLivePortrait, JoyVASA,
  FlashTalk, TTS/LLM): cada um tem sua própria licença/termos. Situação conferida nos repositórios oficiais em dez/2026:
  Wav2Lip proíbe uso comercial; MuseTalk tem código e pesos MIT com dependências/dataset à parte; LivePortrait é MIT,
  mas seus detectores InsightFace são só para pesquisa; FasterLivePortrait é MIT para o código, com os modelos fora
  dessa licença. Este projeto não distribui pesos nem código desses modelos.
- **Ativos de avatar** continuam sendo os retratos originais gerados para este projeto (`web/public/portraits/`).
