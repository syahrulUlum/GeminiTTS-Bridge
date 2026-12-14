#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { checkArgUsage, parseArgs, parseEnv } from './lib/args.mjs';
import { DEFAULT_MODELS, DEFAULT_VOICE, mergeEnv, randomOutputName, resolveConfig } from './lib/config.mjs';
import { filterVoices, formatVoiceTable, resolveVoice } from './lib/voices.mjs';
import { VOICE_DATA } from './lib/voices-data.mjs';
import { describeError, synthesizeWithFallback } from './lib/gemini.mjs';
import { askInteractive } from './lib/interactive.mjs';
import { runSelfTest } from './lib/selftest.mjs';
import { bold, green, red, yellow } from './lib/ui.mjs';

const HELP = `Gemini TTS CLI

Pemakaian:
  node gemini-tts.mjs --text "Halo dunia" [opsi]
  node gemini-tts.mjs                  (mode interaktif di terminal)

Opsi:
  --text <teks>       Teks yang akan dibacakan (wajib di mode CLI)
  --style <gaya>      Gaya bicara, mis. "ceria" (opsional)
  --voice <nama>      Voice, lihat --list-voices (default: ${DEFAULT_VOICE})
  --output <file>     Nama file WAV keluaran (default: output/tts-<tanggal>-<jam>-<acak>.wav)
  --model <model>     Pakai satu model saja, tanpa fallback (default: dari GEMINI_MODELS)
  --list-voices       Tampilkan 30 voice bawaan beserta deskripsi
  --filter <kata>     Cari di semua data voice (nama, kategori, use case, dll.)
  --gender <gender>   Saring gender: male, female
  --pitch <pitch>     Saring pitch, mis. high, medium, low
  --category <kata>   Saring kategori, mis. "podcast"
  --self-test         Jalankan self-test bawaan
  --help              Tampilkan bantuan ini

Mode interaktif:
  Tanpa argumen di terminal, teks, style, dan voice ditanyakan satu per satu.
  Teks boleh banyak baris (paste), akhiri dengan baris berisi ".".
  Saat memilih voice, daftar bisa dipersempit dengan kata kunci.

Input pipa:
  Tanpa --text, stdin non-terminal dibaca sebagai teks (berhenti di "." atau
  EOF); style dan voice memakai default dari .env/environment.

Contoh:
  node gemini-tts.mjs --text "Halo dunia"
  node gemini-tts.mjs --text "Halo" --voice Puck --style ceria --output halo.wav
  node gemini-tts.mjs --list-voices --filter warm
  node gemini-tts.mjs --list-voices --gender female --category podcast

.env:
  GEMINI_API_KEY   API key Gemini (wajib)
  GEMINI_VOICE     Voice default (default: ${DEFAULT_VOICE})
  GEMINI_STYLE     Style default
  GEMINI_MODELS    Daftar model berurutan, satu model per baris. Model
                   berikutnya dipakai otomatis saat kuota habis (429), model
                   tidak ada (404), server sibuk (5xx), koneksi putus, atau
                   audio terpotong. Hanya error key/request (400/401/403)
                   yang langsung berhenti.
                   GEMINI_MODELS=[
                     ${DEFAULT_MODELS.join(',\n                     ')}
                   ]
  GEMINI_MODEL     Satu model (cara lama, masih didukung)

Catatan:
  Metadata voice (gender, pitch, style, kategori, use case) berasal dari data
  Gemini yang diberikan user. --filter mencari di semua field tersebut.`;

const OUTPUT_DIR = 'output';

async function main() {
  const args = checkArgUsage(parseArgs(process.argv.slice(2)));
  if (args.help) {
    console.log(HELP);
    return;
  }
  if (args.selfTest) {
    await runSelfTest();
    console.log('Self-test lulus.');
    return;
  }
  if (args.listVoices) {
    const matches = filterVoices(VOICE_DATA, {
      text: args.filter,
      gender: args.gender,
      pitch: args.pitch,
      category: args.category,
    });
    if (!matches.length) {
      console.log('Tidak ada voice yang cocok.');
    } else {
      console.log(bold(`${matches.length} voice bawaan:`));
      console.log(formatVoiceTable(matches, {
        maxWidth: process.stdout.columns ?? 120,
        color: Boolean(process.stdout.isTTY),
      }));
    }
    return;
  }
  // .env sits next to this script; non-empty values already in the environment win.
  const envFile = new URL('.env', import.meta.url);
  const fileEnv = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const config = resolveConfig(args, mergeEnv(fileEnv, process.env));
  if (config.text === undefined) {
    let input = process.stdin;
    if (!process.stdin.isTTY) {
      const piped = readFileSync(0, 'utf8');
      if (!piped.trim()) {
        console.log(HELP);
        return;
      }
      input = Readable.from([piped]);
    }
    if (!config.apiKey) throw new Error('GEMINI_API_KEY belum diisi. Isi di .env atau environment.');
    Object.assign(config, await askInteractive(config, VOICE_DATA, input));
  }
  if (!config.apiKey) throw new Error('GEMINI_API_KEY belum diisi. Isi di .env atau environment.');
  if (!config.text.trim()) throw new Error('Teks tidak boleh kosong.');
  const voice = resolveVoice(VOICE_DATA, config.voice);
  if (!voice) throw new Error(`Voice "${config.voice}" tidak dikenal. Lihat daftar dengan --list-voices.`);
  const output = config.output || join(OUTPUT_DIR, randomOutputName());
  const startedAt = Date.now();
  const { model, audio } = await synthesizeWithFallback({
    models: config.models,
    apiKey: config.apiKey,
    text: config.text,
    style: config.style,
    voice: voice.name,
    onFallback: ({ model: failed, next, err }) => {
      const reason = err.status ?? err.cause?.code ?? err.message;
      console.error(yellow(`Model ${failed} gagal (${reason}). Beralih ke ${next}...`));
    },
  });
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, audio);
  console.log(green(`Audio disimpan ke ${output} (model ${model}, ${Math.round((Date.now() - startedAt) / 1000)}s)`));
}

try {
  await main();
} catch (err) {
  console.error(red(describeError(err)));
  process.exitCode = 1;
}
