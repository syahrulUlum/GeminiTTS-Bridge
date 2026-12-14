const VALUE_FLAGS = {
  '--text': 'text',
  '--style': 'style',
  '--voice': 'voice',
  '--output': 'output',
  '--model': 'model',
  '--filter': 'filter',
  '--gender': 'gender',
  '--pitch': 'pitch',
  '--category': 'category',
};

const BOOLEAN_FLAGS = {
  '--list-voices': 'listVoices',
  '--help': 'help',
  '--self-test': 'selfTest',
};

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    let flag = argv[i];
    let value;
    const eq = flag.indexOf('=');
    if (eq !== -1) {
      value = flag.slice(eq + 1);
      flag = flag.slice(0, eq);
    }
    if (Object.hasOwn(VALUE_FLAGS, flag)) {
      if (value === undefined) {
        value = argv[++i];
        if (value === undefined || value.startsWith('--')) {
          throw new Error(`Nilai untuk ${flag} tidak ada. Jika nilainya diawali "--", pakai ${flag}="..."`);
        }
      }
      args[VALUE_FLAGS[flag]] = value;
    } else if (Object.hasOwn(BOOLEAN_FLAGS, flag)) {
      if (value !== undefined) throw new Error(`Opsi ${flag} tidak menerima nilai.`);
      args[BOOLEAN_FLAGS[flag]] = true;
    } else {
      throw new Error(`Opsi tidak dikenal: ${flag}`);
    }
  }
  return args;
}

const LIST_FILTERS = ['filter', 'gender', 'pitch', 'category'];

// The list filters mean nothing without --list-voices; say so instead of ignoring them.
export function checkArgUsage(args) {
  const stray = LIST_FILTERS.filter((key) => args[key] !== undefined);
  if (stray.length && !args.listVoices) {
    throw new Error(`${stray.map((key) => `--${key}`).join(', ')} hanya dipakai bersama --list-voices.`);
  }
  return args;
}

function stripComment(value) {
  let quote = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if ((ch === '"' || ch === "'") && (i === 0 || /[\s,\[]/.test(value[i - 1]))) {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
      return value.slice(0, i).trim();
    }
  }
  return value.trim();
}

export function parseEnv(content) {
  const env = {};
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) {
      console.warn(`Baris .env ke-${i + 1} diabaikan: tidak ada "=".`);
      continue;
    }
    const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, '');
    let value = stripComment(trimmed.slice(eq + 1));
    // A list may span lines: [ model-a, model-b ] with one model per line.
    if (value.startsWith('[')) {
      while (!value.includes(']') && i + 1 < lines.length) {
        const next = lines[i + 1].trim();
        if (next.startsWith('#')) {
          i++;
          continue;
        }
        if (/^[^\s=]+=/.test(next)) break;
        i++;
        if (next) value += ` ${stripComment(next)}`;
      }
    }
    if (value.length >= 2 && (value.startsWith('"') || value.startsWith("'")) && value.endsWith(value[0])) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}
