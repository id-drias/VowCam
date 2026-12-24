/** Brings the database in DATABASE_URL up to date. Run it before every deploy; it does nothing when there is nothing new. */
import './load-env';
import { openDatabase } from '@/server/db';

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.log('DATABASE_URL is not set. The embedded database updates itself when the app starts, so there is nothing to do.');
} else {
  const database = await openDatabase({ kind: 'postgres', url, poolMax: 1 });
  try {
    await database.migrate();
    console.log(`The database at ${new URL(url).host} is up to date.`);
  } catch (error) {
    console.error('The migration failed, and nothing was changed:', error instanceof Error ? (error.cause ?? error) : error);
    process.exitCode = 1;
  } finally {
    await database.close();
  }
}
