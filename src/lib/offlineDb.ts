import { openDB, type IDBPDatabase } from 'idb';
import type {
  ChatMessage,
  ContributionOverride,
  Idea,
  IdeaChannel,
  OutboxMutation,
  Profile,
  Project,
  ProjectJoinRequest,
  ProjectMember,
  ProjectTask,
} from '../types/vantage';

const DB_NAME = 'vantage_offline_v1';
const DB_VERSION = 3;

export interface CachedSnapshot {
  profiles: Profile[];
  projects: Project[];
  projectMembers?: ProjectMember[];
  projectJoinRequests?: ProjectJoinRequest[];
  tasks: ProjectTask[];
  overrides: ContributionOverride[];
  channels: IdeaChannel[];
  ideas: Idea[];
  messages: ChatMessage[];
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('snapshot')) {
          db.createObjectStore('snapshot');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('demo_session')) {
          db.createObjectStore('demo_session');
        }
        if (!db.objectStoreNames.contains('read_state')) {
          db.createObjectStore('read_state');
        }
        if (!db.objectStoreNames.contains('conflicts')) {
          db.createObjectStore('conflicts', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Securely clears account-specific cached data on sign-out or account switch
 * so unauthorized data is never leaked across sessions.
 */
export async function clearAccountLocalData(): Promise<void> {
  try {
    const db = await getDb();
    await Promise.all([
      db.clear('snapshot'),
      db.clear('outbox'),
      db.clear('read_state'),
      db.clear('conflicts'),
      db.delete('demo_session', 'current_user_id'),
    ]);
  } catch {
    // Ignore cleanup errors
  }
}

let saveChain: Promise<void> = Promise.resolve();

export function saveSnapshot(snapshot: CachedSnapshot): Promise<void> {
  saveChain = saveChain.then(async () => {
    try {
      const db = await getDb();
      await db.put('snapshot', snapshot, 'latest');
    } catch (err) {
      console.warn('saveSnapshot failed:', err);
    }
  });
  return saveChain;
}

export async function loadSnapshot(): Promise<CachedSnapshot | null> {
  try {
    const db = await getDb();
    return (await db.get('snapshot', 'latest')) ?? null;
  } catch {
    return null;
  }
}

export async function queueOutboxMutation(mutation: OutboxMutation): Promise<void> {
  try {
    const db = await getDb();
    await db.put('outbox', mutation);
  } catch {
    // Ignore
  }
}

export async function updateOutboxMutation(mutation: OutboxMutation): Promise<void> {
  await queueOutboxMutation(mutation);
}

export async function getOutboxMutations(): Promise<OutboxMutation[]> {
  try {
    const db = await getDb();
    const all = (await db.getAll('outbox')) as OutboxMutation[];
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
  } catch {
    return [];
  }
}

export async function removeOutboxMutation(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('outbox', id);
  } catch {
    // Ignore
  }
}

export async function saveDemoUserId(userId: string | null): Promise<void> {
  try {
    const db = await getDb();
    if (userId) {
      await db.put('demo_session', userId, 'current_user_id');
    } else {
      await db.delete('demo_session', 'current_user_id');
    }
  } catch {
    // Ignore
  }
}

export async function loadDemoUserId(): Promise<string | null> {
  try {
    const db = await getDb();
    return (await db.get('demo_session', 'current_user_id')) ?? null;
  } catch {
    return null;
  }
}

export async function loadReadTimestamps(userId: string): Promise<Record<string, string>> {
  if (!userId) return {};
  try {
    const db = await getDb();
    const prefix = `${userId}::`;
    const keys = (await db.getAllKeys('read_state')) as IDBValidKey[];
    const matchingKeys = keys.filter(
      (key): key is string => typeof key === 'string' && key.startsWith(prefix)
    );
    if (matchingKeys.length === 0) return {};

    const values = await Promise.all(
      matchingKeys.map((key) => db.get('read_state', key))
    );
    const result: Record<string, string> = {};
    matchingKeys.forEach((key, index) => {
      const value = values[index];
      if (typeof value === 'string') {
        result[key.slice(prefix.length)] = value;
      }
    });
    return result;
  } catch {
    return {};
  }
}

export async function saveRoomReadTimestamp(
  userId: string,
  roomKey: string,
  timestamp: string
): Promise<void> {
  if (!userId || !roomKey) return;
  try {
    const db = await getDb();
    await db.put('read_state', timestamp, `${userId}::${roomKey}`);
  } catch {
    // Ignore storage quota errors gracefully
  }
}
