# Dependências e licenças

Levantamento feito a partir de `package.json` e dos metadados instalados em `node_modules` (versões resolvidas em
06/12/2026). **Nenhuma dependência com licença GPL/AGPL** e **nenhum addon nativo** compilado.

## Dependências de execução

| Pacote | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `react` | 18.3.1 | MIT | UI |
| `react-dom` | 18.3.1 | MIT | renderização |
| `three` | 0.169.0 | MIT | motor 3D do avatar (WebGL) |
| `express` | 4.22.3 | MIT | API Gateway |
| `cors` | 2.8.6 | MIT | CORS opcional em produção |
| `dotenv` | 16.6.1 | BSD-2-Clause | carregamento do `.env` no servidor |

## Dependências de desenvolvimento

| Pacote | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `typescript` | 5.9.3 | Apache-2.0 | tipagem e verificação |
| `vite` | 5.4.21 | MIT | servidor de desenvolvimento e build |
| `@vitejs/plugin-react` | 4.7.0 | MIT | transformação JSX/Fast Refresh |
| `vitest` | 2.1.9 | MIT | testes automatizados |
| `tsx` | 4.23.15 | MIT | execução do servidor TypeScript |
| `concurrently` | 9.2.5 | MIT | API + interface em um comando |
| `@types/node` | 22.20.7 | MIT | tipos de Node |
| `@types/express` | 4.17.25 | MIT | tipos do Express |
| `@types/cors` | 2.8.19 | MIT | tipos do CORS |
| `@types/react` | 18.3.32 | MIT | tipos do React |
| `@types/react-dom` | 18.3.7 | MIT | tipos do React DOM |
| `@types/three` | 0.169.0 | MIT | tipos do Three.js |

## APIs e recursos do navegador (sem dependência instalada)

| Recurso | Situação | Observação |
| --- | --- | --- |
| WebGL / `requestAnimationFrame` | nativo | renderização do avatar |
| Web Speech API — `SpeechRecognition` | nativo | requer navegador Chromium; no Chrome usa serviço remoto do navegador |
| Web Speech API — `speechSynthesis` | nativo | usa as vozes instaladas no sistema operacional |
| `getUserMedia` | nativo | usado apenas no teste de microfone da tela de Voz |
| `ResizeObserver` | nativo | ajuste do canvas |

## Dependências previstas (ainda não instaladas)

| Tecnologia | Licença | Quando entra |
| --- | --- | --- |
| `faster-whisper` / `openai-whisper` | MIT | STT de servidor (próxima etapa) |
| Piper (TTS ONNX) | MIT | TTS de servidor |
| LiveKit (server + client) | Apache-2.0 | áudio/vídeo em WebRTC |
| PostgreSQL | PostgreSQL License (permissiva) | memória persistente |
| Redis | RSALv2 / SSPL (verificar versão) | só se houver sessões concorrentes — avaliar Valkey como alternativa BSD |

## Política de dependências

- Evitar dependências comerciais obrigatórias e qualquer SDK que exija chave para o MVP funcionar.
- Preferir bibliotecas permissivas (MIT/Apache-2.0/BSD) e sem addons nativos.
- Toda nova dependência deve ser justificada no PR com licença e custo.
- Rodar `npm ls --all` e revisar antes de cada entrega; o `package-lock.json` é versionado.
