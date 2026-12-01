import { LocalDriver } from './driver-local.js';
import { PostgresDriver } from './driver-pg.js';
import { Store } from './store.js';
import { config } from '../config.js';

/**
 * Chooses the persistence driver: Supabase/Postgres when DATABASE_URL exists,
 * otherwise the local JSON store (clearly reported in the dashboard).
 */
export async function createStore({ logger } = {}) {
  const { databaseUrl, caCert } = config.env.supabase;
  if (databaseUrl) {
    const driver = new PostgresDriver({ connectionString: databaseUrl, caCert });
    try {
      await driver.init();
      logger?.info('Storage: Supabase PostgreSQL (DATABASE_URL)');
      return new Store(driver);
    } catch (error) {
      logger?.error(`Supabase connection failed: ${error.message}. Falling back to local storage.`);
      await driver.close().catch(() => {});
    }
  }
  const driver = new LocalDriver(config.dataDir);
  await driver.init();
  logger?.info('Storage: local JSON store (Supabase not configured)');
  return new Store(driver);
}
