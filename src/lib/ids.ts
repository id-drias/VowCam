/** No 0/O, 1/I/L: these get read off a table card in candlelight and typed by hand. */
const READABLE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function readableCode(length = 6): string {
  const limit = 256 - (256 % READABLE.length);
  let code = '';
  while (code.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit && code.length < length) code += READABLE[byte % READABLE.length];
    }
  }
  return code;
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
