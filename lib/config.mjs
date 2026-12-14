import { randomBytes } from 'node:crypto';

export const DEFAULT_VOICE = 'Kore';
export const DEFAULT_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];

export function mergeEnv(fileEnv, shellEnv, platform = process.platform) {
  const merged = {};
  const add = (env) => {
    for (const [key, value] of Object.entries(env)) {
      if (value === '') continue;
      // Windows env var names are case-insensitive; fold them so lookups match.
      merged[platform === 'win32' ? key.toUpperCase() : key] = value;
    }
  };
  add(fileEnv);
  add(shellEnv);
  return merged;
}

export function resolveConfig(cli, env) {
  return {
    text: cli.text,
    style: cli.style ?? env.GEMINI_STYLE ?? '',
    voice: cli.voice ?? env.GEMINI_VOICE ?? DEFAULT_VOICE,
    output: cli.output,
    models: resolveModels(cli, env),
    apiKey: env.GEMINI_API_KEY ?? '',
  };
}

// Ordered fallback chain: --model pins one model, env overrides the defaults.
export function resolveModels(cli, env) {
  if (cli.model) return [cli.model];
  const raw = env.GEMINI_MODELS ?? env.GEMINI_MODEL ?? '';
  const list = raw
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((model) => model.trim().replace(/^["']|["']$/g, '').trim())
    .filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
}

// Sortable by name: the timestamp puts files in generation order.
export function randomOutputName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `tts-${stamp}-${randomBytes(2).toString('hex')}.wav`;
}
