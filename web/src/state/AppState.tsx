import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AvatarConfig, ConversationRecord, LanguageInfo, ProviderStatus, RuntimeInfo } from '@shared/types';
import { api } from '../api/client';

const SELECTED_KEY = 'central-on-avatar:selected-avatar';

export interface AppContextValue {
  avatars: AvatarConfig[];
  conversations: Array<ConversationRecord & { messageCount: number }>;
  languages: LanguageInfo[];
  runtime: RuntimeInfo | null;
  provider: ProviderStatus | null;
  selectedId: string | null;
  selected: AvatarConfig | null;
  loading: boolean;
  error: string | null;
  selectAvatar: (id: string) => void;
  refresh: () => Promise<void>;
  refreshConversations: () => Promise<void>;
  createAvatar: (base?: Partial<AvatarConfig>) => Promise<AvatarConfig>;
  saveAvatar: (avatar: AvatarConfig) => Promise<AvatarConfig>;
  removeAvatar: (id: string) => Promise<void>;
  setError: (message: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }): JSX.Element {
  const [avatars, setAvatars] = useState<AvatarConfig[]>([]);
  const [conversations, setConversations] = useState<Array<ConversationRecord & { messageCount: number }>>([]);
  const [languages, setLanguages] = useState<LanguageInfo[]>([]);
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem(SELECTED_KEY));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [avatarList, runtimeInfo, languageData] = await Promise.all([
        api.avatars.list(),
        api.runtime(),
        api.languages(),
      ]);
      setAvatars(avatarList);
      setRuntime(runtimeInfo);
      setLanguages(languageData.languages);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar a plataforma.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await api.conversations.list());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar o histórico.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshConversations();
  }, [refresh, refreshConversations]);

  useEffect(() => {
    if (avatars.length === 0) return;
    if (!selectedId || !avatars.some((avatar) => avatar.id === selectedId)) {
      setSelectedId(avatars[0].id);
    }
  }, [avatars, selectedId]);

  const selectAvatar = useCallback((id: string) => {
    setSelectedId(id);
    localStorage.setItem(SELECTED_KEY, id);
  }, []);

  const createAvatar = useCallback(
    async (base?: Partial<AvatarConfig>) => {
      const selectedAvatar = avatars.find((avatar) => avatar.id === selectedId);
      const avatar = await api.avatars.create({
        name: base?.name ?? `Novo avatar ${avatars.length + 1}`,
        appearance: base?.appearance ?? selectedAvatar?.appearance,
        personality: base?.personality ?? selectedAvatar?.personality,
        voice: base?.voice ?? selectedAvatar?.voice,
      });
      setAvatars((current) => [...current, avatar]);
      selectAvatar(avatar.id);
      return avatar;
    },
    [avatars, selectedId, selectAvatar],
  );

  const saveAvatar = useCallback(
    async (avatar: AvatarConfig) => {
      const saved = await api.avatars.update(avatar);
      setAvatars((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      return saved;
    },
    [],
  );

  const removeAvatar = useCallback(
    async (id: string) => {
      await api.avatars.remove(id);
      setAvatars((current) => current.filter((avatar) => avatar.id !== id));
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId],
  );

  const selected = useMemo(
    () => avatars.find((avatar) => avatar.id === selectedId) ?? null,
    [avatars, selectedId],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      avatars,
      conversations,
      languages,
      runtime,
      provider: runtime?.provider ?? null,
      selectedId,
      selected,
      loading,
      error,
      selectAvatar,
      refresh,
      refreshConversations,
      createAvatar,
      saveAvatar,
      removeAvatar,
      setError,
    }),
    [
      avatars,
      conversations,
      languages,
      runtime,
      selectedId,
      selected,
      loading,
      error,
      selectAvatar,
      refresh,
      refreshConversations,
      createAvatar,
      saveAvatar,
      removeAvatar,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp deve ser usado dentro de AppStateProvider');
  return context;
}
