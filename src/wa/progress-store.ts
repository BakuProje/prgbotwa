import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface DedupeFilePayload {
  keys?: Record<string, number>;
}

/**
 * Disk-backed persistent deduplication store so milestone notifications (e.g. 10-hour progress)
 * are never sent twice even across server restarts.
 */
export class PersistentDedupeStore {
  private readonly filePath: string;
  private readonly persist: boolean;
  private readonly sentAt = new Map<string, number>();

  constructor(dbPath: string, persist = true) {
    this.filePath = join(dirname(dbPath), 'progress-dedupe.json');
    this.persist = persist;
    this.load();
  }

  private load(): void {
    if (!this.persist || !existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as DedupeFilePayload;
      if (parsed && parsed.keys && typeof parsed.keys === 'object') {
        for (const [k, ts] of Object.entries(parsed.keys)) {
          if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
            this.sentAt.set(k, ts);
          }
        }
      }
    } catch {
      // ignore corrupted dedupe file
    }
  }

  private save(): void {
    if (!this.persist) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const obj: Record<string, number> = {};
    for (const [k, ts] of this.sentAt.entries()) {
      obj[k] = ts;
    }
    const tmpPath = `${this.filePath}.tmp`;
    writeFileSync(tmpPath, JSON.stringify({ keys: obj }, null, 2), 'utf8');
    renameSync(tmpPath, this.filePath);
  }

  has(key: string): boolean {
    return this.sentAt.has(key);
  }

  markSent(key: string, timestampMs = Date.now()): void {
    this.sentAt.set(key, timestampMs);
    this.save();
  }
}
