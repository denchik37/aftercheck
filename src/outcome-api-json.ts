/** Transport JSON only. Decimal metadata is retained, never used for amount arithmetic. */
export const MAX_API_JSON_BYTES = 1_000_000;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

export function parseApiJson(text: string, maxBytes = MAX_API_JSON_BYTES): unknown {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_API_JSON_BYTES) throw new RangeError('API_JSON_INVALID_LIMIT');
  if (typeof text !== 'string' || text.length > maxBytes || new TextEncoder().encode(text).byteLength > maxBytes) throw new RangeError('API_JSON_SIZE_LIMIT');
  let at = 0, nodes = 0;
  const whitespace = () => { while (/[\x20\t\r\n]/.test(text[at] ?? '\0')) at++; };
  function string(): string {
    const start = at++;
    while (at < text.length) {
      const char = text[at++];
      if (char === '"') {
        try { return JSON.parse(text.slice(start, at)); }
        catch { throw new TypeError('API_INVALID_JSON_STRING'); }
      }
      if (char === '\\') at++;
    }
    throw new TypeError('API_UNTERMINATED_JSON_STRING');
  }
  function value(depth: number): unknown {
    if (depth > 48 || ++nodes > 100_000) throw new RangeError('API_JSON_COMPLEXITY_LIMIT');
    whitespace();
    if (text[at] === '"') return string();
    if (text[at] === '{') {
      at++; whitespace();
      const result: Record<string, unknown> = Object.create(null);
      if (text[at] === '}') { at++; return result; }
      while (at < text.length) {
        whitespace();
        if (text[at] !== '"') throw new TypeError('API_INVALID_JSON_KEY');
        const key = string();
        if (FORBIDDEN.has(key)) throw new TypeError('API_UNSAFE_JSON_KEY');
        if (Object.hasOwn(result, key)) throw new TypeError('API_DUPLICATE_JSON_KEY');
        whitespace();
        if (text[at++] !== ':') throw new TypeError('API_INVALID_JSON_OBJECT');
        result[key] = value(depth + 1); whitespace();
        if (text[at] === '}') { at++; return result; }
        if (text[at++] !== ',') throw new TypeError('API_INVALID_JSON_OBJECT');
      }
      throw new TypeError('API_INVALID_JSON_OBJECT');
    }
    if (text[at] === '[') {
      at++; whitespace();
      const result: unknown[] = [];
      if (text[at] === ']') { at++; return result; }
      while (at < text.length) {
        result.push(value(depth + 1)); whitespace();
        if (text[at] === ']') { at++; return result; }
        if (text[at++] !== ',') throw new TypeError('API_INVALID_JSON_ARRAY');
      }
      throw new TypeError('API_INVALID_JSON_ARRAY');
    }
    for (const [word, result] of [['true', true], ['false', false], ['null', null]] as const) {
      if (text.startsWith(word, at)) { at += word.length; return result; }
    }
    const number = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(at));
    if (number) {
      const result = Number(number[0]);
      if (!Number.isFinite(result) || (Number.isInteger(result) && !Number.isSafeInteger(result)) || Object.is(result, -0)) throw new TypeError('API_UNSAFE_JSON_NUMBER');
      at += number[0].length; return result;
    }
    throw new TypeError('API_INVALID_JSON');
  }
  const result = value(0); whitespace();
  if (at !== text.length) throw new TypeError('API_TRAILING_JSON_DATA');
  return result;
}
