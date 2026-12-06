import type { Emotion, LanguageCode, ProviderStatus, ToolCallRecord } from '../../../shared/types';
import { config } from '../config';
import { runTool } from '../tools/registry';
import type { Orchestrator, OrchestratorInput, OrchestratorOutput } from './types';

type Intent = 'greeting' | 'intro' | 'help' | 'time' | 'math' | 'name' | 'thanks' | 'farewell' | 'fallback';

interface PhraseSet {
  greeting: (name: string, role: string) => string;
  intro: (name: string, role: string) => string;
  help: string;
  nameKnown: (name: string) => string;
  nameUnknown: string;
  thanks: string;
  farewell: string;
  fallbacks: string[];
  timePrefix: string;
  mathPrefix: string;
  mathError: string;
}

const PHRASES: Record<LanguageCode, PhraseSet> = {
  'pt-BR': {
    greeting: (name, role) => `Olá! Eu sou ${name}, ${role.toLowerCase()}. Como posso ajudar você hoje?`,
    intro: (name, role) =>
      `Sou ${name}, ${role.toLowerCase()}, um avatar da plataforma Central ON Avatar. Consigo ouvir você, pensar e responder em voz alta.`,
    help: 'Posso conversar por voz, responder perguntas, lembrar do que você me contou nesta sessão e executar tarefas simples como consultar a hora.',
    nameKnown: (name) => `Você disse que se chama ${name}. Quer continuar de onde paramos?`,
    nameUnknown: 'Ainda não sei seu nome. Pode me dizer como prefere ser chamado?',
    thanks: 'Fico feliz em ajudar. Precisa de mais alguma coisa?',
    farewell: 'Foi ótimo conversar com você. Até a próxima!',
    fallbacks: [
      'Entendi. Pode me contar um pouco mais sobre isso?',
      'Certo. O que exatamente você gostaria que eu fizesse a respeito?',
      'Anotei aqui. Quer que eu detalhe o próximo passo?',
      'Faz sentido. Prefere que eu responda de forma curta ou detalhada?',
    ],
    timePrefix: 'Agora são',
    mathPrefix: 'O resultado é',
    mathError: 'Não consegui calcular essa expressão. Pode repetir os números?',
  },
  'en-US': {
    greeting: (name, role) => `Hello! I'm ${name}, a ${role.toLowerCase()}. How can I help you today?`,
    intro: (name, role) =>
      `I'm ${name}, ${role.toLowerCase()}, an avatar from the Central ON Avatar platform. I can hear you, think and answer out loud.`,
    help: 'I can talk by voice, answer questions, remember what you told me in this session and run simple tasks such as telling the time.',
    nameKnown: (name) => `You told me your name is ${name}. Shall we continue where we left off?`,
    nameUnknown: "I don't know your name yet. How would you like me to call you?",
    thanks: 'Happy to help. Anything else?',
    farewell: 'It was great talking to you. See you next time!',
    fallbacks: [
      'Got it. Could you tell me a bit more about that?',
      'Alright. What exactly would you like me to do about it?',
      'Noted. Should I walk you through the next step?',
    ],
    timePrefix: 'It is now',
    mathPrefix: 'The result is',
    mathError: "I couldn't compute that expression. Could you repeat the numbers?",
  },
  'es-ES': {
    greeting: (name, role) => `¡Hola! Soy ${name}, ${role.toLowerCase()}. ¿Cómo puedo ayudarte hoy?`,
    intro: (name, role) =>
      `Soy ${name}, ${role.toLowerCase()}, un avatar de la plataforma Central ON Avatar. Puedo escucharte, pensar y responder en voz alta.`,
    help: 'Puedo conversar por voz, responder preguntas, recordar lo que me contaste en esta sesión y ejecutar tareas simples como consultar la hora.',
    nameKnown: (name) => `Me dijiste que te llamas ${name}. ¿Seguimos donde lo dejamos?`,
    nameUnknown: 'Todavía no sé tu nombre. ¿Cómo prefieres que te llame?',
    thanks: 'Con gusto. ¿Necesitas algo más?',
    farewell: 'Fue un placer hablar contigo. ¡Hasta pronto!',
    fallbacks: ['Entendido. ¿Puedes contarme un poco más?', 'De acuerdo. ¿Qué te gustaría que hiciera exactamente?'],
    timePrefix: 'Ahora son las',
    mathPrefix: 'El resultado es',
    mathError: 'No pude calcular esa expresión. ¿Puedes repetir los números?',
  },
  'fr-FR': {
    greeting: (name, role) => `Bonjour ! Je suis ${name}, ${role.toLowerCase()}. Comment puis-je vous aider aujourd'hui ?`,
    intro: (name, role) =>
      `Je suis ${name}, ${role.toLowerCase()}, un avatar de la plateforme Central ON Avatar. Je peux vous écouter, réfléchir et répondre à voix haute.`,
    help: "Je peux converser par la voix, répondre à des questions, retenir ce que vous m'avez dit dans cette session et exécuter des tâches simples comme donner l'heure.",
    nameKnown: (name) => `Vous m'avez dit vous appeler ${name}. On reprend où nous en étions ?`,
    nameUnknown: "Je ne connais pas encore votre nom. Comment souhaitez-vous que je vous appelle ?",
    thanks: 'Avec plaisir. Autre chose ?',
    farewell: 'C\'était un plaisir de vous parler. À bientôt !',
    fallbacks: ['D\'accord. Pouvez-vous m\'en dire un peu plus ?', 'Entendu. Que souhaitez-vous que je fasse exactement ?'],
    timePrefix: 'Il est actuellement',
    mathPrefix: 'Le résultat est',
    mathError: "Je n'ai pas pu calculer cette expression. Pouvez-vous répéter les nombres ?",
  },
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectIntent(text: string): Intent {
  const t = normalize(text);
  if (/^(\?+|ok|okay|hm+|hum+)$/.test(t)) return 'fallback';
  if (/\b(oi|ola|opa|bom dia|boa tarde|boa noite|hello|hi|hey|hola|buenos dias|bonjour|salut)\b/.test(t)) return 'greeting';
  if (/\b(tchau|ate logo|ate mais|goodbye|bye|adios|hasta luego|au revoir)\b/.test(t)) return 'farewell';
  if (/\b(obrigad[oa]|valeu|thanks|thank you|gracias|merci)\b/.test(t)) return 'thanks';
  if (/\b(meu nome|minha chamada|como eu me chamo|my name|mi nombre|mon nom)\b/.test(t)) return 'name';
  if (/\b(hora|horas|que horas|data de hoje|que dia|time is it|today|hora es|heure)\b/.test(t)) return 'time';
  if (/\b(quanto (e|eh|vale)|calcule|calcula|quanto da|calculate|cuanto es|combien)\b/.test(t) && /\d/.test(t)) return 'math';
  if (/\d\s*[+\-*/x%]\s*\d/.test(t)) return 'math';
  if (/\b(quem (e|eh) voce|seu nome|o que voce (e|faz)|quem es tu|who are you|your name|quien eres|qui es-tu)\b/.test(t)) return 'intro';
  if (/\b(o que (voce )?pode|voce consegue|ajuda|help|ayuda|aide|capabilities|funcionalidades)\b/.test(t)) return 'help';
  return 'fallback';
}

function extractName(facts: string[]): string | null {
  for (const fact of facts) {
    const match = fact.match(/(?:nome do usuário é|prefere ser chamado de) ([A-Za-zÀ-ÿ]{2,30})/);
    if (match) return match[1];
  }
  return null;
}

/**
 * Respondedor local de CONTINGÊNCIA.
 * Não é o Hermes: é determinístico, sem LLM, e a interface informa isso ao usuário.
 */
export class LocalOrchestrator implements Orchestrator {
  readonly id = 'local-fallback' as const;
  readonly displayName = 'Respondedor local (contingência)';

  describe(): ProviderStatus {
    return {
      mode: 'local-fallback',
      hermesConfigured: false,
      hermesHost: null,
      chatPath: null,
      model: null,
      detail:
        'HERMES_BASE_URL não está definido. O responder local determinístico está ativo; ele não é um LLM e não substitui o Hermes.',
    };
  }

  async respond(input: OrchestratorInput): Promise<OrchestratorOutput> {
    const phrases = PHRASES[input.language] ?? PHRASES['pt-BR'];
    const intent = detectIntent(input.message);
    const toolCalls: ToolCallRecord[] = [];
    let reply: string;
    let emotion: Emotion = 'neutral';

    switch (intent) {
      case 'greeting':
        reply = phrases.greeting(input.avatar.name, input.avatar.personality.role);
        emotion = 'happy';
        break;
      case 'intro':
        reply = `${phrases.intro(input.avatar.name, input.avatar.personality.role)} ${
          config.hermes.baseUrl ? '' : 'Neste momento opero no modo local de contingência, sem o Hermes conectado.'
        }`.trim();
        emotion = 'attention';
        break;
      case 'help':
        reply = phrases.help;
        emotion = 'attention';
        break;
      case 'name': {
        const name = extractName(input.facts);
        reply = name ? phrases.nameKnown(name) : phrases.nameUnknown;
        emotion = name ? 'happy' : 'doubt';
        break;
      }
      case 'time': {
        const record = await runTool('current_time', { timezone: 'America/Sao_Paulo' });
        toolCalls.push(record);
        reply = `${phrases.timePrefix} ${record.result}.`;
        emotion = 'neutral';
        break;
      }
      case 'math': {
        const expression = input.message.match(/[\d.,]+(?:\s*[+\-*/x%]\s*[\d.,]+)+/)?.[0]?.replace(/x/gi, '*');
        if (!expression) {
          reply = phrases.mathError;
          emotion = 'doubt';
          break;
        }
        try {
          const record = await runTool('calculate', { expression });
          toolCalls.push(record);
          reply = `${phrases.mathPrefix} ${record.result.split(' = ')[1]}.`;
          emotion = 'surprise';
        } catch {
          reply = phrases.mathError;
          emotion = 'doubt';
        }
        break;
      }
      case 'thanks':
        reply = phrases.thanks;
        emotion = 'happy';
        break;
      case 'farewell':
        reply = phrases.farewell;
        emotion = 'happy';
        break;
      default: {
        const options = phrases.fallbacks;
        const index = input.history.length % options.length;
        reply = options[index];
        emotion = input.message.trim().endsWith('?') ? 'attention' : 'neutral';
      }
    }

    return { reply, emotion, toolCalls };
  }
}
