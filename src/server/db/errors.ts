import 'server-only';

/** Drizzle wraps driver errors, so walk the cause chain to find the Postgres code. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    const { code, constraint: violated } = current as Error & { code?: string; constraint?: string };
    if (code === '23505') return !constraint || violated === constraint;
  }
  return false;
}
