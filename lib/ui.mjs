const colorEnabled = process.env.NO_COLOR === undefined && Boolean(process.stdout.isTTY);

const wrap = (code) => (text) => (colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : String(text));

export const bold = wrap('1');
export const dim = wrap('2');
export const cyan = wrap('36');
export const green = wrap('32');
export const yellow = wrap('33');
export const red = wrap('31');

export function truncate(text, max) {
  if (max === Infinity || text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}
