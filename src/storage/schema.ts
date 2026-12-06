import type { Branch } from '../types/domain';

export const CURRENT_VERSION = 2;

export interface StoredState {
  version: number;
  branches: Record<string, Branch>;
}

export const emptyState = (): StoredState => ({ version: CURRENT_VERSION, branches: {} });

/** Each entry upgrades data from version N (its index) to N + 1. */
const migrations: Array<(data: Record<string, unknown>) => Record<string, unknown>> = [
  // v0 -> v1: unversioned data kept branches as an array; v1 keys them by id.
  (data) => {
    const list = Array.isArray(data.branches) ? (data.branches as Branch[]) : [];
    return { ...data, branches: Object.fromEntries(list.map((b) => [b.id, b])) };
  },
  // v1 -> v2: branches gain `chat` (ChatGPT side-chat link); existing ones are notes-only.
  (data) => {
    const branches = Object.fromEntries(
      Object.entries((data.branches ?? {}) as Record<string, Branch>).map(([id, b]) => [id, { ...b, chat: b.chat ?? null }]),
    );
    return { ...data, branches };
  },
];

export class SchemaError extends Error {}

/**
 * Bring raw stored data up to CURRENT_VERSION. Refuses data written by a newer
 * version so an older build can never overwrite (and lose) it.
 */
export function migrate(raw: unknown): StoredState {
  if (raw === undefined || raw === null) return emptyState();
  if (typeof raw !== 'object') throw new SchemaError('Stored data is not an object');
  let data = raw as Record<string, unknown>;
  let version = typeof data.version === 'number' ? data.version : 0;
  if (version > CURRENT_VERSION) {
    throw new SchemaError(`Stored data is version ${version}; this build supports up to ${CURRENT_VERSION}`);
  }
  for (; version < CURRENT_VERSION; version++) {
    data = { ...migrations[version]!(data), version: version + 1 };
  }
  return data as unknown as StoredState;
}
