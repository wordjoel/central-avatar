/**
 * Perfis dos modelos de avatar que o mercado usa para lip sync / reencenação.
 *
 * Este arquivo é **material de decisão**, não uma integração: nada aqui é chamado em
 * tempo de execução e nenhum peso/modelo é distribuído pelo projeto. O objetivo é
 * registrar, com as licenças conferidas na fonte, o que cada família de modelo oferece
 * e o que dela foi aproveitado no desenho do motor deste repositório.
 *
 * Licenças conferidas nos repositórios oficiais em dez/2026 (README/LICENSE de cada um).
 */

export type CommercialUse = 'allowed' | 'conditional' | 'blocked';

export interface RenderProfileLicense {
  /** Identificador da licença, como aparece no repositório. */
  name: string;
  commercial: CommercialUse;
  /** Condição ou impedimento para uso comercial, em uma frase. */
  note: string;
  /** Situação dos pesos pré-treinados, que costumam ter termos próprios. */
  weights: string;
}

export type RenderProfileId = 'wav2lip' | 'musetalk' | 'liveportrait' | 'faster-liveportrait';

export interface RenderProfile {
  id: RenderProfileId;
  label: string;
  family: 'lip-sync' | 'reencenação';
  /** O que move o rosto. */
  drivenBy: string;
  /** Região da imagem que o modelo realmente reescreve. */
  edits: string;
  /** Como o quadro final é recomposto. */
  compositing: string;
  hardware: string;
  throughput: string;
  /** Janela de áudio/vídeo que o adaptador precisa entregar por bloco. */
  chunk: { minMs: number; lookaheadMs: number } | null;
  license: RenderProfileLicense;
  /** O que foi aproveitado daqui no desenho deste projeto. */
  contributes: string[];
  caveats: string[];
  docsUrl: string;
  /** Nunca vira `true` sem um serviço real, testado e licenciado. */
  integrated: false;
}

export const RENDER_PROFILES: RenderProfile[] = [
  {
    id: 'wav2lip',
    label: 'Wav2Lip',
    family: 'lip-sync',
    drivenBy: 'áudio + vídeo de origem',
    edits: 'somente a boca, dentro de um recorte facial',
    compositing:
      'recorte do rosto por frame → geração dos frames da boca → colagem de volta no vídeo original (paste-back), preservando o resto da cena',
    hardware: 'GPU única (V100/3090), sem requisito de tempo real',
    throughput: 'processamento em lote; não é interativo',
    chunk: { minMs: 2000, lookaheadMs: 500 },
    license: {
      name: 'Uso restrito (pesquisa/pessoal)',
      commercial: 'blocked',
      note: 'O README proíbe qualquer uso comercial; os autores direcionam integrações comerciais para modelos/serviços posteriores.',
      weights: 'Os pesos publicados herdam a mesma restrição.',
    },
    contributes: [
      'o “lip-sync expert”: um discriminador treinado para julgar sincronia é o que separa boca plausível de boca sincronizada — a métrica certa é temporal, não visual',
      'editar só a região da boca e colar de volta: o resto do quadro nunca é regenerado',
      'dar contexto temporal ao áudio (janela de mel), em vez de animar frame a frame',
    ],
    caveats: [
      'licença impede uso comercial — é referência de pesquisa, não base de produto',
      'resolução baixa na região da boca e artefatos em perfis extremos',
      'exige detector facial e vídeo de origem; não anima uma foto parada sozinho',
    ],
    docsUrl: 'https://github.com/Rudrabha/Wav2Lip',
    integrated: false,
  },
  {
    id: 'musetalk',
    label: 'MuseTalk',
    family: 'lip-sync',
    drivenBy: 'áudio + vídeo de origem',
    edits: 'metade inferior do rosto, por máscara',
    compositing:
      'inpainting no espaço latente dentro da máscara facial e composição com o quadro original',
    hardware: 'GPU única (V100 ou equivalente)',
    throughput: '30+ fps a 256×256 na região do rosto',
    chunk: { minMs: 500, lookaheadMs: 200 },
    license: {
      name: 'MIT (código e pesos)',
      commercial: 'conditional',
      note: 'Código MIT e pesos “for any purpose, even commercially”; mas dependências (Whisper, DWPose, S3FD, sd-vae) e os dados de teste têm termos próprios, e os pesos foram treinados com HDTF — o dono do dataset pede contato para comercialização.',
      weights: 'Pesos sob MIT, com a ressalva do dataset de treino.',
    },
    contributes: [
      'máscara de região em vez de recorte retangular: a emenda fica invisível',
      'fila de frames com orçamento de tempo por frame para sustentar tempo real',
      'reaproveitar features de áudio já extraídas (Whisper) em vez de recalcular por frame',
    ],
    caveats: [
      'depende de detector facial cuja licença precisa ser auditada separadamente',
      'qualidade cai em perfis muito inclinados ou oclusões',
      'pesos treinados em dataset com restrição de comercialização',
    ],
    docsUrl: 'https://github.com/TMElyralab/MuseTalk',
    integrated: false,
  },
  {
    id: 'liveportrait',
    label: 'LivePortrait',
    family: 'reencenação',
    drivenBy: 'vídeo de direção (áudio só via JoyVASA)',
    edits: 'rosto inteiro: pose, expressão e olhos',
    compositing:
      'recorte do rosto → warp por keypoints implícitos → geração → paste-back com módulos de stitching para olhos e lábios',
    hardware: 'GPU única; ~12,8 ms por frame em RTX 4090',
    throughput: 'próximo de tempo real na implementação original',
    chunk: null,
    license: {
      name: 'MIT (código)',
      commercial: 'conditional',
      note: 'Código MIT, mas os modelos de detecção facial do InsightFace embarcados são “for non-commercial research purposes only”; o próprio LICENSE manda remover/substituir esses detectores para uso comercial.',
      weights: 'Pesos do LivePortrait sob MIT; detectores InsightFace não comerciais.',
    },
    contributes: [
      'separar pose de expressão: o movimento da cabeça e a expressão são dirigidos por sinais distintos e recombinados',
      'keypoints implícitos aprendidos, em vez de 68 pontos fixos — menos costura visível',
      'stitching dedicado para olhos e lábios, que são as regiões que mais quebram no paste-back',
    ],
    caveats: [
      'é dirigido por vídeo, não por áudio: para fala precisa de um gerador de movimento (JoyVASA)',
      'detector InsightFace não comercial — trocar por MediaPipe/outro antes de vender',
      'não é um modelo de lip sync: sincronia labial vem do sinal de direção',
    ],
    docsUrl: 'https://github.com/KwaiVGI/LivePortrait',
    integrated: false,
  },
  {
    id: 'faster-liveportrait',
    label: 'FasterLivePortrait',
    family: 'reencenação',
    drivenBy: 'vídeo, imagem, áudio (JoyVASA) ou texto (Kokoro-82M)',
    edits: 'rosto inteiro, com controle de região de animação',
    compositing: 'mesmo paste-back do LivePortrait, otimizado em CUDA/torchgeometry',
    hardware: 'GPU NVIDIA (TensorRT) ou ONNX Runtime',
    throughput: '30+ fps em RTX 3090 com TensorRT, incluindo pré e pós-processamento',
    chunk: { minMs: 200, lookaheadMs: 120 },
    license: {
      name: 'MIT (código)',
      commercial: 'conditional',
      note: 'Código MIT com aviso explícito de que os arquivos de modelo não são cobertos por essa licença; a cadeia inclui LivePortrait, JoyVASA, Kokoro e detectores faciais, cada um com seus termos.',
      weights: 'Fora da licença do código; auditar por modelo antes de uso comercial.',
    },
    contributes: [
      'meta de latência explícita por frame, medida com pré e pós-processamento (não só inferência)',
      'dois runtimes para o mesmo modelo (ONNX e TensorRT): o adaptador não deve assumir um backend só',
      'MediaPipe como alternativa ao InsightFace — resolve a restrição de licença do detector',
      'API/WebUI servindo o modelo, que é exatamente o formato do renderizador `remote`',
    ],
    caveats: [
      'a meta de 30 fps depende de GPU NVIDIA e TensorRT',
      'quatro licenças em cadeia para auditar antes de qualquer uso comercial',
      'projeto comunitário sobre o LivePortrait: acompanha a versão upstream',
    ],
    docsUrl: 'https://github.com/warmshao/FasterLivePortrait',
    integrated: false,
  },
];

export function findRenderProfile(id: string): RenderProfile | null {
  return RENDER_PROFILES.find((profile) => profile.id === id) ?? null;
}
