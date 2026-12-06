import type { ToolCallRecord } from '../../../shared/types';

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>) => string | Promise<string>;
}

/**
 * Avaliador aritmético seguro (shunting-yard). Não usa eval/new Function.
 * Suporta + - * / % ( ) e números decimais com ponto ou vírgula.
 */
export function safeEvaluate(expression: string): number {
  const normalized = expression.replace(/,/g, '.').replace(/\s+/g, '');
  const tokens = normalized.match(/\d+(?:\.\d+)?|[+\-*/%()]/g);
  if (!tokens || tokens.join('') !== normalized) throw new Error('expressão inválida');

  const output: number[] = [];
  const operators: string[] = [];
  const precedence: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };
  let expectOperand = true;

  for (const token of tokens) {
    if (/^\d/.test(token)) {
      output.push(Number(token));
      expectOperand = false;
      continue;
    }
    if (token === '(') {
      operators.push(token);
      expectOperand = true;
      continue;
    }
    if (token === ')') {
      while (operators.length > 0 && operators[operators.length - 1] !== '(') {
        applyOperator(output, operators.pop() as string);
      }
      if (operators.pop() !== '(') throw new Error('parênteses desbalanceados');
      expectOperand = false;
      continue;
    }
    // operador binário
    if (expectOperand && (token === '-' || token === '+')) {
      output.push(0);
    }
    while (
      operators.length > 0 &&
      operators[operators.length - 1] !== '(' &&
      precedence[operators[operators.length - 1]] >= precedence[token]
    ) {
      applyOperator(output, operators.pop() as string);
    }
    operators.push(token);
    expectOperand = true;
  }

  while (operators.length > 0) {
    const operator = operators.pop() as string;
    if (operator === '(') throw new Error('parênteses desbalanceados');
    applyOperator(output, operator);
  }

  if (output.length !== 1 || !Number.isFinite(output[0])) throw new Error('expressão inválida');
  return output[0];
}

function applyOperator(output: number[], operator: string): void {
  const right = output.pop();
  const left = output.pop();
  if (left === undefined || right === undefined) throw new Error('expressão inválida');
  switch (operator) {
    case '+':
      output.push(left + right);
      break;
    case '-':
      output.push(left - right);
      break;
    case '*':
      output.push(left * right);
      break;
    case '/':
      if (right === 0) throw new Error('divisão por zero');
      output.push(left / right);
      break;
    case '%':
      output.push(left % right);
      break;
    default:
      throw new Error(`operador desconhecido: ${operator}`);
  }
}

export const tools: ToolDefinition[] = [
  {
    name: 'current_time',
    description: 'Retorna a data e hora atuais no fuso informado.',
    parameters: { type: 'object', properties: { timezone: { type: 'string' } }, required: [] },
    run: (args) => {
      const timezone = typeof args.timezone === 'string' ? args.timezone : 'America/Sao_Paulo';
      const formatter = new Intl.DateTimeFormat('pt-BR', {
        timeZone: timezone,
        dateStyle: 'full',
        timeStyle: 'short',
      });
      return formatter.format(new Date());
    },
  },
  {
    name: 'calculate',
    description: 'Calcula uma expressão aritmética simples.',
    parameters: {
      type: 'object',
      properties: { expression: { type: 'string' } },
      required: ['expression'],
    },
    run: (args) => {
      const expression = typeof args.expression === 'string' ? args.expression : '';
      const result = safeEvaluate(expression);
      return `${expression} = ${Number.isInteger(result) ? result : Number(result.toFixed(6))}`;
    },
  },
  {
    name: 'platform_capabilities',
    description: 'Lista o que a plataforma Central ON Avatar consegue fazer hoje.',
    parameters: { type: 'object', properties: {}, required: [] },
    run: () =>
      [
        'Avatares 3D paramétricos com expressões e sincronização labial',
        'Reconhecimento de fala do navegador em português brasileiro',
        'Síntese de voz com interrupção pelo usuário',
        'Memória de conversa por sessão',
        'Integração desacoplada com o orquestrador Hermes',
      ].join('; '),
  },
];

export function toolSpecs(): Array<Pick<ToolDefinition, 'name' | 'description' | 'parameters'>> {
  return tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

export async function runTool(name: string, args: Record<string, unknown> = {}): Promise<ToolCallRecord> {
  const tool = tools.find((item) => item.name === name);
  if (!tool) throw new Error(`ferramenta desconhecida: ${name}`);
  const result = await tool.run(args);
  return { name, args, result };
}
