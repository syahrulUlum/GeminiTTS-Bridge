import { createInterface } from 'node:readline/promises';
import { filterVoices, formatVoiceTable, matchVoices, resolveVoice } from './voices.mjs';
import { bold, dim, yellow } from './ui.mjs';

const MAX_SHOWN = 25;

export async function askInteractive(defaults, voices, input = process.stdin, output = process.stdout) {
  const defaultVoice = resolveVoice(voices, defaults.voice);
  if (!defaultVoice) throw new Error(`Voice "${defaults.voice}" tidak dikenal. Lihat daftar dengan --list-voices.`);
  const maxWidth = output.columns ?? 100;
  const rl = createInterface({ input, output, prompt: '' });
  try {
    // Line iterator instead of rl.question: keeps lines that arrive in one chunk (piped input).
    const lines = rl[Symbol.asyncIterator]();
    const say = (message = '') => output.write(`${message}\n`);
    const ask = async (prompt) => {
      output.write(prompt);
      const { value, done } = await lines.next();
      return done ? null : value;
    };
    let text = '';
    let eof = false;
    const nextLine = async () => {
      const { value, done } = await lines.next();
      if (done) {
        eof = true;
        return null;
      }
      return value;
    };
    while (!text) {
      output.write(bold('Teks (boleh banyak baris, akhiri dengan baris "."): '));
      const collected = [];
      for (;;) {
        const line = await nextLine();
        if (line === null) break;
        if (line.trim() === '.') break;
        collected.push(line);
      }
      text = collected.join('\n').trim();
      if (!text) {
        if (eof) throw new Error('Teks tidak boleh kosong.');
        say(yellow('Teks kosong, coba lagi.'));
      }
    }
    if (eof) return { text, style: defaults.style, voice: defaultVoice.name };
    const styleLine = await ask(bold(`Style (opsional) [${defaults.style || 'kosong'}]: `));
    if (styleLine === null) return { text, style: defaults.style, voice: defaultVoice.name };
    const style = styleLine.trim() || defaults.style;
    say();
    let search = '';
    for (;;) {
      const matches = filterVoices(voices, { text: search });
      const shown = matches.slice(0, MAX_SHOWN);
      if (shown.length) say(formatVoiceTable(shown, { numbered: true, maxWidth, color: Boolean(output.isTTY) }));
      else say(yellow(`Tidak ada voice yang cocok dengan "${search}".`));
      if (matches.length > shown.length) {
        say(dim(`Menampilkan ${shown.length} dari ${matches.length}. Persempit dengan kata kunci.`));
      }
      say();
      const answerLine = await ask(bold(`Pilih voice [nomor / kata kunci, Enter = ${defaultVoice.name}]: `));
      if (answerLine === null) return { text, style, voice: defaultVoice.name };
      const answer = answerLine.trim();
      if (!answer) return { text, style, voice: defaultVoice.name };
      if (/^\d+$/.test(answer)) {
        const index = Number(answer);
        if (index >= 1 && index <= shown.length) return { text, style, voice: shown[index - 1].name };
        say(yellow(`Nomor ${answer} tidak ada di daftar.`));
        continue;
      }
      const exact = matchVoices(voices, answer);
      if (exact.length === 1) return { text, style, voice: exact[0].name };
      search = answer;
    }
  } finally {
    rl.close();
  }
}
