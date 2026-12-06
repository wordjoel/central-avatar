import type { ProviderStatus } from '../../../shared/types';
import { config } from '../config';
import { HermesError, HermesOrchestrator } from './hermes';
import { LocalOrchestrator } from './local';
import type { Orchestrator } from './types';

const local = new LocalOrchestrator();
const hermes = new HermesOrchestrator();

export function isHermesConfigured(): boolean {
  return config.hermes.baseUrl !== '';
}

export function getOrchestrator(): Orchestrator {
  if (config.hermes.mode === 'local') return local;
  if (config.hermes.mode === 'hermes') {
    if (!isHermesConfigured()) {
      throw new HermesError(
        'HERMES_MODE=hermes exige HERMES_BASE_URL definido. A integração não foi simulada.',
        503,
        'hermes_not_configured',
      );
    }
    return hermes;
  }
  return isHermesConfigured() ? hermes : local;
}

export function getProviderStatus(): ProviderStatus {
  if (config.hermes.mode === 'local') {
    return {
      ...local.describe(),
      detail: 'HERMES_MODE=local: o modo local foi forçado por configuração. O Hermes não é chamado.',
    };
  }
  return isHermesConfigured() ? hermes.describe() : local.describe();
}

export { HermesError };
export type { Orchestrator };
