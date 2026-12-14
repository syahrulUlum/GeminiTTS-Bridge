const BAR_WIDTH = 24;
// Rough Indonesian speech rate (~15 characters per second), then assume
// generation runs about 5x faster than the audio it produces.
// shortcut: this is an estimate only; the API reports nothing until the whole
// audio is ready, so the bar can run past 100% and keeps counting.
const CHARS_PER_SECOND = 15;
const SPEEDUP = 5;

export function estimateSeconds(text) {
  return Math.max(3, Math.round(text.length / CHARS_PER_SECOND / SPEEDUP));
}

export function startProgress(text, label = '', output = process.stderr) {
  if (!output.isTTY) return { stop() {} };
  const total = estimateSeconds(text);
  const started = Date.now();
  const draw = () => {
    const elapsed = Math.round((Date.now() - started) / 1000);
    const ratio = Math.min(1, elapsed / total);
    const filled = Math.round(ratio * BAR_WIDTH);
    const bar = `${'█'.repeat(filled)}${'░'.repeat(BAR_WIDTH - filled)}`;
    const percent = String(Math.round(ratio * 100)).padStart(3);
    const tail = elapsed > total ? `+${elapsed - total}s` : `sisa ~${total - elapsed}s`;
    output.write(`\r\x1b[2K  ${label} [${bar}] ${percent}%  ${elapsed}s / ~${total}s  ${tail}`);
  };
  draw();
  const timer = setInterval(draw, 200);
  return {
    stop() {
      clearInterval(timer);
      output.write('\r\x1b[2K');
    },
  };
}
