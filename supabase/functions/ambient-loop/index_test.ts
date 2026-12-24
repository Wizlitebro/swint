import { generateAmbientLoop } from './audio.ts';

Deno.test('ambient loop is a valid 20-second mono PCM WAV', () => {
  const wav = generateAmbientLoop();
  const header = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const text = new TextDecoder().decode(wav.subarray(0, 12));
  const expectedSamples = 22050 * 20;

  if (!text.startsWith('RIFF') || text.slice(8) !== 'WAVE') throw new Error('Missing WAV container identifiers.');
  if (header.getUint32(24, true) !== 22050) throw new Error('Unexpected sample rate.');
  if (header.getUint16(22, true) !== 1 || header.getUint16(34, true) !== 16) throw new Error('Expected mono 16-bit PCM.');
  if (header.getUint32(40, true) !== expectedSamples * 2) throw new Error('Unexpected audio data size.');
  if (wav.byteLength !== 44 + expectedSamples * 2) throw new Error('Unexpected total WAV size.');

  let peak = 0;
  for (let offset = 44; offset < wav.byteLength; offset += 2) {
    peak = Math.max(peak, Math.abs(header.getInt16(offset, true)));
  }
  if (peak < 1000 || peak > 32767) throw new Error('Generated audio is silent or clipped.');
});
