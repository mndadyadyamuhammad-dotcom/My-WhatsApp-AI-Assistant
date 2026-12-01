import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { newId } from '../security.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const TABLE_MAP = {
  admins: 'admins',
  sessions: 'sessions',
  contacts: 'contacts',
  conversations: 'conversations',
  messages: 'messages',
  activityLogs: 'activity_logs',
  webhookEvents: 'webhook_events',
  settings: 'settings',
};

const toSnake = (key) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
const toCamel = (key) => key.replace(/_([a-z0-9])/g, (_, char) => char.toUpperCase());

function rowToCamel(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) out[toCamel(key)] = value;
  return out;
}

/**
 * Supabase / PostgreSQL driver using the server-managed DATABASE_URL with the
 * session pooler and strict TLS when SUPABASE_DB_CA_CERT is provided.
 */
export class PostgresDriver {
  kind = 'supabase';

  constructor({ connectionString, caCert }) {
    this.connectionString = connectionString;
    this.caCert = caCert;
    this.pool = null;
  }

  async init() {
    const url = new URL(this.connectionString);
    url.searchParams.delete('sslmode');
    url.searchParams.delete('ssl');
    this.pool = new pg.Pool({
      connectionString: url.toString(),
      ssl: this.caCert ? { ca: this.caCert, rejectUnauthorized: true } : { rejectUnauthorized: true },
      max: 5,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
    });
    await this.pool.query('SELECT 1');
    const schema = await fs.readFile(path.join(here, 'schema.sql'), 'utf8');
    await this.pool.query(schema);
  }

  table(name) {
    const mapped = TABLE_MAP[name];
    if (!mapped) throw new Error(`Unknown table: ${name}`);
    return `public."${mapped}"`;
  }

  whereClause(filter = {}) {
    const parts = [];
    const values = [];
    for (const [key, cond] of Object.entries(filter)) {
      const column = `"${toSnake(key)}"`;
      if (cond === null) {
        parts.push(`${column} IS NULL`);
        continue;
      }
      if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
        if ('in' in cond) {
          values.push(cond.in);
          parts.push(`${column} = ANY($${values.length})`);
        }
        if ('gte' in cond) {
          values.push(cond.gte);
          parts.push(`${column} >= $${values.length}`);
        }
        if ('lte' in cond) {
          values.push(cond.lte);
          parts.push(`${column} <= $${values.length}`);
        }
        if ('ne' in cond) {
          values.push(cond.ne);
          parts.push(`${column} <> $${values.length}`);
        }
        continue;
      }
      values.push(cond);
      parts.push(`${column} = $${values.length}`);
    }
    return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', values };
  }

  async select(table, filter = {}, { limit = 500, orderBy = 'createdAt', direction = 'desc' } = {}) {
    const { sql, values } = this.whereClause(filter);
    const order = orderBy
      ? `ORDER BY "${toSnake(orderBy)}" ${direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST`
      : '';
    const query = `SELECT * FROM ${this.table(table)} ${sql} ${order} LIMIT ${Number(limit)}`;
    const result = await this.pool.query(query, values);
    return result.rows.map(rowToCamel);
  }

  async count(table, filter = {}) {
    const { sql, values } = this.whereClause(filter);
    const result = await this.pool.query(`SELECT count(*)::int AS total FROM ${this.table(table)} ${sql}`, values);
    return result.rows[0]?.total ?? 0;
  }

  columnsFor(row) {
    const data = {};
    for (const [key, value] of Object.entries(row)) {
      if (value !== undefined) data[toSnake(key)] = value;
    }
    return data;
  }

  async insert(table, row) {
    const data = this.columnsFor(row);
    if (table !== 'settings' && !data.id) data.id = newId();
    const columns = Object.keys(data);
    const placeholders = columns.map((_, index) => `$${index + 1}`);
    const query = `INSERT INTO ${this.table(table)} (${columns.map((c) => `"${c}"`).join(', ')})
      VALUES (${placeholders.join(', ')}) RETURNING *`;
    const result = await this.pool.query(query, Object.values(data));
    return rowToCamel(result.rows[0]);
  }

  async update(table, id, patch) {
    const data = this.columnsFor(patch);
    const columns = Object.keys(data);
    if (!columns.length) return null;
    const assignments = columns.map((column, index) => `"${column}" = $${index + 1}`);
    const query = `UPDATE ${this.table(table)} SET ${assignments.join(', ')}
      WHERE "id" = $${columns.length + 1} RETURNING *`;
    const result = await this.pool.query(query, [...Object.values(data), id]);
    return result.rows[0] ? rowToCamel(result.rows[0]) : null;
  }

  async remove(table, id) {
    const result = await this.pool.query(`DELETE FROM ${this.table(table)} WHERE "id" = $1`, [id]);
    return result.rowCount > 0;
  }

  async upsert(table, keyColumn, row) {
    const data = this.columnsFor(row);
    if (table !== 'settings' && !data.id) data.id = newId();
    const columns = Object.keys(data);
    const placeholders = columns.map((_, index) => `$${index + 1}`);
    const key = toSnake(keyColumn);
    const updates = columns.filter((column) => column !== key).map((column) => `"${column}" = EXCLUDED."${column}"`);
    const conflict = updates.length ? `DO UPDATE SET ${updates.join(', ')}` : 'DO NOTHING';
    const query = `INSERT INTO ${this.table(table)} (${columns.map((c) => `"${c}"`).join(', ')})
      VALUES (${placeholders.join(', ')}) ON CONFLICT ("${key}") ${conflict} RETURNING *`;
    const result = await this.pool.query(query, Object.values(data));
    return result.rows[0] ? rowToCamel(result.rows[0]) : null;
  }

  async close() {
    if (this.pool) await this.pool.end();
  }
}
