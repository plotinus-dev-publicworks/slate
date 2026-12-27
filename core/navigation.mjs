import {activeNoteId, effectiveStatus, notePath, subnoteTabs} from './hierarchy.mjs';
import {validSelection} from './selection.mjs';

const locationLimit = 50, closedLimit = 20;
const empty = {back: [], forward: [], closed: [], recent: []};
const available = (s, id) => typeof id === 'string' && Object.hasOwn(s.notes, id) && effectiveStatus(s, id) !== 'trashed';
const row = (s, parent) => parent === null ? s.workspace.tabs : subnoteTabs(s, parent).tabs;

export function hasOpenPath(s, id) {
  return available(s, id) && notePath(s, id).every(n => row(s, n.parentId).includes(n.id));
}

// Visit open branches only. A root can be closed while its child tabs are remembered.
function openTabs(s) {
  const stack = [...s.workspace.tabs].reverse(), ids = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (ids.has(id)) continue;
    ids.add(id);
    const {tabs} = subnoteTabs(s, id);
    for (let i = tabs.length - 1; i >= 0; i--) stack.push(tabs[i]);
  }
  return ids;
}

export function recentTabIds(s) {
  const focused = activeNoteId(s);
  if (focused === null) return [];
  return [...new Set([focused, ...(s.workspace.navigation?.recent ?? []), ...openTabs(s)])];
}

function location(s) {
  const id = activeNoteId(s);
  return id === null ? null : {id, view: s.workspace.views[id]};
}

const same = (a, b) => a && b && a.id === b.id && (a.view === b.view || JSON.stringify(a.view) === JSON.stringify(b.view));
const push = (stack, entry) => !entry || same(stack.at(-1), entry) ? stack : [...stack.slice(1 - locationLimit), entry];

export function traverse(s, direction, open, setView) {
  const nav = s.workspace.navigation;
  if (!nav?.[direction].length) return;
  const from = location(s), stack = [...nav[direction]];
  while (same(stack.at(-1), from)) stack.pop();
  const destination = stack.pop(), opposite = direction === 'back' ? 'forward' : 'back';
  s.workspace.navigation = {...nav, [direction]: stack};
  if (destination) {
    s.workspace.navigation[opposite] = push(nav[opposite], from);
    open(destination.id);
    setView(destination.id, destination.view);
  }
}

export function reopen(s, open, reorder) {
  const closed = s.workspace.navigation?.closed;
  if (!closed?.length) return;
  let id = closed.at(-1).id;
  // Closing a tab doesn't erase its subtab selection. Follow the current path
  // so a subnote moved elsewhere while closed stays with its new parent.
  while (subnoteTabs(s, id).active) id = subnoteTabs(s, id).active;
  open(id);
  for (const note of notePath(s, id)) {
    const entry = closed.find(item => item.id === note.id);
    if (entry?.parentId === note.parentId) reorder(note.id, entry.index);
  }
}

function recordClosed(previous, s, payload, closed) {
  const removed = new Set(), result = [...closed];
  for (const id of new Set(payload.ids ?? [payload.id])) {
    const note = previous.notes[id];
    if (!note) continue;
    const parentId = note.parentId, tabs = row(previous, parentId);
    if (!tabs.includes(id)) continue;
    if (available(s, id)) {
      const index = tabs.filter(tab => !removed.has(tab)).indexOf(id);
      result.push({id, parentId, index});
    }
    removed.add(id);
  }
  return result.slice(-closedLimit);
}

const visits = new Set(['OPEN', 'FOCUS_TAB', 'NEW', 'DAILY', 'SPLIT', 'UNSPLIT', 'JUMP', 'SWITCH_TAB', 'REOPEN']);
const structural = new Set(['CLOSE', 'STATUS', 'PURGE', 'REPARENT']);

// Called after tab and split reconciliation. Typing, scrolling and settings
// changes share the entire history object without scanning its entries.
export function updateNavigation(previous, s, command) {
  const {type, payload = {}} = command;
  if (!visits.has(type) && !structural.has(type) && type !== 'BACK' && type !== 'FORWARD') return;
  const from = location(previous), to = location(s), switched = from?.id !== to?.id;
  const nav = s.workspace.navigation ?? empty;
  let {back, forward, closed, recent} = nav;

  if (visits.has(type) && (switched || (type === 'JUMP' && !same(from, to)))) {
    back = push(back, from);
    forward = [];
  }
  if (switched) {
    recent = recent.filter(id => id !== to?.id);
    if (from) recent.unshift(from.id);
  }
  if (type === 'CLOSE') closed = recordClosed(previous, s, payload, closed);
  if (structural.has(type)) {
    const open = openTabs(s);
    recent = recent.filter(id => open.has(id));
    const retain = stack => {
      const next = stack.filter(entry => available(s, entry.id));
      // An automatic fallback can land on the most recent saved departure.
      if (switched || next.length !== stack.length) while (same(next.at(-1), to)) next.pop();
      return next;
    };
    back = retain(back);
    forward = retain(forward);
  }
  closed = closed.filter(({id}) => available(s, id) && !hasOpenPath(s, id));

  if (!back.length && !forward.length && !closed.length && !recent.length) delete s.workspace.navigation;
  else s.workspace.navigation = {back, forward, closed, recent};
}

export function validNavigation(s) {
  const nav = s.workspace.navigation;
  if (nav === undefined) return true;
  if (!nav || ![nav.back, nav.forward, nav.closed, nav.recent].every(Array.isArray)) return false;
  // A historical view can point beyond the *current* revision after shortening.
  const validLocation = entry => available(s, entry?.id) && validSelection(entry.view, Number.MAX_SAFE_INTEGER)
    && Number.isInteger(entry.view.scroll) && entry.view.scroll >= 0 && Number.isFinite(entry.view.scrollOffset)
    && ['preview', 'edit'].includes(entry.view.mode);
  const open = openTabs(s);
  return [nav.back, nav.forward].every(stack => stack.length <= locationLimit && stack.every(validLocation))
    && nav.closed.length <= closedLimit && nav.closed.every(entry => available(s, entry?.id) && !open.has(entry.id)
      && (entry.parentId === null || typeof entry.parentId === 'string') && Number.isInteger(entry.index) && entry.index >= 0)
    && new Set(nav.closed.map(entry => entry.id)).size === nav.closed.length
    && !nav.recent.includes(activeNoteId(s)) && new Set(nav.recent).size === nav.recent.length
    && nav.recent.every(id => open.has(id));
}
