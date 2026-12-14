import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { checkArgUsage, parseArgs, parseEnv } from './args.mjs';
import { mergeEnv, resolveConfig, resolveModels, randomOutputName, DEFAULT_MODELS } from './config.mjs';
import { describeError, extractAudio, pcmToWav, requestTimeout, sampleRate, canFallback, synthesizeWithFallback, toWav } from './gemini.mjs';
import { filterVoices, formatVoiceTable, resolveVoice } from './voices.mjs';
import { VOICE_DATA } from './voices-data.mjs';
import { askInteractive } from './interactive.mjs';
import { estimateSeconds, startProgress } from './progress.mjs';
import { truncate } from './ui.mjs';

const FIXTURE = [
  { id: 'kore', name: 'Kore', gender: 'Female', pitch: 'Medium', style: 'Firm', category: 'Edukasi & Penjelasan', description: 'Firm and direct.', useCases: ['Modul E-Learning'], stylePrompt: 'Speak firmly.' },
  { id: 'en-us-lumi', name: 'Lumi', gender: 'Female', pitch: 'Low', style: 'Warm', category: 'Edukasi & Penjelasan', description: 'Warm and approachable.', useCases: ['Bimbingan Belajar'], stylePrompt: 'Speak warmly.' },
  { id: 'puck', name: 'Puck', gender: 'Male', pitch: 'Medium-High', style: 'Upbeat', category: 'Iklan & Promosi', description: 'Upbeat and energetic.', useCases: ['Iklan Produk'], stylePrompt: 'Speak with energy.' },
];

const DUPLICATE = [
  { id: 'id-id-tutor-1', name: 'Tutor 1', description: '' },
  { id: 'en-us-tutor-1', name: 'Tutor 1', description: '' },
];

export async function runSelfTest() {
  assert.deepEqual(parseArgs(['--text', 'hi', '--voice', 'Kore']), { text: 'hi', voice: 'Kore' });
  assert.deepEqual(parseArgs(['--text=--nope']), { text: '--nope' });
  assert.deepEqual(parseArgs(['--voice=Puck']), { voice: 'Puck' });
  assert.deepEqual(parseArgs(['--list-voices']), { listVoices: true });
  assert.deepEqual(parseArgs(['--filter', 'warm']), { filter: 'warm' });
  assert.deepEqual(parseArgs(['--gender', 'female', '--pitch=low', '--category', 'podcast']), { gender: 'female', pitch: 'low', category: 'podcast' });
  assert.throws(() => parseArgs(['--nope']), /tidak dikenal/);
  assert.throws(() => parseArgs(['--text']), /tidak ada/);
  assert.throws(() => parseArgs(['--text', '--voice', 'Kore']), /tidak ada/);
  assert.throws(() => parseArgs(['--help=false']), /tidak menerima nilai/);
  assert.throws(() => parseArgs(['constructor=x']), /tidak dikenal/);
  assert.throws(() => parseArgs(['toString=1']), /tidak dikenal/);
  assert.throws(() => checkArgUsage({ text: 'x', filter: 'warm' }), /hanya dipakai bersama --list-voices/);
  assert.throws(() => checkArgUsage({ gender: 'male' }), /--gender/);
  assert.deepEqual(checkArgUsage({ listVoices: true, filter: 'warm' }), { listVoices: true, filter: 'warm' });
  assert.deepEqual(
    parseEnv('\uFEFFA=1 # komentar\n# c\nB="x # y"\nC=z#w\n'),
    { A: '1', B: 'x # y', C: 'z#w' },
  );
  assert.deepEqual(parseEnv('export D="1"\n'), { D: '1' });
  assert.deepEqual(parseEnv('LIST=[\n  a,\n  # komentar\n  b,\n]\nNEXT=1\n'), { LIST: '[ a, b, ]', NEXT: '1' });
  assert.deepEqual(parseEnv('LIST=[a,b]\n'), { LIST: '[a,b]' });
  assert.deepEqual(parseEnv('GEMINI_VOICE="Kore" # default\n'), { GEMINI_VOICE: 'Kore' });
  assert.deepEqual(parseEnv("GEMINI_STYLE=don't # komentar\n"), { GEMINI_STYLE: "don't" });
  assert.deepEqual(
    resolveModels({}, parseEnv('GEMINI_MODELS=[ # daftar\n  a, # pertama\n  #a=b\n  b\n]\n')),
    ['a', 'b'],
  );
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(String(message));
  try {
    assert.deepEqual(parseEnv('OK=1\nsecret-value-tanpa-equals\nNEXT=2\n'), { OK: '1', NEXT: '2' });
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /ke-2/);
  assert.ok(!warnings[0].includes('secret-value'));
  assert.equal(mergeEnv({ GEMINI_VOICE: 'Kore' }, { GEMINI_VOICE: '' }, 'linux').GEMINI_VOICE, 'Kore');
  assert.equal(mergeEnv({ GEMINI_VOICE: 'Kore' }, { gemini_voice: 'Puck' }, 'win32').GEMINI_VOICE, 'Puck');
  const cfg = resolveConfig({ voice: 'Puck' }, { GEMINI_VOICE: 'Kore', GEMINI_STYLE: 'x' });
  assert.equal(cfg.voice, 'Puck');
  assert.equal(cfg.style, 'x');
  assert.equal(resolveConfig({}, {}).voice, 'Kore');
  assert.match(randomOutputName(), /^tts-\d{8}-\d{6}-[0-9a-f]{4}\.wav$/);
  assert.match(randomOutputName(new Date(2026, 0, 5, 7, 8, 9)), /^tts-20260105-070809-[0-9a-f]{4}\.wav$/);
  assert.deepEqual(resolveModels({}, {}), DEFAULT_MODELS);
  assert.deepEqual(resolveModels({}, { GEMINI_MODELS: 'a, b ,' }), ['a', 'b']);
  assert.deepEqual(resolveModels({}, { GEMINI_MODELS: '[ a, b, ]' }), ['a', 'b']);
  assert.deepEqual(resolveModels({}, { GEMINI_MODELS: '["a", "b"]' }), ['a', 'b']);
  assert.deepEqual(resolveModels({}, parseEnv('GEMINI_MODELS=[\n a,\n b\n]\n')), ['a', 'b']);
  assert.deepEqual(resolveModels({}, { GEMINI_MODEL: 'single' }), ['single']);
  assert.deepEqual(resolveModels({ model: 'pinned' }, { GEMINI_MODELS: 'a,b' }), ['pinned']);
  assert.equal(resolveVoice(FIXTURE, 'kore').id, 'kore');
  assert.equal(resolveVoice(FIXTURE, 'Lumi').id, 'en-us-lumi');
  assert.equal(resolveVoice(FIXTURE, 'Bogus'), undefined);
  assert.equal(resolveVoice(DUPLICATE, 'Tutor 1').id, 'id-id-tutor-1');
  assert.equal(filterVoices(FIXTURE, { text: 'warm' }).length, 1);
  assert.equal(filterVoices(FIXTURE, { text: 'iklan produk' }).length, 1);
  assert.equal(filterVoices(FIXTURE, { gender: 'Male' }).length, 1);
  assert.equal(filterVoices(FIXTURE, { pitch: 'low' }).length, 1);
  assert.equal(filterVoices(FIXTURE, { category: 'iklan' }).length, 1);
  const table = formatVoiceTable(FIXTURE, { maxWidth: 80 });
  assert.match(table, /Nama\s+Gender/);
  assert.match(table, /Kategori/);
  assert.equal(table.split('\n').length, FIXTURE.length + 2);
  assert.ok(table.split('\n').every((line) => line.length <= 80));
  assert.ok(!formatVoiceTable(FIXTURE, { color: false }).includes('\x1b['));
  for (const width of [40, 60, 80, 120]) {
    assert.ok(formatVoiceTable(VOICE_DATA, { maxWidth: width }).split('\n').every((line) => line.length <= width));
  }
  assert.equal(truncate('abcdef', 4), 'abc…');
  const sample = {
    candidates: [{ content: { parts: [
      { text: 'menyiapkan audio' },
      { inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.from('halo').toString('base64') } },
    ] } }],
  };
  assert.deepEqual(extractAudio(sample), sample.candidates[0].content.parts[1].inlineData);
  assert.throws(() => extractAudio({}), /tidak berisi audio/);
  assert.throws(() => extractAudio({ candidates: [{ content: { parts: [{ text: 'maaf' }] } }] }), /maaf/);
  assert.throws(() => extractAudio({ promptFeedback: { blockReason: 'SAFETY' } }), /SAFETY/);
  assert.throws(() => extractAudio({
    candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ inlineData: { data: 'eA==' } }] } }],
  }), /terpotong/);
  assert.equal(sampleRate('audio/L16;codec=pcm;rate=16000'), 16000);
  assert.equal(sampleRate(undefined), 24000);
  const wav = pcmToWav(Buffer.from([1, 2, 3, 4]));
  assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString(), 'WAVE');
  assert.equal(wav.length, 48);
  assert.equal(wav.readUInt32LE(40), 4);
  assert.equal(toWav(Buffer.alloc(4), 16000).readUInt32LE(24), 16000);
  const already = Buffer.from('RIFFxxxxWAVE');
  assert.equal(toWav(already), already);
  assert.equal(requestTimeout(''), 120_000);
  assert.equal(requestTimeout('x'.repeat(6000)), 420_000);
  assert.equal(requestTimeout('x'.repeat(20_000)), 600_000);
  assert.equal(canFallback({ status: 429 }), true);
  assert.equal(canFallback({ status: 404 }), true);
  assert.equal(canFallback({ status: 503 }), true);
  assert.equal(canFallback({ status: 403 }), false);
  assert.equal(canFallback({ status: 400 }), false);
  assert.equal(canFallback(new Error('fetch failed', { cause: { code: 'ECONNRESET' } })), true);
  assert.equal(canFallback(new Error('Audio terpotong')), true);
  assert.equal(estimateSeconds('x'.repeat(750)), 10);
  assert.equal(estimateSeconds(''), 3);
  const fakeTty = { isTTY: true, text: '', write(chunk) { this.text += chunk; } };
  startProgress('x'.repeat(750), 'model-a', fakeTty).stop();
  assert.match(fakeTty.text, /model-a \[\S{24}\]\s+0%/);
  assert.equal(typeof startProgress('hi', 'm', { isTTY: false }).stop, 'function');
  const reset = new Error('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
  assert.match(describeError(reset), /memakai kuota/);
  assert.match(describeError(Object.assign(new Error('quota'), { status: 429 })), /GEMINI_MODELS/);
  assert.match(describeError(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), /waktu/);
  assert.equal(describeError(new Error('biasa')), 'Error: biasa');
  const sink = { write() {} };
  assert.deepEqual(
    await askInteractive({ style: '', voice: 'Kore' }, FIXTURE, Readable.from(['baris satu\nbaris dua\n.\nceria\n2\n']), sink),
    { text: 'baris satu\nbaris dua', style: 'ceria', voice: 'Lumi' },
  );
  assert.deepEqual(
    await askInteractive({ style: 'default', voice: 'Kore' }, FIXTURE, Readable.from(['halo\n']), sink),
    { text: 'halo', style: 'default', voice: 'Kore' },
  );
  await assert.rejects(askInteractive({ voice: 'Kore' }, FIXTURE, Readable.from([]), sink), /kosong/);
  await assert.rejects(askInteractive({ voice: 'Bogus' }, FIXTURE, Readable.from([]), sink), /tidak dikenal/);
  assert.deepEqual(
    await askInteractive({ style: 'default', voice: 'Kore' }, FIXTURE, Readable.from(['halo\n.\n']), sink),
    { text: 'halo', style: 'default', voice: 'Kore' },
  );
  assert.deepEqual(
    await askInteractive({ style: 'default', voice: 'Kore' }, FIXTURE, Readable.from(['halo\n.\nceria\n']), sink),
    { text: 'halo', style: 'ceria', voice: 'Kore' },
  );

  const realFetch = globalThis.fetch;
  try {
    const calls = [];
    const okBody = () => JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [
        { inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.from('halo').toString('base64') } },
      ] } }],
    });
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (url.includes('/models/first:')) return new Response('RESOURCE_EXHAUSTED', { status: 429 });
      return new Response(okBody(), { status: 200 });
    };
    const switched = [];
    const bars = [];
    const result = await synthesizeWithFallback({
      models: ['first', 'second'],
      apiKey: 'k',
      text: 'hi',
      voice: 'Kore',
      progress: () => { bars.push(1); return { stop() {} }; },
      onFallback: (info) => switched.push(info.next),
    });
    assert.equal(result.model, 'second');
    assert.equal(result.audio.subarray(0, 4).toString(), 'RIFF');
    assert.deepEqual(switched, ['second']);
    assert.equal(bars.length, 2);
    assert.equal(calls.length, 2);
    assert.match(calls[0], /\/models\/first:generateContent$/);

    // A bad key or a malformed request changes nothing, so it must not switch models.
    calls.length = 0;
    const quietProgress = () => ({ stop() {} });
    globalThis.fetch = async () => {
      calls.push('once');
      return new Response('bad key', { status: 403 });
    };
    await assert.rejects(
      synthesizeWithFallback({ models: ['first', 'second'], apiKey: 'k', text: 'hi', voice: 'Kore', progress: quietProgress }),
      /403/,
    );
    assert.equal(calls.length, 1);

    // A dropped connection must switch to the next model, as quota errors can arrive this way.
    calls.length = 0;
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (url.includes('/models/first:')) throw new Error('fetch failed', { cause: { code: 'ECONNRESET' } });
      return new Response(okBody(), { status: 200 });
    };
    const retried = await synthesizeWithFallback({ models: ['first', 'second'], apiKey: 'k', text: 'hi', voice: 'Kore', progress: quietProgress });
    assert.equal(retried.model, 'second');
    assert.equal(calls.length, 2);

    globalThis.fetch = async () => new Response('quota', { status: 429 });
    await assert.rejects(
      synthesizeWithFallback({ models: ['first', 'second'], apiKey: 'k', text: 'hi', voice: 'Kore', progress: quietProgress }),
      /429/,
    );
  } finally {
    globalThis.fetch = realFetch;
  }
}
