import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AvatarConfig, ChatMessage, ConversationRecord, LanguageCode } from '../../shared/types';
import { config } from './config';
import { seedAvatars } from './avatar-schema';

export interface StoreData {
  avatars: AvatarConfig[];
  conversations: ConversationRecord[];
}

let cache: StoreData | null = null;
let cacheMtimeMs = 0;
let writeChain: Promise<void> = Promise.resolve();

function storeFile(): string {
  return path.join(config.dataDir, 'store.json');
}

async function persist(data: StoreData): Promise<void> {
  const file = storeFile();
  const tmp = `${file}.tmp`;
  writeChain = writeChain.then(async () => {
    await mkdir(config.dataDir, { recursive: true });
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await rename(tmp, file);
    try {
      cacheMtimeMs = (await stat(file)).mtimeMs;
    } catch {
      cacheMtimeMs = 0;
    }
  });
  await writeChain;
}

async function readStoreFile(file: string): Promise<StoreData> {
  const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<StoreData>;
  return {
    avatars: Array.isArray(parsed.avatars) && parsed.avatars.length > 0 ? parsed.avatars : seedAvatars(),
    conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
  };
}

async function load(): Promise<StoreData> {
  const file = storeFile();
  if (cache && existsSync(file)) {
    // Outro processo (worker de IA) pode ter gravado no mesmo store.json:
    // se o mtime mudou, relê do disco em vez de servir o cache antigo.
    // Limite conhecido: escritas simultâneas entre processos ainda podem
    // se sobrescrever (read-modify-write sem lock) — migrar p/ PostgreSQL.
    try {
      const { mtimeMs } = await stat(file);
      if (mtimeMs !== cacheMtimeMs) {
        cache = await readStoreFile(file);
        cacheMtimeMs = mtimeMs;
      }
    } catch {
      // arquivo sumiu no meio da leitura; mantém o cache atual
    }
    return cache;
  }
  if (!existsSync(file)) {
    cache = { avatars: seedAvatars(), conversations: [] };
    cacheMtimeMs = 0;
    await persist(cache);
    return cache;
  }
  cache = await readStoreFile(file);
  try {
    cacheMtimeMs = (await stat(file)).mtimeMs;
  } catch {
    cacheMtimeMs = 0;
  }
  return cache;
}

export async function listAvatars(): Promise<AvatarConfig[]> {
  return (await load()).avatars;
}

export async function getAvatar(id: string): Promise<AvatarConfig | null> {
  return (await load()).avatars.find((avatar) => avatar.id === id) ?? null;
}

export async function upsertAvatar(avatar: AvatarConfig): Promise<AvatarConfig> {
  const data = await load();
  const index = data.avatars.findIndex((item) => item.id === avatar.id);
  if (index >= 0) data.avatars[index] = avatar;
  else data.avatars.push(avatar);
  await persist(data);
  return avatar;
}

export async function deleteAvatar(id: string): Promise<boolean> {
  const data = await load();
  const next = data.avatars.filter((avatar) => avatar.id !== id);
  if (next.length === data.avatars.length) return false;
  data.avatars = next;
  await persist(data);
  return true;
}

export async function listConversations(): Promise<ConversationRecord[]> {
  const data = await load();
  return [...data.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getConversation(id: string): Promise<ConversationRecord | null> {
  return (await load()).conversations.find((item) => item.id === id) ?? null;
}

export async function createConversation(input: {
  avatarId: string;
  avatarName: string;
  language: LanguageCode;
}): Promise<ConversationRecord> {
  const data = await load();
  const now = new Date().toISOString();
  const conversation: ConversationRecord = {
    id: crypto.randomUUID(),
    avatarId: input.avatarId,
    avatarName: input.avatarName,
    language: input.language,
    startedAt: now,
    updatedAt: now,
    messages: [],
  };
  data.conversations.unshift(conversation);
  await persist(data);
  return conversation;
}

export async function appendMessage(conversationId: string, message: ChatMessage): Promise<ConversationRecord | null> {
  const data = await load();
  const conversation = data.conversations.find((item) => item.id === conversationId);
  if (!conversation) return null;
  conversation.messages.push(message);
  conversation.updatedAt = message.at;
  await persist(data);
  return conversation;
}

export async function deleteConversation(id: string): Promise<boolean> {
  const data = await load();
  const next = data.conversations.filter((item) => item.id !== id);
  if (next.length === data.conversations.length) return false;
  data.conversations = next;
  await persist(data);
  return true;
}

export async function clearConversations(): Promise<number> {
  const data = await load();
  const removed = data.conversations.length;
  data.conversations = [];
  await persist(data);
  return removed;
}

export async function storeStats(): Promise<{ avatars: number; conversations: number; messages: number }> {
  const data = await load();
  return {
    avatars: data.avatars.length,
    conversations: data.conversations.length,
    messages: data.conversations.reduce((total, item) => total + item.messages.length, 0),
  };
}
