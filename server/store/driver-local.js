import fs from 'node:fs/promises';
import path from 'node:path';
import { newId } from '../security.js';

const TABLES = [
  'admins',
  'sessions',
  'contacts',
  'conversations',
  'messages',
  'activityLogs',
  'webhookEvents',
  'settings',
];

function matches(row, filter) {
  for (const [key, cond] of Object.entries(filter)) {
    const value = row[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if ('in' in cond && !cond.in.includes(value)) return false;
      if ('gte' in cond && !(value >= cond.gte)) return false;
      if ('lte' in cond && !(value <= cond.lte)) return false;
      if ('ne' in cond && value === cond.ne) return false;
    } else if (cond === null) {
      if (value !== null && value !== undefined) return false;
    } else if (value !== cond) {
      return false;
    }
  }
  return true;
}

/**
 * Local JSON driver. Used when Supabase/Postgres is not configured, so the
 * application stays fully functional without pretending to be remote.
 */
export class LocalDriver {
  kind = 'local';

  constructor(dataDir) {
    this.file = path.join(dataDir, 'store.json');
    this.data = null;
    this.writeChain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      this.data = JSON.parse(await fs.readFile(this.file, 'utf8'));
    } catch {
      this.data = {};
    }
    for (const table of TABLES) {
      if (!Array.isArray(this.data[table])) this.data[table] = [];
    }
    await this.flush();
  }

  flush() {
    const snapshot = JSON.stringify(this.data, null, 0);
    this.writeChain = this.writeChain.then(async () => {
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, snapshot, { mode: 0o600 });
      await fs.rename(tmp, this.file);
    });
    return this.writeChain;
  }

  async select(table, filter = {}, { limit = 500, orderBy = 'createdAt', direction = 'desc' } = {}) {
    let rows = (this.data[table] || []).filter((row) => matches(row, filter));
    if (orderBy) {
      rows = [...rows].sort((a, b) => {
        const left = a[orderBy] ?? '';
        const right = b[orderBy] ?? '';
        if (left === right) return 0;
        return (left > right ? 1 : -1) * (direction === 'asc' ? 1 : -1);
      });
    }
    return rows.slice(0, limit).map((row) => structuredClone(row));
  }

  async count(table, filter = {}) {
    return (this.data[table] || []).filter((row) => matches(row, filter)).length;
  }

  async insert(table, row) {
    const record = { id: row.id || newId(), ...row };
    this.data[table].push(record);
    await this.flush();
    return structuredClone(record);
  }

  async update(table, id, patch) {
    const row = this.data[table].find((entry) => entry.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    await this.flush();
    return structuredClone(row);
  }

  async remove(table, id) {
    const before = this.data[table].length;
    this.data[table] = this.data[table].filter((row) => row.id !== id);
    if (this.data[table].length === before) return false;
    await this.flush();
    return true;
  }

  async upsert(table, keyColumn, row) {
    const existing = this.data[table].find((entry) => entry[keyColumn] === row[keyColumn]);
    if (existing) {
      Object.assign(existing, row);
      await this.flush();
      return structuredClone(existing);
    }
    const record = { ...row };
    if (!record.id && keyColumn !== 'id') record.id = newId();
    this.data[table].push(record);
    await this.flush();
    return structuredClone(record);
  }

  async close() {
    await this.writeChain;
  }
}
