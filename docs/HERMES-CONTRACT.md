# Contrato de integração — Hermes

> **Status:** proposta de contrato em uso pelo adaptador `server/src/orchestrator/hermes.ts`.
> **Nenhum endpoint foi inventado como fato**: URL base e caminho vêm de configuração (`HERMES_BASE_URL`,
> `HERMES_CHAT_PATH`). Quando o Hermes publicar a especificação oficial, este documento e o adaptador devem ser
> ajustados — o adaptador é um único arquivo, sem efeito colateral em UI ou memória.

---

## 1. Configuração

```bash
HERMES_MODE=auto            # auto | hermes | local
HERMES_BASE_URL=https://hermes.sua-empresa.internal
HERMES_CHAT_PATH=/v1/chat
HERMES_API_KEY=...          # nunca no frontend, nunca no Git
HERMES_MODEL=               # opcional
HERMES_TIMEOUT_MS=20000
```

| Modo | Comportamento |
| --- | --- |
| `auto` (padrão) | usa Hermes se `HERMES_BASE_URL` existir; caso contrário, contingência local |
| `hermes` | exige Hermes; sem URL responde **503 `hermes_not_configured`** (não simula) |
| `local` | força contingência, com aviso explícito na interface |

O cliente nunca recebe `HERMES_API_KEY`. `GET /api/provider` devolve apenas modo, **host** e caminho.

---

## 2. Requisição

`POST {HERMES_BASE_URL}{HERMES_CHAT_PATH}`

Headers:

```
Content-Type: application/json
Authorization: Bearer <HERMES_API_KEY>    # apenas se a chave estiver configurada
```

Corpo:

```json
{
  "model": "<HERMES_MODEL, se definido>",
  "stream": false,
  "messages": [
    {
      "role": "system",
      "content": "Você é Aurora, Recepcionista e assistente de relacionamento.\nIdioma de trabalho: português brasileiro. Tom: acolhedor. Expressividade: 0.72.\nInstruções do operador: ...\nMemória da conversa:\n- O nome do usuário é Marina.\n- Responda sempre em frases curtas e faladas (no máximo 3 frases).\n..."
    },
    { "role": "user", "content": "Bom dia" },
    { "role": "assistant", "content": "Olá! Eu sou Aurora..." },
    { "role": "user", "content": "Qual é o horário de atendimento?" }
  ],
  "language": "pt-BR",
  "session": { "id": "<conversationId>" },
  "avatar": {
    "id": "<uuid>",
    "name": "Aurora",
    "role": "Recepcionista e assistente de relacionamento",
    "tone": "acolhedor",
    "expressivity": 0.72
  },
  "tools": [
    {
      "name": "current_time",
      "description": "Retorna a data e hora atuais no fuso informado.",
      "parameters": { "type": "object", "properties": { "timezone": { "type": "string" } }, "required": [] }
    }
  ],
  "facts": ["O nome do usuário é Marina."],
  "metadata": { "client": "central-on-avatar", "version": "0.1.0" }
}
```

Observações:

- `messages` já contém a mensagem atual do usuário como último item.
- O histórico é recortado pelo Memory Engine (orçamento padrão de 6.000 caracteres).
- `facts` são extraídos deterministicamente de declarações do usuário (nome e preferências), no máximo 6.

---

## 3. Resposta aceita

O adaptador aceita o campo de texto em qualquer destas formas (o contrato principal é `reply`):

| Forma | Exemplo |
| --- | --- |
| principal | `{ "reply": "...", "emotion": "happy" }` |
| simples | `{ "content": "..." }` |
| genérica | `{ "message": { "content": "..." } }` |
| compatível com chat completions | `{ "choices": [ { "message": { "content": "..." } } ] }` |
| texto direto | `{ "output_text": "..." }` / `{ "text": "..." }` |
| aninhada | `{ "data": { "reply": "..." } }` |

`emotion` é opcional e limitada a `neutral | happy | surprise | doubt | attention | sad`. Sem emoção, o servidor
infere por heurística de texto.

### Falhas — nunca inventamos resposta

| Situação | Erro devolvido à UI |
| --- | --- |
| host inalcançável / DNS / timeout | `502 hermes_unreachable` |
| HTTP ≠ 2xx | `502 hermes_http_error` (status e trecho do corpo no log do servidor) |
| corpo não-JSON | `502 hermes_invalid_json` |
| JSON sem campo de texto reconhecível | `502 hermes_unrecognized_reply` |
| `HERMES_MODE=hermes` sem URL | `503 hermes_not_configured` |

Em qualquer falha a sala entra em **Erro de conexão** e mostra a mensagem. Não há fallback silencioso para o
respondedor local quando o Hermes está configurado — isso mascararia incidentes.

---

## 4. Ferramentas

O servidor expõe `GET`-free tools ao Hermes via campo `tools` (formato JSON Schema):

| Ferramenta | Entrada | Saída |
| --- | --- | --- |
| `current_time` | `{ timezone?: string }` | data/hora formatada pt-BR |
| `calculate` | `{ expression: string }` | resultado aritmético seguro (sem `eval`) |
| `platform_capabilities` | `{}` | lista do que a plataforma faz hoje |

Hoje a execução de tools acontece no orquestrador de contingência. Quando o Hermes devolver chamadas de
ferramenta (`tool_calls`), o adaptador deve mapeá-las para `runTool` e reenviar o resultado — **ainda não
implementado** (não há campo de `tool_calls` no contrato acordado).

---

## 5. Rotas internas relevantes

| Rota | Uso |
| --- | --- |
| `GET /api/provider` | modo atual, host, caminho, modelo |
| `GET /api/runtime` | estatísticas + capacidades + provedor |
| `POST /api/chat` | conversa (usa o orquestrador selecionado) |
| `GET /api/conversations/:id` | histórico persistido |
| `GET /api/admin/overview` | diagnóstico (exige `ADMIN_TOKEN`) |

---

## 6. Checklist para conectar o Hermes real

1. Definir `HERMES_BASE_URL`, `HERMES_CHAT_PATH` e `HERMES_API_KEY` no `.env` do servidor.
2. Reiniciar a API e confirmar `GET /api/provider` → `mode: "hermes"`.
3. Abrir a sala, enviar uma mensagem e confirmar que a bolha mostra `Hermes` (não `modo local`).
4. Verificar no Hermes que o corpo recebido tem `messages`, `avatar`, `tools`, `facts` e `session.id`.
5. Se o formato de resposta divergir, ajustar **apenas** `extractReply` em `server/src/orchestrator/hermes.ts`.
6. Rodar `npm test` — o teste `tests/hermes-http.test.ts` valida o contrato sobre HTTP real com um servidor
   local de stand-in.
