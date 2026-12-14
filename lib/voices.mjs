import { bold, cyan, dim, truncate } from './ui.mjs';

export function matchVoices(voices, query) {
  const wanted = query.trim().toLowerCase();
  const byId = voices.filter((voice) => voice.id?.toLowerCase() === wanted);
  if (byId.length) return byId;
  return voices.filter((voice) => voice.name.toLowerCase() === wanted);
}

export function resolveVoice(voices, query) {
  return matchVoices(voices, query)[0];
}

export function filterVoices(voices, { text = '', gender, pitch, category } = {}) {
  const query = text.trim().toLowerCase();
  const norm = (value) => (value ?? '').trim().toLowerCase();
  return voices.filter((voice) => {
    if (gender && norm(voice.gender) !== norm(gender)) return false;
    if (pitch && !norm(voice.pitch).includes(norm(pitch))) return false;
    if (category && !norm(voice.category).includes(norm(category))) return false;
    if (!query) return true;
    return [
      voice.id,
      voice.name,
      voice.gender,
      voice.style,
      voice.pitch,
      voice.category,
      voice.description,
      ...(voice.useCases ?? []),
      voice.stylePrompt,
    ].join(' ').toLowerCase().includes(query);
  });
}

export function formatVoiceTable(voices, { numbered = false, maxWidth = 120, color = false } = {}) {
  const allColumns = [
    ...(numbered ? [{ key: 'no', header: '#', align: 'right' }] : []),
    { key: 'name', header: 'Nama', max: 20 },
    { key: 'gender', header: 'Gender', max: 8 },
    { key: 'pitch', header: 'Pitch', max: 12 },
    { key: 'style', header: 'Style', max: 12 },
    { key: 'category', header: 'Kategori', max: 30 },
    { key: 'description', header: 'Deskripsi' },
  ];
  const SHRINK = [['category', 12], ['pitch', 7], ['style', 6], ['name', 8], ['gender', 6]];
  const rows = voices.map((voice, i) => ({
    no: String(i + 1),
    name: voice.name,
    gender: voice.gender,
    pitch: voice.pitch,
    style: voice.style,
    category: voice.category,
    description: voice.description,
  }));
  const layout = (columns) => {
    const widths = {};
    for (const col of columns) {
      const longest = Math.max(col.header.length, ...rows.map((row) => (row[col.key] ?? '').length));
      widths[col.key] = col.max ? Math.min(longest, col.max) : longest;
    }
    let spare = maxWidth - 2 * (columns.length - 1)
      - columns.filter((col) => col.key !== 'description').reduce((sum, col) => sum + widths[col.key], 0);
    for (const [key, min] of SHRINK) {
      while (key in widths && spare < 10 && widths[key] > min) {
        widths[key]--;
        spare++;
      }
    }
    if ('description' in widths) widths.description = Math.max(10, spare);
    return widths;
  };
  const lineWidth = (columns, widths) => columns.reduce((sum, col) => sum + widths[col.key], 0) + 2 * (columns.length - 1);
  // Narrow terminal: drop the least important trailing columns instead of wrapping.
  let columns = allColumns;
  let widths = layout(columns);
  while (columns.length > 2 && lineWidth(columns, widths) > maxWidth) {
    columns = columns.slice(0, -1);
    widths = layout(columns);
  }
  const renderRow = (row, isHeader = false) => columns
    .map((col) => {
      const value = truncate(String(row[col.key] ?? ''), widths[col.key]);
      const padded = col.align === 'right' ? value.padStart(widths[col.key]) : value.padEnd(widths[col.key]);
      if (isHeader) return color ? bold(padded) : padded;
      return color && col.key === 'name' ? cyan(padded) : padded;
    })
    .join('  ')
    .trimEnd();
  const header = renderRow(Object.fromEntries(columns.map((col) => [col.key, col.header])), true);
  const separatorText = columns.map((col) => '-'.repeat(widths[col.key])).join('  ');
  const separator = color ? dim(separatorText) : separatorText;
  return [header, separator, ...rows.map((row) => renderRow(row))].join('\n');
}
