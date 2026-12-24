import 'server-only';
import path from 'node:path';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgTransaction } from 'drizzle-orm/pg-core';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import { config, type AppConfig } from '@/server/env';
import { acquireDatabaseLock } from './embedded';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = PgTransaction<
  NodePgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
/** Functions that can run on their own or join a caller's transaction take this. */
export type Executor = Database | Transaction;

export interface DatabaseHandle {
  db: Database;
  migrate(): Promise<void>;
  close(): Promise<void>;
}

export const MIGRATIONS_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), 'drizzle');

/**
 * Postgres when DATABASE_URL is set; otherwise an embedded Postgres stored in
 * `.data/`, so the app runs after `npm install` with nothing else to set up.
 * Both speak the same SQL and share the same migrations.
 */
export async function openDatabase(target: AppConfig['database']): Promise<DatabaseHandle> {
  if (target.kind === 'postgres') {
    const [{ Pool }, { drizzle }, { migrate }] = await Promise.all([
      import('pg'),
      import('drizzle-orm/node-postgres'),
      import('drizzle-orm/node-postgres/migrator'),
    ]);
    const pool = new Pool({ connectionString: target.url, max: target.poolMax, idleTimeoutMillis: 30_000 });
    pool.on('error', (error) => console.error('[db] idle client error', error));
    const db = drizzle(pool, { schema });
    return {
      db,
      migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }),
      close: () => pool.end(),
    };
  }

  const release = target.dir === 'memory://' ? () => {} : acquireDatabaseLock(target.dir);
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  const client = await PGlite.create(target.dir);
  const db = drizzle(client, { schema });
  return {
    db: db as unknown as Database,
    migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }),
    close: async () => {
      await client.close();
      release();
    },
  };
}

/** One connection per process, kept across hot reloads in development. */
const holder = globalThis as unknown as { __appDatabase?: Promise<DatabaseHandle> };

export function databaseHandle(): Promise<DatabaseHandle> {
  holder.__appDatabase ??= (async () => {
    const target = config().database;
    const handle = await openDatabase(target);
    // Managed Postgres is migrated as a deploy step (`npm run db:migrate`).
    if (target.kind === 'embedded') await handle.migrate();
    return handle;
  })().catch((error) => {
    holder.__appDatabase = undefined;
    throw error;
  });
  return holder.__appDatabase;
}

export async function getDb(): Promise<Database> {
  return (await databaseHandle()).db;
}

/** Tests swap in an in-memory database. */
export function setDatabase(handle: DatabaseHandle | undefined): void {
  holder.__appDatabase = handle ? Promise.resolve(handle) : undefined;
}

export { schema };
