import { startProgress } from './progress.mjs';

export const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const TIMEOUT_BASE_MS = 120_000;
const TIMEOUT_PER_CHAR_MS = 50;
const TIMEOUT_MAX_MS = 600_000;

// Generation time grows with text length; keep the wait bounded but generous.
export function requestTimeout(text) {
  return Math.min(TIMEOUT_MAX_MS, TIMEOUT_BASE_MS + text.length * TIMEOUT_PER_CHAR_MS);
}

export function describeError(err) {
  const message = err instanceof Error ? err.message : String(err);
  const cause = err?.cause;
  const code = cause?.code;
  const detail = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined;
  let hint = '';
  if (err?.name === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'UND_ERR_HEADERS_TIMEOUT') {
    hint = ' Batas waktu request habis. Audio mungkin sudah digenerate dan memakai kuota; cek pemakaian sebelum mengulang.';
  } else if (err?.status === 429) {
    hint = ' Kuota model ini habis atau terlalu banyak request. Tambah model lain di GEMINI_MODELS atau tunggu reset kuota.';
  } else if (err?.status === 404) {
    hint = ' Model tidak tersedia. Cek ejaan nama model di GEMINI_MODELS.';
  } else if (['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'UND_ERR_SOCKET'].includes(code)) {
    hint = ' Koneksi terputus saat request berjalan. Request mungkin sudah diproses dan memakai kuota; cek pemakaian sebelum mengulang.';
  }
  return `Error: ${message}${detail ? ` (${detail})` : ''}${hint}`;
}

// Bad key or malformed request fails the same way on every model; anything else
// (quota, missing model, 5xx, dropped connection, truncated audio) may not.
const SHARED_ERROR_STATUSES = new Set([400, 401, 403]);

export function canFallback(err) {
  return !SHARED_ERROR_STATUSES.has(err?.status);
}

export function extractAudio(json) {
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  const inline = parts.find((part) => part.inlineData?.data);
  const finish = json?.candidates?.[0]?.finishReason;
  if (!inline) {
    const blocked = json?.promptFeedback?.blockReason;
    const text = parts.filter((part) => part.text).map((part) => part.text).join(' ');
    throw new Error(`Respons API tidak berisi audio.${blocked ? ` Diblokir: ${blocked}.` : ''}${finish ? ` finishReason: ${finish}.` : ''}${text ? ` Teks dari model: ${text}` : ''}`);
  }
  if (finish && finish !== 'STOP') throw new Error(`Audio terpotong (finishReason: ${finish}). Pecah teksnya atau pakai model lain.`);
  return inline.inlineData;
}

// The API sends the real rate in the mimeType, e.g. "audio/L16;codec=pcm;rate=24000".
export function sampleRate(mimeType, fallback = 24000) {
  return Number(/rate=(\d+)/.exec(mimeType ?? '')?.[1]) || fallback;
}

export function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const byteRate = (sampleRate * channels * bits) / 8;
  const blockAlign = (channels * bits) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// generateContent returns raw PCM, but some models already send a WAV.
export function toWav(raw, sampleRateHz = 24000) {
  return raw.subarray(0, 4).toString() === 'RIFF' ? raw : pcmToWav(raw, sampleRateHz);
}

export async function synthesize({ apiKey, model, text, style, voice }) {
  const prompt = style ? `Bacakan dengan gaya ${style}: ${text}` : text;
  const res = await fetch(`${API_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(requestTimeout(text)),
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
        },
      },
    }),
  });
  if (!res.ok) {
    const err = new Error(`Gemini API error ${res.status}: ${await res.text()}`);
    err.status = res.status;
    throw err;
  }
  const inline = extractAudio(await res.json());
  return toWav(Buffer.from(inline.data, 'base64'), sampleRate(inline.mimeType));
}

// Try each model in order; switch only on errors another model can fix.
export async function synthesizeWithFallback({ models, onFallback, progress = startProgress, ...options }) {
  for (const [i, model] of models.entries()) {
    const bar = progress(options.text, model);
    try {
      const audio = await synthesize({ ...options, model });
      bar.stop();
      return { model, audio };
    } catch (err) {
      bar.stop();
      const next = models[i + 1];
      if (!next || !canFallback(err)) throw err;
      onFallback?.({ model, next, err });
    }
  }
}
