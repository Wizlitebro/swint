const SAMPLE_RATE = 22050;
const TEMPO = 60;
const BEATS_PER_BAR = 4;
const BAR_COUNT = 5;
const BAR_SECONDS = (60 / TEMPO) * BEATS_PER_BAR;
const DURATION_SECONDS = BAR_SECONDS * BAR_COUNT;
const CHORDS = [
  [36, 48, 52, 55, 59],
  [33, 45, 48, 52, 55],
  [29, 41, 45, 48, 52],
  [31, 43, 45, 50, 55],
  [36, 48, 52, 55, 59],
];
const NOTES = [48, 52, 55, 52, 45, 48, 52, 48, 41, 45, 48, 45, 43, 47, 50, 47, 48, 52, 55, 52];
const VIOLIN_NOTES = [67, 71, 69, 72, 69, 72, 67, 69, 71, 67];

function frequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

function smoothstep(value: number) {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

function chordTone(notes: number[], time: number) {
  let value = 0;
  for (let index = 0; index < notes.length; index += 1) {
    const level = index === 0 ? 0.22 : index === 1 ? 0.08 : 0.05;
    value += Math.sin(2 * Math.PI * frequency(notes[index]) * time) * level;
  }
  return value;
}

function addPianoNotes(samples: Float32Array) {
  const beatSeconds = 60 / TEMPO;
  for (let beat = 0; beat < NOTES.length; beat += 1) {
    const startTime = beat * beatSeconds;
    const startSample = Math.floor(startTime * SAMPLE_RATE);
    const endSample = Math.min(samples.length, Math.floor((startTime + beatSeconds * 0.85) * SAMPLE_RATE));
    const noteFrequency = frequency(NOTES[beat]);
    for (let sample = startSample; sample < endSample; sample += 1) {
      const elapsed = sample / SAMPLE_RATE - startTime;
      const envelope = (1 - Math.exp(-elapsed / 0.018)) * Math.exp(-elapsed / 0.38);
      const phase = 2 * Math.PI * noteFrequency * elapsed;
      const tone = Math.sin(phase) + 0.24 * Math.sin(phase * 2.01) + 0.08 * Math.sin(phase * 3.97);
      samples[sample] += tone * envelope * 0.32;
    }
  }
}

function addViolinLine(samples: Float32Array) {
  const noteBeats = 2;
  const beatSeconds = 60 / TEMPO;
  const noteSeconds = noteBeats * beatSeconds;
  for (let note = 0; note < VIOLIN_NOTES.length; note += 1) {
    const startTime = note * noteSeconds;
    const startSample = Math.floor(startTime * SAMPLE_RATE);
    const endSample = Math.min(samples.length, Math.floor((startTime + noteSeconds) * SAMPLE_RATE));
    const noteFrequency = frequency(VIOLIN_NOTES[note]);
    for (let sample = startSample; sample < endSample; sample += 1) {
      const elapsed = sample / SAMPLE_RATE - startTime;
      const position = elapsed / noteSeconds;
      const envelope = smoothstep(elapsed / 0.2) * smoothstep((noteSeconds - elapsed) / 0.32);
      const phase = 2 * Math.PI * noteFrequency * elapsed + 0.035 * Math.sin(2 * Math.PI * 5.2 * elapsed);
      const tone = Math.sin(phase)
        + 0.42 * Math.sin(phase * 2)
        + 0.17 * Math.sin(phase * 3)
        + 0.07 * Math.sin(phase * 4);
      samples[sample] += tone * envelope * (0.8 + 0.2 * Math.sin(Math.PI * position)) * 0.13;
    }
  }
}

export function generateAmbientLoop() {
  const sampleCount = Math.floor(DURATION_SECONDS * SAMPLE_RATE);
  const samples = new Float32Array(sampleCount);
  addPianoNotes(samples);
  addViolinLine(samples);

  for (let sample = 0; sample < sampleCount; sample += 1) {
    const time = sample / SAMPLE_RATE;
    const barIndex = Math.floor(time / BAR_SECONDS);
    const barPosition = time - barIndex * BAR_SECONDS;
    const chordBlend = smoothstep(barPosition / 0.24);
    const previousChord = CHORDS[(barIndex + BAR_COUNT - 1) % BAR_COUNT];
    const currentChord = CHORDS[barIndex % BAR_COUNT];
    const pad = chordTone(previousChord, time) * (1 - chordBlend) + chordTone(currentChord, time) * chordBlend;
    const edgeFade = smoothstep(time / 0.08) * smoothstep((DURATION_SECONDS - time) / 0.08);
    samples[sample] = (samples[sample] + pad) * edgeFade;
  }

  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const scale = peak > 0 ? 0.72 / peak : 1;
  const dataLength = sampleCount * 2;
  const wav = new Uint8Array(44 + dataLength);
  const header = new DataView(wav.buffer);
  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) wav[offset + index] = value.charCodeAt(index);
  };

  writeText(0, 'RIFF');
  header.setUint32(4, 36 + dataLength, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, SAMPLE_RATE, true);
  header.setUint32(28, SAMPLE_RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  writeText(36, 'data');
  header.setUint32(40, dataLength, true);

  for (let sample = 0; sample < sampleCount; sample += 1) {
    const pcm = Math.max(-1, Math.min(1, samples[sample] * scale));
    header.setInt16(44 + sample * 2, Math.round(pcm * 32767), true);
  }
  return wav;
}
