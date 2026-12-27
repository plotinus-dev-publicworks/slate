import {markdownLanguage} from '@codemirror/lang-markdown';
import {imageText} from './attachments.mjs';
import {activeNoteId, effectiveGroupId, effectiveStatus, groups, notePath, revision, searchNotes, title} from './model.mjs';

const fold = value => value.normalize('NFC').toLowerCase();

// An exact label beats a prefix, a substring, then a loose ordered match.
// Penalize skipped characters without building regexes from user input.
function score(value, query) {
  const text = fold(value);
  if (text === query) return 6;
  if (text.startsWith(query)) return 5;
  const start = text.indexOf(query);
  if (start >= 0) return 3 + 1 / (1 + start);
  let cursor = 0;
  for (const char of query) {
    if (char === ' ') continue;
    const next = text.indexOf(char, cursor);
    if (next === -1) return 0;
    cursor = next + char.length;
  }
  return 1 + query.length / (cursor + query.length);
}

function rank(items, filter) {
  if (!filter) return items;
  const query = fold(filter);
  const matches = [];
  for (const item of items) {
    const label = score(item.label, query);
    const extra = item.keywords || item.path;
    const weight = extra && label < 5 ? Math.max(label, score(extra, query) * 0.7) : label;
    if (weight) matches.push({item, weight});
  }
  return matches.sort((a, b) => b.weight - a.weight).map(match => match.item);
}

function noteRows(state) {
  return searchNotes(state, '').map(({id}) => {
    const group = effectiveGroupId(state, id);
    const path = notePath(state, id).map(note => title(state, note.id));
    const label = path.pop();
    if (group) path.unshift(state.groups[group].name);
    return {
      type:'note', id, label, group, detail:path.join(' / '),
      path:path.length ? [...path, label].join('/') : '',
      archived:effectiveStatus(state, id) === 'archived'
    };
  });
}

function headingRows(text, id) {
  const rows = [];
  let line = 1, offset = 0;
  // The editor grammar provides exact UTF-16 offsets, including Setext
  // headings and nested blocks, and excludes heading-like text in code.
  markdownLanguage.parser.parse(text).iterate({enter({name, node, from, to}) {
    if (!/^(ATX|Setext)Heading[1-6]$/.test(name)) return;
    while (offset < from) if (text[offset++] === '\n') line++;
    const start = name.startsWith('ATX') ? node.firstChild.to : from;
    const end = node.lastChild.name === 'HeaderMark' && node.lastChild.from > from ? node.lastChild.from : to;
    const label = text.slice(start, end).trim().replace(/\s+/g, ' ');
    rows.push({type:'jump', id, position:from, label:label || 'Untitled heading', detail:`Line ${line}`});
    return false;
  }});
  return rows;
}

function lineResult(text, id, filter) {
  const number = Number(filter);
  let line = 1, position = 0;
  if (/^\d+$/.test(filter) && number > 0) {
    while (line < number) {
      const end = text.indexOf('\n', position);
      if (end < 0) break;
      position = end + 1;
      line++;
    }
    if (line === number) return {items:[{type:'jump', id, position, label:`Line ${number}`}]};
    return {items:[], empty:`This note ends at line ${line}.`};
  }
  return {items:[], empty:'Enter a line number starting at 1.'};
}

// Derived rows live only for the current popup and library snapshot. Opening
// the command palette need not enumerate notes or parse the active document.
export function quickLookup(state) {
  const focused = state.workspace.collection ? null : activeNoteId(state);
  let notes, headings;
  function results(query, commands = []) {
    const input = query.trim();
    const filter = input.slice(1).trim();
    switch (input[0]) {
      case '>':
        return {items:rank(commands.map(command => ({...command, type:'command'})), filter), empty:'No matching commands.'};
      case '#': {
        const slash = filter.indexOf('/');
        const name = slash < 0 ? filter : filter.slice(0, slash).trim();
        const matches = rank(groups(state).map(g => ({type:'group', id:g.id, label:g.name})), name);
        if (!filter || !matches.length) return {items:matches, empty:'No matching groups.'};
        const ids = new Set(matches.map(group => group.id));
        const members = (notes ??= noteRows(state)).filter(note => ids.has(note.group));
        if (slash < 0) return {items:[...matches, ...members]};
        return {items:rank(members, filter.slice(slash + 1).trim()), empty:'No matching notes in these groups.'};
      }
      case '@':
      case ':': {
        if (!focused) return {items:[], empty:'Open a note first.'};
        const text = revision(state, focused).text;
        if (input[0] === ':') return lineResult(text, focused, filter);
        headings ??= headingRows(text, focused);
        return {items:rank(headings, filter), empty:headings.length ? 'No matching headings.' : 'No Markdown headings in this note.'};
      }
      default:
        return {items:rank(notes ??= noteRows(state), input), empty:'No matching notes.'};
    }
  }
  return {results, focused};
}

export function quickPreview(state, item) {
  if (item?.type !== 'note' && item?.type !== 'jump') return null;
  const text = revision(state, item.id).text;
  const start = item.position ?? 0;
  const excerpt = imageText(text.slice(start, start + 640));
  if (item.type === 'jump' && /^\s*\n/.test(excerpt)) return 'Empty line';
  return excerpt.trimStart() || (item.type === 'jump' ? 'Empty line' : 'Empty note');
}

export function quickChoice(item, focused, split = false) {
  const {type, id} = item;
  if (type === 'note') return {type, id, split:Boolean(split && focused && focused !== id)};
  if (type === 'jump') return {type, id, position:item.position};
  return {type, id};
}
