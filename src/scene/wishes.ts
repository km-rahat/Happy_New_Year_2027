const WISH_TEMPLATES: readonly string[] = [
  'May 2027 bring quiet mornings, brave beginnings, and light that stays.',
  'Wishing you steady days, warm tables, and moments worth remembering.',
  'May the year ahead open gently and meet every hope halfway.',
  'Here is to clear skies, good health, and small joys found often.',
  'May 2027 unfold with patience, wonder, and people who feel like home.',
  'Wishing you unhurried joy, lasting peace, and work that fills your days.',
];

export function sanitizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 28);
}

export function buildPersonalWish(rawName: string, indexOffset = 0): { name: string; line: string } {
  const clean = sanitizeName(rawName);
  const name = clean.length > 0 ? clean : 'You';
  let hash = indexOffset;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const line = WISH_TEMPLATES[hash % WISH_TEMPLATES.length];
  return { name, line };
}
