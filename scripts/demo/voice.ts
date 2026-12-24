const RATE = 16_000;

/** A short hummed tune as a WAV file, standing in for a guest's voice note. Notes are semitones above A3. */
export function hum(notes: number[], secondsPerNote = 0.42): { bytes: Buffer; durationMs: number } {
  const perNote = Math.round(RATE * secondsPerNote);
  const samples = Buffer.alloc(notes.length * perNote * 2);
  notes.forEach((note, n) => {
    const pitch = 220 * 2 ** (note / 12);
    for (let i = 0; i < perNote; i++) {
      const time = i / RATE;
      const envelope = Math.min(1, time / 0.05) * Math.min(1, (secondsPerNote - time) / 0.09);
      const vibrato = Math.sin(2 * Math.PI * 5.5 * time) * 0.012;
      const phase = 2 * Math.PI * pitch * (time + (vibrato / (2 * Math.PI * 5.5)) * 1.5);
      const voice = Math.sin(phase) + 0.45 * Math.sin(phase * 2) + 0.2 * Math.sin(phase * 3);
      samples.writeInt16LE(Math.round(voice * envelope * 7000), (n * perNote + i) * 2);
    }
  });

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // uncompressed
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return { bytes: Buffer.concat([header, samples]), durationMs: Math.round(notes.length * secondsPerNote * 1000) };
}
