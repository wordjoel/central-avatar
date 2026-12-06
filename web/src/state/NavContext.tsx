import { createContext, useContext } from 'react';

export type SectionId =
  | 'dashboard'
  | 'studio'
  | 'library'
  | 'room'
  | 'voice'
  | 'personality'
  | 'languages'
  | 'integrations'
  | 'history'
  | 'admin';

export interface NavValue {
  section: SectionId;
  go: (section: SectionId) => void;
}

export const NavContext = createContext<NavValue>({ section: 'dashboard', go: () => undefined });

export function useNav(): NavValue {
  return useContext(NavContext);
}

export const SECTIONS: Array<{ id: SectionId; label: string; description: string; icon: string }> = [
  { id: 'dashboard', label: 'Dashboard', description: 'Visão geral da plataforma', icon: '◉' },
  { id: 'studio', label: 'Avatar Studio', description: 'Criação e personalização', icon: '✦' },
  { id: 'library', label: 'Biblioteca', description: 'Avatares disponíveis', icon: '▤' },
  { id: 'room', label: 'Sala de conversa', description: 'Conversa por voz em tempo real', icon: '◍' },
  { id: 'voice', label: 'Voz', description: 'Reconhecimento e síntese', icon: '◈' },
  { id: 'personality', label: 'Personalidade', description: 'Comportamento do avatar', icon: '❖' },
  { id: 'languages', label: 'Idiomas', description: 'Cobertura linguística', icon: '⌘' },
  { id: 'integrations', label: 'Integrações', description: 'Hermes e motores externos', icon: '⇄' },
  { id: 'history', label: 'Histórico', description: 'Conversas registradas', icon: '⟲' },
  { id: 'admin', label: 'Administração', description: 'Operação e diagnóstico', icon: '⚙' },
];
