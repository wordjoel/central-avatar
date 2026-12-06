# Avatar fotorrealista — como funciona e como calibrar

O palco fotorrealista usa **três fotos do mesmo retrato**, pixel-alinhadas, e as mistura na GPU quadro a quadro:

| Textura | Papel |
| --- | --- |
| `src` | repouso: boca fechada, olhos abertos |
| `variants.open` | boca aberta como se falasse "ah" |
| `variants.closed` | olhos fechados |

Todas são amostradas com o **mesmo uv**. Como as variantes só diferem na boca e nos olhos, misturá-las com uma
máscara suave equivale a um morph real de boca e pálpebra — não há boca desenhada por código nem textura inventada.
Por cima disso, um warp gaussiano (22 pontos) move cabeça, lábios, sobrancelhas e íris, o que dá volume e evita a
sensação de "foto parada".

Nada é gerado em tempo real no servidor: o navegador baixa 3 JPEGs e anima em WebGL.

## Por que não é um modelo neural

Reencenação fotorrealista de vídeo (SadTalker, LivePortrait e afins) exige GPU no servidor, modelos de terceiros e
um pipeline de vídeo por sessão. O projeto proíbe depender de GPU NVIDIA local e de ativos/modelos de terceiros, então
o caminho adotado é **morph + warp**, que roda em qualquer máquina com WebGL. As limitações estão no fim deste arquivo.

## Onde ficam os ativos

```
web/public/portraits/
├── clinical.jpg · clinical-open.jpg · clinical-closed.jpg   # Kenji
├── copper.jpg   · copper-open.jpg   · copper-closed.jpg     # Íris
└── noir.jpg     · noir-open.jpg     · noir-closed.jpg       # Naia
```

Todos os retratos foram gerados para este projeto; nenhuma foto de terceiros é usada. Cada `PortraitPreset`
declara `credit` e a proporção da imagem.

## Calibração facial

`shared/portraits.ts` guarda as âncoras normalizadas (0..1, origem no canto superior esquerdo):

```
faceX, eyeY, browY, mouthY, chinY,
eyeOffsetX, mouthHalfWidth, jawHalfWidth, eyeRadius,
frameFocusY, frameScale
```

As âncoras de olhos e boca **não devem ser estimadas a olho**: elas são medidas pela diferença entre o retrato de
repouso e as variantes. Procedimento usado para os três avatares atuais:

1. sirva o app (`npm run dev`) e abra qualquer página;
2. no console do navegador, rode o script abaixo trocando `"copper"` pelo nome do ativo;
3. copie `mouth`, `eyeL` e `eyeR` para a calibração:

```js
// console do navegador, com o app rodando na mesma origem
const base = 'copper';
const W = 880, H = 1184, S = 4, BW = W / S, BH = H / S;
const load = (src) => new Promise((res) => { const i = new Image(); i.src = src; i.onload = () => res(i); });
const pixels = (img) => { const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, W, H).data; };
const blocks = (a, b) => { const out = new Float32Array(BW * BH);
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) { let sum = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (((by * S + y) * W) + (bx * S + x)) * 4;
      sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); }
    out[by * BW + bx] = sum / (S * S * 3); } return out; };
const components = (d, T) => { const seen = new Uint8Array(BW * BH); const comps = [];
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) { const start = by * BW + bx;
    if (seen[start] || d[start] < T) continue; const stack = [start]; seen[start] = 1;
    let n = 0, sx = 0, sy = 0, minX = bx, maxX = bx, minY = by, maxY = by;
    while (stack.length) { const p = stack.pop(), py = (p / BW) | 0, px = p % BW;
      n++; sx += px; sy += py; minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const ny = py + oy, nx = px + ox;
        if (ny < 0 || ny >= BH || nx < 0 || nx >= BW) continue; const q = ny * BW + nx;
        if (seen[q] || d[q] < T) continue; seen[q] = 1; stack.push(q); } }
    if (n >= 12) comps.push({ n, cx: +((sx / n) * S / W).toFixed(4), cy: +((sy / n) * S / H).toFixed(4),
      x0: +(minX * S / W).toFixed(4), x1: +((maxX + 1) * S / W).toFixed(4),
      y0: +(minY * S / H).toFixed(4), y1: +((maxY + 1) * S / H).toFixed(4) }); }
  return comps.sort((a, b) => b.n - a.n).slice(0, 4); };
const a = pixels(await load(`/portraits/${base}.jpg`));
console.table(components(blocks(a, pixels(await load(`/portraits/${base}-open.jpg`))), 35));   // boca
console.table(components(blocks(a, pixels(await load(`/portraits/${base}-closed.jpg`))), 35)); // olhos
```

Leitura do resultado: o maior aglomerado da primeira tabela é a boca (`cx`, `cy`, meia-largura =
`(x1 - x0) / 2`); na segunda, os dois maiores aglomerados são os olhos — `faceX` é a média dos `cx`,
`eyeOffsetX` é metade da distância entre eles, `eyeRadius` é ~metade da largura do aglomerado.

## Adicionar um retrato novo

1. gere o retrato frontal (boca fechada, olhos abertos, rosto centralizado, luz uniforme);
2. gere as duas variantes **a partir dele** pedindo que só a boca (ou só os olhos) mude e que enquadramento,
   identidade, cabelo, fundo e luz fiquem idênticos;
3. confirme o alinhamento: o deslocamento ótimo entre as imagens deve ser `(0, 0)`. O script de calibração acima
   pode ser adaptado para uma busca de deslocamento (-6..6 px); se o erro médio subir muito, gere a variante de novo;
4. meça as âncoras com o procedimento acima, preencha um `PortraitPreset` em `shared/portraits.ts` e salve as
   imagens em `web/public/portraits/`;
5. no Avatar Studio, escolha o retrato; o palco troca de motor sozinho.

## Limitações declaradas

- **Um único formato de boca aberta.** A amplitude do morph é contínua (0..1), mas a forma é sempre a mesma —
  não há visemas "O", "E" ou "U" com geometria própria. O warp dos cantos da boca e dos lábios dá variedade
  suficiente para leitura, não precisão articulatória.
- **Cabeça com rotação limitada.** O warp simula yaw/pitch/nod em poucos graus. Além disso a foto "escorrega".
- **A pálpebra vem da variante.** Piscar é morph; piscada parcial é uma mistura das duas fotos, o que funciona bem
  nesse intervalo curto (≈160 ms), mas não é um rig de pálpebra.
- **Precisa de foto frontal e bem iluminada.** Perfil, cabeça inclinada ou sombra dura quebram a calibração.
- **Não é vídeo neural.** Para reencenação de corpo inteiro, gestos e visemas reais é necessário um serviço com GPU
  (próxima etapa, com contrato próprio e custo por minuto).

## Testes

`tests/portrait-warp.test.ts` cobre a parte determinística: validade da biblioteca de retratos (presets, caminhos,
ordem das âncoras), deformação por pose (boca, sorriso, olhar, sobrancelhas), ausência de deslocamento na pose
neutra, limite de pontos do shader e enquadramento (janela sempre dentro da imagem, rosto centralizado).
Morph e pálpebra foram verificados visualmente no navegador; ver `docs/TESTING.md`.
