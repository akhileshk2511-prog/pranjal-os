// Tiny WAV writer for mock recordings: a soft two-tone hum, 8 kHz, 8-bit mono (8 KB per second).
export function toneWav(seconds: number, seed = 0): Buffer {
  const rate = 8000;
  const n = Math.max(1, Math.round(Math.min(seconds, 30) * rate));
  const buf = Buffer.alloc(44 + n);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n, 40);
  const f1 = 220 + (seed % 5) * 20;
  const f2 = f1 * 1.5;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // Speech-like on/off envelope so the player shows something other than a flat line.
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.7 * t);
    const v = env * (0.18 * Math.sin(2 * Math.PI * f1 * t) + 0.08 * Math.sin(2 * Math.PI * f2 * t));
    buf.writeUInt8(Math.max(0, Math.min(255, Math.round(128 + v * 127))), 44 + i);
  }
  return buf;
}
