// One command per chord. Leave selection and clipboard bindings to the focused control.
import {commands, editorActions, clipboardActions} from './commands.mjs';

const globalKeys = new Map();
for (const {id, shortcut} of commands) {
  if (!shortcut?.startsWith('Mod+') || editorActions.has(id) || clipboardActions.has(id)) continue;
  globalKeys.set(shortcut.slice(4).toLowerCase(), id);
}
globalKeys.set('y', 'redo');

export function shortcutAction(key, shift = false) {
  const k = key.toLowerCase();
  if (k === '+' || k === '=') return 'larger';
  if (shift && k === '|') return 'split';
  return globalKeys.get((shift ? 'shift+' : '') + k) ?? null;
}
