// CodeMirror and SQLite both address text in UTF-16 code units.
export function position(text, value) {
  let pos = Number.isFinite(value) ? Math.trunc(Math.min(text.length, Math.max(0, value))) : 0;
  if (pos && pos < text.length && /[\uD800-\uDBFF]/.test(text[pos - 1]) && /[\uDC00-\uDFFF]/.test(text[pos])) pos--;
  return pos;
}

const start = range => Math.min(range.anchor, range.head);
const end = range => Math.max(range.anchor, range.head);
const compare = (a, b) => start(a) - start(b) || end(a) - end(b);
const before = (a, b) => end(a) < start(b) || (end(a) === start(b) && b.anchor !== b.head);

export function selection(text, value = {}) {
  const clamp = range => ({anchor:position(text, range.anchor), head:position(text, range.head)});
  const main = clamp(value);
  if (value.extra === undefined) return main;
  if (!Array.isArray(value.extra) || value.extra.some(r => !Number.isInteger(r?.anchor) || !Number.isInteger(r?.head))) {
    throw new Error('Invalid secondary selection.');
  }
  // Clamping onto a shorter revision may merge cursor positions. Prefer the
  // primary range, preserving the direction of each surviving range.
  const extra = [];
  for (const range of value.extra.map(clamp).sort(compare)) {
    if (!before(range, main) && !before(main, range)) continue;
    if (!extra.length || before(extra.at(-1), range)) extra.push(range);
  }
  if (extra.length) main.extra = extra;
  return main;
}

export function validSelection(value, length) {
  const valid = range => Number.isInteger(range?.anchor) && Number.isInteger(range?.head)
    && start(range) >= 0 && end(range) <= length;
  if (!valid(value)) return false;
  const {extra} = value;
  return extra === undefined || (Array.isArray(extra) && extra.length > 0 && extra.every((r, i) =>
    valid(r) && (before(r, value) || before(value, r)) && (!i || before(extra[i - 1], r))));
}

export function freezeSelection(value) {
  if (value?.extra) {
    for (const range of value.extra) Object.freeze(range);
    Object.freeze(value.extra);
  }
  Object.freeze(value);
}
