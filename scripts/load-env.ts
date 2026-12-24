import { existsSync } from 'node:fs';

/** Reads the same files as Next.js. Variables that are already set win. */
for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);
