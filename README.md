# Central ON Avatar

Plataforma própria de **avatares humanos com IA, conversação por voz em tempo real e integração ao Hermes**.

Projeto **ON — Oliveira Nascimento**. Todo o código, os dados e a operação pertencem ao projeto. Nada aqui é
cópia de código, modelo, marca ou ativo de terceiros; a referência funcional pública está analisada em
[`docs/NUANCE-OBSERVATION.md`](docs/NUANCE-OBSERVATION.md).

---

## Estado atual (MVP real, não demo estática)

| Recurso | Estado |
| --- | --- |
| Interface completa (10 módulos), responsiva | ✅ implementado |
| Avatar fotorrealista (retrato animado na GPU) | ✅ implementado |
| Avatar 3D paramétrico com animação contínua | ✅ implementado |
| Fronteira de renderizadores plugáveis (`client-warp` / `mock` / `remote`) | ✅ implementado |
| Expressões (felicidade, surpresa, dúvida, atenção, tristeza) | ✅ implementado |
| Sincronização labial (12 visemas) | ✅ implementado |
| Captura de microfone + STT em português brasileiro | ✅ implementado (Chrome/Edge) |
| Síntese de voz pt-BR | ✅ implementado (vozes do dispositivo) |
| Interrupção da fala (barge-in por voz e por botão) | ✅ implementado |
| Memória de sessão (fatos + janela de contexto) | ✅ implementado |
| Orquestrador desacoplado (Hermes / contingência) | ✅ código; ⏳ conexão real depende do Hermes |
| Áudio em streaming WebRTC (full-duplex) | ⏳ pendente |
| STT/TTS de servidor (Whisper/Piper) | ⏳ pendente |
| Reencenação neural (vídeo gerado) | ⏳ pendente (requer serviço com GPU) |
| Autenticação de usuários | ⏳ pendente |

**Importante:** sem `HERMES_BASE_URL` configurado, as respostas vêm de um **respondedor local determinístico** e a
interface mostra "Modo local" em todos os lugares. Ele **não é um LLM** e não é apresentado como Hermes.

---

## Requisitos

- **Node.js 20+** (testado em Node 24)
- Navegador **Chromium** (Chrome ou Edge) para reconhecimento e síntese de voz
- `localhost` ou **HTTPS** — a Web Speech API exige contexto seguro para o microfone

O palco funciona em qualquer navegador com WebGL (retrato fotorrealista ou rig 3D). Sem WebGL, a conversa continua e
a interface avisa.

### Avatares: dois motores, o mesmo palco

- **Fotorrealista** — cada avatar usa um retrato original do projeto mais duas variantes **pixel-alinhadas**
  (boca aberta e olhos fechados). O shader mistura as três texturas com máscaras suaves (morph) e aplica
  deformação gaussiana para cabeça, lábios, sobrancelhas e íris. Tudo na GPU do cliente, sem modelo de difusão e
  sem servidor de vídeo. Detalhes e como calibrar um retrato novo em [`docs/PHOTOREAL-AVATAR.md`](docs/PHOTOREAL-AVATAR.md).
- **Rig 3D** — modelo paramétrico original em Three.js, usado quando o avatar não tem retrato.

Os retratos são ativos gerados para este projeto (`web/public/portraits/`), não fotos de terceiros.

---

## Execução local

```bash
# 1. dependências
npm install

# 2. configuração (opcional no primeiro teste)
cp .env.example .env
#    edite apenas o que for usar; sem Hermes o modo local entra em ação

# 3. desenvolvimento (API em 8787 + interface em 3000)
npm run dev
```

Abra **http://localhost:3000**.

Fluxo de teste do MVP:

1. **Avatar Studio** → ajuste aparência/idade/cabelo e veja ao vivo → **Salvar alterações**.
2. **Sala de conversa** → **Ativar microfone** → autorize → diga *"Olá, qual é o seu nome?"*.
3. O avatar passa por **Escutando → Processando → Respondendo**, fala e move a boca.
4. Fale por cima da resposta (ou clique **Interromper**) → estado **Interrompido**, fala cortada.
5. Sem microfone disponível, use o **campo de texto** da sala: mesmo caminho de IA, TTS e lip sync.

### Produção (uma única porta)

```bash
npm run build   # typecheck + build da interface em dist/
npm start       # API + interface em http://localhost:8787
```

### Docker (Fase 2)

```bash
cp .env.example .env   # ajuste portas/credenciais se necessário
docker compose up --build
```

Sobe **web** (Vite, http://localhost:3000, com proxy `/api`), **api** (Express,
http://localhost:3001 — mesma porta servindo a interface compilada), **db**
(PostgreSQL 15) e **redis** (Redis 7). A persistência atual da aplicação é o
JSON em `DATA_DIR` (volume `api-data`); PostgreSQL/Redis já ficam
provisionados para os serviços de IA da Fase 3. Para encerrar:
`docker compose down` (adicione `-v` para apagar os volumes). Sem Docker,
nada muda: `npm run dev` continua sendo o caminho local padrão.

### Variáveis de ambiente

| Variável | Padrão | Função |
| --- | --- | --- |
| `PORT` | `8787` | porta da API |
| `HOST` | `0.0.0.0` | interface de escuta |
| `DATA_DIR` | `./data` | persistência JSON |
| `CORS_ORIGIN` | vazio | origem permitida (vazio = same-origin) |
| `ADMIN_TOKEN` | vazio | habilita `/api/admin/*`; vazio = rotas desativadas (503) |
| `RATE_LIMIT_MAX` | `60` | mensagens por janela por IP |
| `HERMES_MODE` | `auto` | `auto` \| `hermes` \| `local` |
| `HERMES_BASE_URL` | vazio | URL base do Hermes (ativa a integração) |
| `HERMES_CHAT_PATH` | `/v1/chat` | caminho do endpoint de conversa |
| `HERMES_API_KEY` | vazio | Bearer token, **somente no servidor** |
| `HERMES_MODEL` | vazio | modelo/perfil a solicitar |
| `HERMES_TIMEOUT_MS` | `20000` | timeout da chamada |

`DEV_ALLOWED_HOSTS` (apenas desenvolvimento) libera hostnames adicionais no Vite, separados por vírgula — evita
gravar hostnames temporários de preview no repositório.

---

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API (`tsx watch`) + Vite com proxy `/api` |
| `npm run dev:api` | somente a API |
| `npm run dev:web` | somente a interface |
| `npm run build` | typecheck completo + build de produção |
| `npm start` | serve `dist/` + API na mesma porta |
| `npm run typecheck` | TypeScript estrito (web e servidor) |
| `npm test` | 84 testes automatizados (Vitest) |
| `npm run verify-assets` | valida MD5 dos 9 retratos calibrados (`scripts/assets-manifest.json`) |

---

## Os 10 módulos

1. **Dashboard** — estado real dos módulos, avatar ativo, provedor, últimas conversas.
2. **Avatar Studio** — apresentação, idade, formato de rosto, pele, olhos, cabelo, traços, vestuário,
   acessórios, personalidade e voz, com prévia 3D ao vivo.
3. **Biblioteca** — avatares com retrato vetorial, seleção, edição e exclusão.
4. **Sala de conversa** — palco do avatar, estados, microfone, interrupção, encerramento, transcrição.
5. **Voz** — idioma, voz do dispositivo, velocidade, pitch, teste real de voz e de microfone.
6. **Personalidade** — papel, tom, instruções e demonstração de expressões.
7. **Idiomas** — cobertura verificada por contagem real de vozes do dispositivo.
8. **Integrações** — estado do Hermes, variáveis necessárias, contrato e recursos do ambiente.
9. **Histórico** — sessões persistidas, mensagens completas, exportação JSON, exclusão.
10. **Administração** — diagnóstico protegido por token, limpeza de histórico.

---

## Arquitetura em uma tela

```
Navegador: microfone → STT → sala (estados) → POST /api/chat → TTS + visemas → avatar 3D
Servidor : API → memória → orquestrador (Hermes | contingência) → tools → persistência
```

Detalhes, justificativas de escolha, estrutura de pastas, riscos e **estimativa de custos** em
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Contrato do Hermes em
[`docs/HERMES-CONTRACT.md`](docs/HERMES-CONTRACT.md). Diagnóstico da Fase 2 (voz, expressões, lip sync,
humanização) em [`docs/AUDIT-PHASE2.md`](docs/AUDIT-PHASE2.md). Dependências e licenças em
[`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md). Testes executados em [`docs/TESTING.md`](docs/TESTING.md).

---

## Limitações conhecidas (sem maquiagem)

- **O avatar é estilizado, não fotorrealista.** É um rig paramétrico original; não atravessa o "uncanny valley"
  como vídeo gerado.
- **STT/TTS dependem do navegador.** No Chrome, o reconhecimento usa um serviço remoto do próprio navegador. Sem
  vozes instaladas no sistema, a síntese falha — a interface avisa e mantém o lip sync em modo silencioso.
- **Sem sobreposição total de fala.** Os turnos são explícitos (fim de fala detectado); a referência funcional
  usa um modelo full-duplex.
- **Persistência em JSON**, adequada ao MVP, não a múltiplas instâncias.
- **Sem autenticação de usuários**; as rotas administrativas usam token compartilhado.
- **Latência** depende de STT do navegador + rede. Não há meta de 500 ms validada ponta a ponta.

---

## Segurança

- Nenhuma chave no frontend; credenciais vivem em `.env` (ignorado pelo Git).
- Payloads de avatar validados e normalizados no servidor.
- `/api/admin/*` exige `ADMIN_TOKEN` (comparação em tempo constante) e fica **desativado** sem ele.
- Rate limit no endpoint de conversa; respostas de API com `no-store`.
- Erros internos não vazam stack trace.
- Testes usam apenas dados sintéticos.

---

## Propriedade

© 2026 ON — Oliveira Nascimento. Código proprietário; ver [`LICENSE`](LICENSE). O Freebuff foi usado apenas como
ferramenta de desenvolvimento — a infraestrutura definitiva é do projeto.
