# Testes — o que foi executado e o que não foi

Execuções de referência em 06/12/2026, Node v24.22.1, salvo indicação em contrário.

---

## 1. Testes automatizados — `npm test`

```
Test Files  9 passed (9)
Tests       77 passed (77)
Duration    ~5,1 s
```

| Arquivo | Testes | O que cobre |
| --- | --- | --- |
| `tests/lipsync.test.ts` | 7 | mapeamento grafema→visema (inclui acentos pt-BR), monotonicidade da timeline, driver com reancoragem em `boundary`, retorno ao repouso |
| `tests/animator.test.ts` | 8 | piscadas dentro de 8 s, micro-movimento de cabeça/respiração, abertura de boca só em estado de fala, emoção com duração limitada, limites de pose |
| `tests/animator.test.ts` (modelo de pose) | 2 | mistura de expressões ponderadas e aplicação de visemas — mesmos casos descritos abaixo |
| `tests/memory.test.ts` | 4 | extração de fatos, ausência de fatos inventados, recorte por orçamento de caracteres, prompt de sistema |
| `tests/orchestrator.test.ts` | 11 | intenções pt-BR, contingência local (saudação, cálculo, hora, memória, inglês), `extractReply` nas variações e falha explícita |
| `tests/hermes-http.test.ts` | 5 | contrato enviado de verdade por HTTP (headers, `messages`, `avatar`, `tools`, `facts`, `session.id`), erro HTTP, JSON inválido, host inalcançável, seleção de provedor |
| `tests/tools-and-schema.test.ts` | 8 | avaliador aritmético seguro (sem `eval`), registro de tools, normalização/limites de avatar, preservação de identidade |
| `tests/render-profiles.test.ts` | 10 | perfis de modelo (ids únicos, repositório oficial, limites declarados), bloqueio comercial do Wav2Lip, ressalvas de MuseTalk (HDTF) e LivePortrait (InsightFace), separação lip sync × reencenação, nenhum perfil `integrated`, e a API expondo perfis sem transformá-los em backends |
| `tests/renderers.test.ts` | 12 | registro de renderizadores (ids únicos, `mock`/cliente conectados, remoto sem URL recusado com motivo), resolução `requested`/`effective` sem fallback silencioso, id inexistente → `mock`, descritor do pipeline (ordem dos estágios, render refletindo o ativo, interrupção e eventos pendentes declarados) |
| `tests/portrait-warp.test.ts` | 12 | biblioteca de retratos (ids/caminhos únicos, variantes alinhadas, ordem das âncoras), deformação por pose (mandíbula, sorriso, boca redonda, olhar), pose neutra sem deslocamento, limite de pontos do shader, enquadramento dentro da imagem |

Observação: o teste HTTP do Hermes usa um **servidor local de stand-in**. Ele prova que o adaptador fala HTTP e
interpreta a resposta conforme o contrato — **não** prova conexão com o Hermes real.

## 2. Verificações de build

| Comando | Resultado |
| --- | --- |
| `npm run typecheck` | ✅ sem erros (web + servidor, `strict`, `noUnusedLocals`) |
| `npm run build` | ✅ `dist/` gerado (JS ~702 kB, 191 kB gzip; CSS 17,5 kB) |
| `npm start` | ✅ API e interface na mesma porta |

## 3. Verificação manual no navegador (Chromium, sessão real)

Executada contra o servidor de desenvolvimento, com automação de navegador:

| Cenário | Resultado observado |
| --- | --- |
| Aplicação inicia sem erro de runtime | ✅ console sem exceções da aplicação (só 401 do proxy de preview e 404 de favicon) |
| Avatar é apresentado | ✅ rig 3D renderizado, olhos/boca/cabelo/vestuário corretos |
| Sincronização labial durante a resposta | ✅ boca aberta com visemas no quadro capturado durante `Respondendo` |
| Resposta coerente em português | ✅ "Olá, qual é o seu nome?" → "Olá! Eu sou Aurora, recepcionista e assistente…" |
| Memória de sessão | ✅ "meu nome é Marina" → "Você disse que se chama Marina." |
| Ferramenta de cálculo | ✅ "Quanto é 7 * 6?" → "O resultado é 42." |
| Estados visuais | ✅ `Escutando → Processando → Respondendo → Interrompido → Aguardando` |
| Interrupção pelo botão | ✅ fala cortada, estado `Interrompido`, retorno a `Aguardando` |
| Recuperação de estado | ✅ watchdog devolve a sala a `Aguardando` quando a síntese não emite `onend` |
| Erro de API | ✅ `400` para mensagem vazia; `503` para admin sem token |
| Retrato fotorrealista na sala | ✅ Aurora, Kenji e Naia renderizados a partir de `/portraits/*.jpg` (WebGL, sem erro de console) |
| Morph de pálpebra | ✅ piscada com os dois olhos fechados pela variante `-closed` (verificado quadro a quadro) |
| Morph de boca + warp | ✅ boca aberta pela variante `-open`, mandíbula/lábios deslocados pelo warp, sem borrão no queixo |
| Alinhamento dos ativos | ✅ busca de deslocamento (-6..6 px) entre retrato e variantes: `dx=0, dy=0` nos 6 pares |
| Miniatura e Biblioteca | ✅ miniatura usa a foto do retrato; badge `fotorrealista` / `rig 3D` |
| Alternância de motor no Studio | ✅ botão `Rig 3D` → canvas "Avatar 3D de Aurora"; botão `Kenji` → canvas "Avatar fotorrealista de Aurora" com o retrato correto |
| Lip sync no retrato | ✅ pose amostrada durante `Respondendo` chegou a `jawOpen` 0,83 e a boca abriu no quadro seguinte (morph ativo) |

## 4. Verificações via HTTP na API (`curl`)

| Rota | Resultado |
| --- | --- |
| `GET /api/health` | 200 `{status:"ok"}` |
| `GET /api/provider` | 200 `mode:"local-fallback"` com explicação |
| `GET /api/runtime` | 200 com estatísticas e capacidades |
| `GET /api/avatars` | 200 com Aurora, Kenji, Naia e Heitor |
| `GET /api/renderers` | 200 `requested=client-warp`, `effective=client-warp`, `profiles` com os 4 perfis e suas licenças; `remote` com `connected=false` e motivo `AVATAR_RENDERER_URL não definido` |
| `GET /api/pipeline` | 200 com 5 estágios (`stt, llm, tts, render, transport`), `transport` como `pending` |
| `AVATAR_RENDERER=remote` (instância em 8788, sem URL) | 200 `requested=remote`, `effective=client-warp` e detalhe explicando a indisponibilidade — nenhum fallback silencioso |
| `POST /api/chat` (1ª mensagem) | 200, `provider:"local-fallback"`, `latencyMs` ~5–8 ms |
| `POST /api/chat` (2ª, mesma sessão) | 200, memória aplicada (`contextMessages: 3`) |
| `GET /api/conversations/:id` | 200 com as 4 mensagens persistidas |
| `POST /api/chat` sem `message` | 400 `invalid_message` |
| `GET /api/admin/overview` sem token | 503 `admin_disabled` |

## 5. O que NÃO foi verificado (limitações declaradas)

| Item | Por quê |
| --- | --- |
| **Reconhecimento de fala com voz humana real** | o ambiente de teste é headless, sem microfone físico. O caminho de código existe e é exercitado pela UI, mas o reconhecimento em si precisa ser validado em um dispositivo com microfone. |
| **Saída de áudio audível** | o navegador de teste não tem dispositivo de áudio: `synthesis-failed`. O lip sync degrada para modo silencioso e a interface avisa — comportamento verificado, áudio não. |
| **Conexão com o Hermes real** | depende de `HERMES_BASE_URL` e das credenciais do projeto. Não existe endpoint público validado. |
| **Dispositivos móveis físicos / totens** | layout responsivo implementado (breakpoints 1180/900/560 px), não testado em hardware. |
| **Persistência sob concorrência** | as escritas são serializadas em fila atômica, mas não houve teste de carga. |
| **Acessibilidade completa** | há rótulos ARIA e navegação por teclado nos controles, sem auditoria WCAG. |

## 6. Como repetir

```bash
npm install
npm test          # 77 testes
npm run build     # typecheck + build
npm run dev       # manual: http://localhost:3000
```

Para repetir a verificação manual: abra a sala, use o campo de texto (funciona sem microfone), clique em
**Interromper** durante a resposta e confirme os estados na pílula do palco.
