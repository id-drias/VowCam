import 'server-only';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The embedded database allows one process at a time. This lock turns a silent
 * corruption risk (seeding while `npm run dev` is open) into a clear message.
 */
export function acquireDatabaseLock(dir: string): () => void {
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const lockFile = `${dir}.lock`;

  const holder = readHolder(lockFile);
  if (holder !== null && holder !== process.pid && isRunning(holder)) {
    throw new Error(
      `The local database is already open in another process (pid ${holder}). ` +
        'Stop the dev server first, or set DATABASE_URL to use a real Postgres server.',
    );
  }

  fs.writeFileSync(lockFile, String(process.pid));
  const release = () => {
    if (readHolder(lockFile) === process.pid) fs.rmSync(lockFile, { force: true });
  };
  process.once('exit', release);
  return release;
}

function readHolder(lockFile: string): number | null {
  try {
    const pid = Number(fs.readFileSync(lockFile, 'utf8'));
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
