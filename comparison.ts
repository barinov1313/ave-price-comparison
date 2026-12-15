export type Field = 'price' | 'cents' | 'weight';
export type Tag = { id: string; price: string; cents: string; weight: string };
export type Rank = 'best' | 'worst' | 'equal';

export function newTag(id: string): Tag {
  return { id, price: '', cents: '00', weight: '' };
}

export function digits(value: string, field: Field) {
  const clean = value.replace(/[^0-9]/g, '');
  return field === 'cents' ? clean.slice(0, 2) : clean;
}

export function normalize(value: string, field: Field) {
  if (field === 'cents') return value.padStart(2, '0');
  return value === '' ? '' : BigInt(value).toString();
}

export function adjustedValue(field: Field, start: bigint, vertical: number, horizontal: number) {
  const place = field === 'cents' ? 10n : 100n;
  let higher = start / place + BigInt(vertical);
  if (higher < 0n) higher = 0n;
  if (field === 'cents' && higher > 9n) higher = 9n;
  const lower = ((start % place + BigInt(horizontal)) % place + place) % place;
  return normalize(String(higher * place + lower), field);
}

export function screenSteps(delta: number, negativeRange: number, positiveRange: number, steps: number) {
  const range = delta < 0 ? negativeRange : positiveRange;
  return Math.sign(delta) * Math.floor(Math.min(1, Math.abs(delta) / Math.max(1, range)) * steps);
}

function rate(tag: Tag) {
  const grams = BigInt(tag.weight || '0');
  if (grams === 0n || tag.price === '') return null;
  const amount = BigInt(tag.price) * 100n + BigInt(tag.cents || '0');
  return { grams, amount };
}

export function costPerKg(tag: Tag) {
  const value = rate(tag);
  if (!value) return '—';
  return ((value.amount * 10n + value.grams / 2n) / value.grams).toLocaleString('ru-RU');
}

export function compareTags(tags: Tag[]) {
  const ranked = tags.flatMap(tag => {
    const value = rate(tag);
    return value ? [{ id: tag.id, ...value }] : [];
  });
  if (ranked.length < 2) return new Map<string, Rank>();
  const compare = (left: typeof ranked[number], right: typeof ranked[number]) =>
    left.amount * right.grams - right.amount * left.grams;
  let best = ranked[0];
  let worst = ranked[0];
  for (const tag of ranked.slice(1)) {
    if (compare(tag, best) < 0n) best = tag;
    if (compare(tag, worst) > 0n) worst = tag;
  }
  const result = new Map<string, Rank>();
  for (const tag of ranked) {
    if (best === worst) result.set(tag.id, 'equal');
    else if (compare(tag, best) === 0n) result.set(tag.id, 'best');
    else if (compare(tag, worst) === 0n) result.set(tag.id, 'worst');
  }
  return result;
}
