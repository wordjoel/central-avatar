# Arquitetura — Central ON Avatar

> Documento de arquitetura do MVP. Descreve o que foi **implementado**, o que é **proposta** e o que está
> **pendente**, sem apresentar intenção como se fosse entrega.

---

## 1. Visão geral

O Central ON Avatar é uma plataforma modular de avatares humanos digitais com conversação por voz em tempo real.
O MVP entrega o laço completo:

```
🎙️ microfone → STT → orquestrador de IA → resposta → TTS + visemas → rosto 3D animado
                     ↑ memória de sessão            ↓
                  (Hermes ou contingência)     UI com estados
```

```mermaid
flowchart LR
  subgraph Browser
    MIC[Microfone] --> STT[Reconhecimento de fala<br/>Web Speech API]
    STT --> ROOM[Sala de conversa<br/>máquina de estados]
    ROOM -->|POST /api/chat| API
    API -->|texto| ROOM
    ROOM --> TTS[Síntese de voz<br/>Web Speech API]
    ROOM --> LIP[LipSyncDriver<br/>12 visemas]
    LIP --> RIG[AvatarEngine<br/>Three.js / WebGL]
    TTS --> LIP
  end

  subgraph Server
    API[API Gateway<br/>Express] --> MEM[Memory Engine<br/>fatos + janela de contexto]
    API --> ORQ{Orquestrador}
    ORQ -->|HERMES_BASE_URL definido| HERMES[Hermes<br/>HTTP + Bearer]
    ORQ -->|não configurado| LOCAL[Respondedor local<br/>determinístico]
    API --> STORE[(Persistência<br/>JSON atômico)]
    HERMES --> TOOLS[Tools registry]
    LOCAL --> TOOLS
  end
```

### Separação de responsabilidades

| Camada | Onde vive | Responsabilidade |
| --- | --- | --- |
| Frontend | `web/` (React) | UI, estados, controles, render 3D |
| Avatar Engine | `web/src/avatar/scene.ts` | rig paramétrico, materiais, câmera/luz |
| Animation Engine | `web/src/avatar/animator.ts` + `pose.ts` | piscadas, sacadas, expressões, visemas |
| Voice Engine | `web/src/voice/` | STT/TTS do navegador + sincronização labial |
| API Gateway | `server/src/routes.ts` | rotas, validação, rate limit, erros |
| Memory Engine | `server/src/memory.ts` | fatos, orçamento de contexto, prompt de sistema |
| AI Orchestrator | `server/src/orchestrator/` | seleção de provedor (Hermes/local) e contrato |
| Tools | `server/src/tools/registry.ts` | `current_time`, `calculate`, `platform_capabilities` |
| Persistência | `server/src/store.ts` | avatares + conversas em JSON atômico |
| Administração | `web/src/screens/Admin.tsx` + rotas `ADMIN_TOKEN` | diagnóstico e limpeza de dados |
| Observabilidade | logs do servidor + `/api/runtime` | estado real do processo e do provedor |

Autenticação de usuários, monitoramento externo e infraestrutura definitiva **não** estão implementados neste MVP
(ver §7).

---

## 2. Decisões tecnológicas

| Decisão | Escolha | Por quê | Alternativa descartada |
| --- | --- | --- | --- |
| Linguagem | TypeScript em todo o projeto | Contratos compartilhados (`shared/types.ts`) entre UI e API sem duplicação | JS puro (perde segurança de tipos no rig e nos contratos) |
| UI | React 18 + Vite | Ciclo de iteração rápido, sem SSR (a sala é 100% client-side) | Next.js (SSR desnecessário para app autenticado em tempo real; adiciona complexidade) |
| Avatar | Three.js/WebGL com rig paramétrico próprio | Roda em qualquer navegador moderno, sem GPU de servidor, sem vídeo gerado, custo marginal ~0 | Vídeo fotorrealista gerado por modelo (exige GPU/inferência por sessão; fora do escopo e do orçamento) |
| Animação | Modelo de pose (`FacePose`, 18 parâmetros) + mistura de expressões | Determinístico, testável fora do navegador, sem assets licenciados | Blend shapes de assets prontos (dependência de licença e de rig externo) |
| Lip sync | 12 visemas derivados de grafemas + eventos `boundary` da síntese | Funciona com qualquer voz do dispositivo e permite fallback por tempo | Análise de áudio em tempo real (exige AudioWorklet + PCM do TTS, que a Web Speech API não expõe) |
| STT/TTS | Web Speech API (navegador) | Zero custo, zero chave, pt-BR no Chrome/Edge, instala em segundos | Whisper/Piper desde o dia 1 (exigem infraestrutura e aumentam a latência) |
| Backend | Node 20+/Express + tsx | Simples de auditar, sem build step em dev; suficiente para o volume do MVP | Fastify (equivalente; migração trivial), Python (só se necessário para STT/TTS) |
| Persistência | JSON atômico (`data/store.json`) | MVP sem migração, backup trivial, zero dependência nativa | PostgreSQL/SQLite (nativos exigem build; Postgres é o destino recomendado) |
| Orquestração | Interface `Orchestrator` + adapter HTTP para o Hermes | Troca de provedor sem tocar na UI; nenhum endpoint inventado | Acoplamento direto ao LLM (viola o requisito de independência) |
| Testes | Vitest (puro, sem DOM) | Testa pose, visemas, memória, tools, adapter HTTP | E2E (custo alto para o estágio atual) |

### Por que não há GPU no servidor

Toda a renderização é feita no cliente (WebGL). O servidor apenas orquestra texto e dados. Quando o projeto migrar
para vídeo gerado (fotorrealismo), aí sim será necessário avaliar inferência remota com GPU por sessão — e o
`AvatarEngine` está isolado para permitir essa troca sem reescrever a sala.

---

## 3. Estrutura de diretórios

```
central-on-avatar/
├── web/
│   ├── index.html
│   └── src/
│       ├── App.tsx                 # shell, navegação, topbar
│       ├── main.tsx
│       ├── styles.css              # design system + responsivo
│       ├── api/client.ts           # cliente tipado da API
│       ├── state/
│       │   ├── AppState.tsx        # avatares, runtime, provedor, seleção
│       │   └── NavContext.tsx      # navegação entre os 10 módulos
│       ├── avatar/
│       │   ├── scene.ts            # rig 3D paramétrico (Three.js)
│       │   ├── portrait/
│       │   │   ├── PortraitScene.ts # palco fotorrealista (morph + warp na GPU)
│       │   │   └── warp.ts          # pose → pontos de deformação (puro, testável)
│       │   ├── animator.ts         # motor de animação por quadro
│       │   ├── pose.ts             # modelo de pose, visemas, expressões
│       │   ├── expression.ts       # pesos de emoção
│       │   ├── AvatarStage.tsx     # wrapper React imperativo (escolhe o motor)
│       │   └── AvatarPortrait.tsx  # miniatura (foto do retrato ou vetor)
│       ├── voice/
│       │   ├── VoiceEngine.ts      # BrowserSpeaker + BrowserRecognizer
│       │   ├── lipsync.ts          # timeline de visemas + driver
│       │   ├── useVoices.ts        # vozes disponíveis por idioma
│       │   └── types.d.ts          # tipos da Web Speech API
│       ├── ui/controls.tsx         # primitivas (Button, Card, Slider…)
│       └── screens/                # 10 módulos
│           ├── Dashboard.tsx       ├── VoiceSettings.tsx
│           ├── AvatarStudio.tsx    ├── Personality.tsx
│           ├── Library.tsx         ├── Languages.tsx
│           ├── Room.tsx            ├── Integrations.tsx
│           ├── History.tsx         └── Admin.tsx
├── server/src/
│   ├── index.ts                    # bootstrap
│   ├── app.ts                      # Express, headers, estáticos
│   ├── routes.ts                   # API Gateway
│   ├── config.ts                   # env tipado
│   ├── store.ts                     # persistência JSON
│   ├── memory.ts                    # fatos + contexto
│   ├── renderers.ts                 # registro de renderizadores + pipeline
│   ├── avatar-schema.ts             # validação/normalização
│   ├── tools/registry.ts            # ferramentas
│   └── orchestrator/
│       ├── index.ts                 # seleção de provedor
│       ├── hermes.ts                # adapter HTTP
│       ├── local.ts                 # contingência determinística
│       ├── emotion.ts               # inferência de emoção
│       └── types.ts                 # interface Orchestrator
├── web/public/portraits/            # 3 retratos + variantes alinhadas (ativos próprios)
├── shared/types.ts                  # contratos compartilhados
├── shared/portraits.ts              # biblioteca de retratos + calibração facial
├── tests/                           # 77 testes (9 arquivos)
├── docs/                            # esta documentação
├── .env.example
├── vite.config.ts / vitest.config.ts
└── package.json
```

---

## 4. Fluxo de uma interação

1. **Usuário ativa o microfone** → `BrowserRecognizer.start('pt-BR')`.
2. **Fala detectada** → `onSpeechStart`: se o avatar estiver falando, `interrupt()` (barge-in).
3. **Transcrição final** → `sendMessage(texto)`.
4. **Sala** entra em `thinking` e chama `POST /api/chat` com `avatarId`, `sessionId`, `language`.
5. **Servidor** valida, grava a mensagem, monta contexto (fatos + janela), seleciona orquestrador.
6. **Orquestrador**:
   - Hermes: `POST {HERMES_BASE_URL}{HERMES_CHAT_PATH}` com Bearer e contrato documentado;
   - contingência: resposta determinística + execução de tools.
7. **Resposta** volta com `reply`, `emotion`, `provider`, `latencyMs`, `contextMessages`.
8. **Sala** entra em `speaking`, inicia `LipSyncDriver` (tempo estimado) e `BrowserSpeaker`.
9. **Eventos `boundary`** da síntese reancoram a linha do tempo dos visemas.
10. **Fim (onend ou watchdog)** → `listening` (se microfone ativo) ou `idle`.

### Máquina de estados da sala

| Estado | Gatilho | Comportamento visual |
| --- | --- | --- |
| `idle` | inicial / sessão encerrada | olhar disperso, expressão neutra |
| `listening` | microfone ativo | inclinação à frente, olhar no interlocutor, acenos |
| `thinking` | requisição enviada | olhar desviando para cima, sobrancelhas em dúvida |
| `speaking` | TTS iniciado | boca por visema, expressão da emoção, barras de áudio |
| `interrupted` | voz do usuário ou botão | sobrancelhas erguidas, boca entreaberta por ~0,8 s |
| `error` | falha de API ou microfone negado | expressão de tristeza + aviso explícito |

---

## 5. Segurança aplicada no MVP

- Nenhuma credencial no frontend: o navegador só conhece `/api/*`; chaves vivem em `.env` do servidor.
- `.env` no `.gitignore`; `.env.example` sem valores reais.
- Validação/normalização de todo payload de avatar (enums, hex, limites numéricos) — um cliente malicioso não
  grava caminho arbitrário nem número infinito.
- Rotas administrativas protegidas por `ADMIN_TOKEN` (comparação via `timingSafeEqual`) e **desativadas** (503) se
  o token não existir.
- Erros internos não vazam stack trace para o cliente.
- Rate limit simples por IP no endpoint de conversa (padrão 60/min).
- Respostas de API com `Cache-Control: no-store`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`.
- Nenhuma chamada a serviço externo além do Hermes (quando configurado).
- Dados de teste: apenas sintéticos (`Aurora`, `Heitor`, "Marina").

**Lacunas conhecidas**: sem autenticação de usuários, sem criptografia de repouso, sem CORS restritivo por padrão
(só ativa se `CORS_ORIGIN` for definido), sem auditoria persistente de acessos.

---

## 6. Plano de implementação (etapas) e o que foi entregue

| Etapa | Entrega | Estado |
| --- | --- | --- |
| 1. Auditoria | ambiente, dependências, riscos | ✅ executada (ver README §Estado) |
| 2. Arquitetura | este documento | ✅ |
| 3. Frontend | 10 módulos responsivos, reais | ✅ |
| 4. Avatar Engine | rig 3D, animação, expressões, lip sync | ✅ |
| 5. Voice Engine | STT/TTS pt-BR no navegador | ✅ (Chrome/Edge) |
| 6. Integração de IA | adapter Hermes + contingência + memória | ✅ código / ⏳ conexão real depende do Hermes |
| 7. Testes | 43 testes automatizados + verificação manual no navegador | ✅ |
| 8. Documentação | README, arquitetura, contrato, licenças, testes | ✅ |
| Próximo | WebRTC/LiveKit, STT/TTS de servidor, Postgres, auth | ⏳ |

---

## 7. Pendências técnicas priorizadas

1. **Streaming bidirecional (WebRTC)**: hoje o áudio é local e a resposta é por turnos. LiveKit + transporte de
   áudio contínuo reduz a latência percebida e permite fala sobreposta real.
2. **STT/TTS de servidor**: Whisper (`faster-whisper`) para reconhecimento robusto e Piper para vozes consistentes
   entre dispositivos — adaptadores já isolados por interface.
3. **Fotorrealismo**: modelo de vídeo por sessão (GPU remota) ou captura volumétrica; decisão de custo pendente.
4. **Autenticação e multi-tenant**: usuários, escopos, cotas por plano.
5. **PostgreSQL + Redis**: troca do JSON; Redis apenas quando houver sessões concorrentes relevantes.
6. **Observabilidade**: métricas de latência ponta a ponta, taxa de interrupção, erros de STT.
7. **Acessibilidade**: legendas ao vivo, navegação por teclado na sala, contraste AA em todos os temas.

---

## 8. Custos operacionais estimados

> Valores de **estimativa de engenharia**, não cotações. Dependem de região e provedor; devem ser validados antes
> de qualquer contrato.

### MVP atual (sem GPU, sem API paga)

| Item | Premissa | Estimativa mensal |
| --- | --- | --- |
| VM da API + frontend | 2 vCPU / 4 GB, 1 instância | US$ 12–24 |
| Armazenamento | JSON + logs < 1 GB | ~US$ 0 |
| STT/TTS | Web Speech API (cliente) | US$ 0 |
| LLM | Hermes (custo próprio do projeto) | depende do modelo |
| **Total de infraestrutura** | | **US$ 12–24/mês** |

### Com Hermes conectado

O custo passa a ser dominado por tokens do modelo usado pelo Hermes. Ordem de grandeza para uma conversa de 3
minutos (~10 turnos, contexto de ~6 mil caracteres): de frações de centavo a poucos centavos por sessão, conforme
o modelo. **Medir com o provedor real antes de estimar volume.**

### Com STT/TTS de servidor (próxima etapa)

| Item | Premissa | Estimativa |
| --- | --- | --- |
| CPU para Piper/Whisper pequeno | ~1 vCPU por sessão simultânea em tempo real | US$ 8–16 por vCPU/mês (reservado) |
| GPU (somente se fotorrealismo) | 1 GPU por poucas sessões | US$ 0,3–1,5 por hora de GPU (validar) |

Alternativa gerenciada de WebRTC (ex.: LiveKit Cloud) é cobrada por minuto de participante; a tabela vigente deve
ser consultada — não é possível estimar sem o volume de minutos.

### Estratégia de contenção de custo

- Renderização do avatar no cliente (sem GPU de servidor).
- Voz no dispositivo sempre que a qualidade for aceitável.
- Memória com orçamento de caracteres (evita crescimento quadrático do contexto).
- Limite de requisições por IP e por sessão.
- Modelo do Hermes escolhido por intenção (barato para saudações, forte para tarefas).
