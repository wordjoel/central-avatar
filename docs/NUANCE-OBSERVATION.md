# Referência funcional — análise da Nuance Labs

> Documento de análise **funcional e pública**. Nenhum código, modelo, marca, personagem, imagem ou ativo da
> Nuance Labs foi copiado, baixado ou reutilizado. O que segue foi lido de documentação pública e material de
> divulgação, e está separado em **observado**, **hipótese** e **como implementamos**.
>
> Fontes consultadas em 06/12/2026:
> - https://www.nuancelabs.ai/ · https://home.nuancelabs.ai/
> - https://www.nuancelabs.ai/research/meet-emma-the-first-nuplex-persona
> - https://docs.nuancelabs.ai/ (visão geral e FAQ)
> - https://docs.nuancelabs.ai/js-sdk · https://docs.nuancelabs.ai/reference/js-sdk
> - https://docs.nuancelabs.ai/connect
> - Resumo de imprensa (i10X, 11/11/2026) — usado apenas como contexto secundário.

---

## 1. O que é observável

### 1.1 Modelo e apresentação

| Observação | Fonte |
| --- | --- |
| Produto baseado em "Nuplex 1.0", descrito como modelo fundacional **áudio-visual full-duplex** (ouve, vê, raciocina, fala e expressa no mesmo instante). | site + página de pesquisa |
| Primeira persona pública: **Emma**, com rosto e voz licenciados de uma atriz real. | página "Meet Emma" |
| A persona é entregue como **vídeo + áudio** em uma chamada (o SDK expõe `videoTrack` e `audioTrack` para anexar a `<video>`/`<audio>`). | docs/js-sdk, reference |
| Estado `avatar-ready` = o primeiro quadro de vídeo chegou ao cliente; o áudio fica **mudo até esse momento** para os buffers aquecerem, e só é liberado quando pronto. | reference/js-sdk |
| `avatar-presented` indica que a persona está visível; `startOn` escolhe entre "first-frame" e "full-quality" (a qualidade pode ficar macia nos primeiros segundos). | docs/js-sdk |
| Não é possível trazer o próprio avatar nem a própria voz: rosto, voz e movimento são gerados juntos. | FAQ |
| Idioma: **somente inglês**. | FAQ |

### 1.2 Máquina de estados comunicada pelo SDK

`state-changed` com `connecting`, `queued`, `connected`, `disconnected`, `failed`; além de
`session-created`, `avatar-preparing` (pode levar até ~30 s), `tracks-changed`, `avatar-ready`,
`avatar-presented`, `speaking-changed`, `time-remaining`, `network-changed` (`good`/`poor`/`lost`),
`join-slow` (após 10 s), `link-poor`, `mic-silent-changed`, `microphone-changed`, `camera-changed`,
`session-ended`.

Taxonomia de erros: `ApiError`, `ActiveSessionError`, `MediaAccessError`, `PolicyCurfewError`,
`LegalRequiredError`, `MaintenanceError`, `WebRTCUnavailableError`, `JoinTimeoutError`.

### 1.3 Turnos, interrupção e escuta ativa

- A persona **decide** quando o usuário terminou de falar e quando se deixar interromper; o integrador não muda
  isso.
- Depois das primeiras respostas, um "mm-hmm" ou "yeah" do usuário **mantém** a persona falando; outras palavras
  a **interrompem**.
- Divulgação de recursos: "active listening" (acenos, interjeições, backchanneling), "gaze as a turn-taking
  signal" (olhar como sinal de troca de turno).
- Meta declarada: **500 ms como piso rígido** de latência conversacional.
- Pesquisa própria: sobreposição do momento de resposta humana em **89%** de 1.785 perguntas (número da empresa,
  não auditado de forma independente).

### 1.4 Integração e operação

- O servidor do cliente emite um **token de sessão**; a `api key` nunca chega ao navegador.
- Configuração vai no token: prompt da persona (nome, papel, fatos), ferramentas, `max_session_seconds`,
  `timezone`, `cameraFacing`, tamanho de captura de vídeo.
- O transporte é **WebRTC** (sala via LiveKit); a persona publica trilhas de áudio e vídeo.
- LLM próprio para conversa; o LLM do cliente pode ser usado **como ferramenta**, não como cérebro principal.
- Política de uso: sem clonagem de pessoas, sem "AI girlfriends", sem menores (fonte secundária de imprensa).

---

## 2. Hipóteses (não observadas)

| Hipótese | Por que não é fato |
| --- | --- |
| O vídeo é **gerado por modelo** quadro a quadro, não por um rig 3D animado. | A documentação fala em "gerar rosto, voz e movimento juntos", mas não descreve a técnica. |
| A latência de 500 ms se aplica ao caminho completo (áudio do usuário → primeiro quadro/voz). | Não há detalhamento de medição. |
| O estado "queued" indica fila de capacidade compartilhada. | Inferência a partir do texto "shared capacity". |
| A sincronização labial é consequência do modelo audiovisual, não de um viseme pipeline. | Não documentado. |
| A persona usa o olhar para antecipar o turno a partir da câmera do usuário. | O site sugere "gaze as a turn-taking signal"; a implementação não é pública. |

Nada disso foi assumido como requisito de engenharia.

---

## 3. Como o Central ON Avatar se posiciona

| Capacidade observada na referência | Nossa implementação no MVP | Estado |
| --- | --- | --- |
| Rosto que se move durante a fala | Rig 3D paramétrico próprio (Three.js) com 18 parâmetros de pose | ✅ |
| Sincronização labial | 12 visemas por grafema + reancoragem por `boundary` da síntese | ✅ |
| Expressões faciais (felicidade, surpresa, dúvida, atenção, tristeza) | Mistura ponderada de expressões + piscadas, sacadas e respiração | ✅ |
| Escuta ativa (acenos, inclinação) | Estado `listening` com acenos periódicos e olhar no interlocutor | ✅ (visual) |
| Estados connecting/connected/falha | `idle`, `listening`, `thinking`, `speaking`, `interrupted`, `error` | ✅ |
| Interrupção da fala | Barge-in por voz + botão "Interromper" | ✅ |
| Voz humanizada | Web Speech API do dispositivo (pt-BR) | ✅ (qualidade varia por dispositivo) |
| Turnos decididos pelo modelo | Turnos explícitos (fim de fala detectado pelo STT) | ⚠️ diferente por design |
| Sobreposição total (full-duplex) | Não implementado | ⏳ |
| Vídeo fotorrealista em streaming | Não implementado (avatar 3D, não vídeo) | ⏳ |
| WebRTC/LiveKit | Não implementado (áudio local + HTTP) | ⏳ |
| Persona com ferramentas | Registro de tools + exposição no contrato do Hermes | ✅ (código) |
| Token de sessão no servidor | Chave do Hermes só no servidor; sem sessão de usuário ainda | ⚠️ parcial |
| Multilíngue | pt-BR verificado; en/es/fr dependem de vozes do dispositivo | ⚠️ parcial |
| Avatar personalizável pelo cliente | **Avatar Studio** completo (a referência não permite) | ✅ (diferencial) |
| Voz escolhível | Voz do dispositivo selecionável | ✅ |
| Custo por sessão | Sem GPU de servidor; custo marginal ~0 no MVP | ✅ (diferencial) |

### Diferenças arquiteturais conscientes

1. **Pipeline em vez de modelo único.** A referência usa um modelo audiovisual; usamos STT → orquestrador → TTS →
   animação. Isso custa naturalidade em sobreposição e turnos, mas permite trocar qualquer peça, operar sem GPU e
   rodar em qualquer navegador.
2. **Rig 3D em vez de vídeo gerado.** Não atravessa o "uncanny valley" como vídeo fotorrealista, mas é auditável,
   determinístico, multilíngue e sem custo de inferência por sessão.
3. **Avatar configurável pelo cliente.** A referência recusa avatar próprio por risco de impersonação; aqui o rig
   é paramétrico (não é upload de foto de pessoa real), o que reduz esse risco — e ainda assim exige política de
   uso.
4. **Latência.** Medimos o que temos: a resposta do orquestrador local fica na casa de poucos milissegundos, mas a
   **percepção** inclui STT do navegador + TTS. Não afirmamos 500 ms ponta a ponta.

---

## 4. Comportamentos que decidimos deliberadamente não copiar

- Turnos decididos por um modelo opaco (sem controle do operador).
- Restrição a um único idioma.
- Recusa de personalização visual.
- Fila de capacidade que pode encerrar sessões do usuário.

---

## 5. O que precisa ser observado ao vivo (pendente)

Estes itens só podem ser avaliados assistindo à persona pública em execução, o que **não foi feito** nesta etapa:

- Suavidade real da transição entre escuta e fala.
- Frequência e naturalidade dos backchannels ("mm-hmm").
- Qualidade do vídeo nos primeiros segundos (`startOn: full-quality`).
- Comportamento em rede ruim (`link-poor`, `avatar-preparing` longo).
- Sensação de latência em comparação com o nosso pipeline.

Registrar essas observações é pré-requisito para a próxima iteração de naturalidade — sem elas, qualquer ajuste
seria palpite.
