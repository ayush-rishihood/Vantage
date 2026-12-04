import type { CachedSnapshot } from './offlineDb';

/**
 * Clean empty snapshot for production startup before Supabase hydration.
 * No fake/demo members, projects, or messages are bundled.
 */
export const EMPTY_SNAPSHOT: CachedSnapshot = {
  profiles: [],
  projects: [],
  projectMembers: [],
  projectJoinRequests: [],
  tasks: [],
  overrides: [],
  channels: [],
  ideas: [],
  messages: [],
};

export const SEED_SNAPSHOT = EMPTY_SNAPSHOT;
