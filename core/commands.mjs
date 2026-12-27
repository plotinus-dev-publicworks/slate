// Menu order and command names are shared by Electron, the title bar and quick lookup.
// Shortcuts with a local owner (e.g. CodeMirror) are hints, not native accelerators.
const entry = (id, label, shortcut, keywords) => ({id, label, shortcut, keywords});

export const menus = {
  File: [
    entry('new', 'New note', 'Mod+N'),
    entry('daily', 'Daily scratchpad', 'Mod+Shift+D', 'today'),
    entry('import', 'Import text files…', 'Mod+O'), null,
    entry('flush', 'Save now', 'Mod+S'),
    entry('export', 'Export note…', 'Mod+Shift+S'),
    entry('exportAll', 'Export all notes…'),
    entry('backup', 'Back up library', null, 'backup'), null,
    entry('close', 'Close tab', 'Mod+W'),
    entry('reopen', 'Reopen closed tab', 'Mod+Shift+T', 'undo close restore tab'),
    entry('settings', 'Settings…', 'Mod+,', 'preferences library fonts'),
    entry('quit', 'Quit Slate')
  ],
  Edit: [
    entry('undo', 'Undo', 'Mod+Z'), entry('redo', 'Redo', 'Mod+Shift+Z'), null,
    entry('cut', 'Cut', 'Mod+X'), entry('copy', 'Copy', 'Mod+C'),
    entry('paste', 'Paste', 'Mod+V'), entry('selectAll', 'Select all', 'Mod+A'), null,
    entry('selectNext', 'Select next occurrence', 'Mod+D', 'multiple cursors match'),
    entry('splitLines', 'Split selection into lines', 'Mod+Shift+L', 'multiple cursors'),
    entry('singleCursor', 'Keep primary selection', 'Esc', 'single cursor'), null,
    entry('find', 'Find / replace', 'Mod+F'),
    entry('search', 'Search all notes', 'Mod+Shift+F', 'find text')
  ],
  View: [
    entry('quick', 'Go to Anything…', 'Mod+P', 'goto jump notes headings groups line'),
    entry('palette', 'Command palette…', 'Mod+K', 'actions'),
    entry('back', 'Go back', 'Alt+←'), entry('forward', 'Go forward', 'Alt+→'), null,
    entry('sidebar', 'Toggle sidebar', 'Mod+\\'),
    entry('split', 'Split view…', 'Mod+Shift+\\', 'open side by side'),
    entry('focus', 'Distraction-free mode', 'Mod+Shift+Enter', 'focus'),
    entry('preview', 'Markdown preview', 'Mod+Shift+P', 'edit note'), null,
    entry('wrap', 'Word wrap'), entry('lines', 'Line numbers'),
    entry('larger', 'Larger text', 'Mod+=', 'increase font size'),
    entry('smaller', 'Smaller text', 'Mod+-', 'decrease font size')
  ],
  Note: [
    entry('newSubnote', 'New subnote'), entry('reparent', 'Move under note…'), null,
    entry('rename', 'Rename…'), entry('pin', 'Pin / unpin'),
    entry('move', 'Move to group…'), entry('link', 'Insert note link…'),
    entry('history', 'Version history', null, 'restore revision'), null,
    entry('archive', 'Archive / restore'), entry('trash', 'Move to Trash', null, 'delete')
  ],
  Help: [
    entry('help', 'Welcome & shortcuts', null, 'keyboard help'),
    entry('updates', 'Check for updates…'), entry('about', 'About Slate'),
    entry('showData', 'Open library folder')
  ]
};

export const commands = Object.values(menus).flat().filter(Boolean);
export const commandById = new Map(commands.map(item => [item.id, item]));
export const editorActions = new Set(['selectNext', 'splitLines', 'singleCursor']);
export const clipboardActions = new Set(['cut', 'copy', 'paste', 'selectAll']);
export const themes = {paper:'Paper', dark:'Midnight', forest:'Forest', system:'System'};

export function shortcutLabel(keys, mac) {
  return keys?.replace('Mod', mac ? '⌘' : 'Ctrl').replaceAll('+', ' ') ?? '';
}

const needsNote = new Set([
  ...menus.Note.filter(Boolean).map(item => item.id),
  'export', 'preview', 'split', 'undo', 'redo', ...editorActions, ...clipboardActions
]);

// Unavailable actions stay discoverable in menus. Only executable ones appear in the palette.
export function available(id, workspace, active, archived) {
  if (id === 'reopen') return !!workspace.navigation?.closed?.length;
  if (id === 'back' || id === 'forward') return !workspace.collection && !!workspace.navigation?.[id]?.length;
  if (id === 'close' || id === 'find') return !!(active || workspace.collection);
  if (needsNote.has(id) && (!active || workspace.collection)) return false;
  if (archived && (id === 'newSubnote' || id === 'reparent')) return false;
  if (editorActions.has(id) || clipboardActions.has(id)) {
    const view = workspace.views[active];
    if (view?.mode === 'preview') return false;
    if (id === 'singleCursor' && !view?.extra?.length) return false;
  }
  return true;
}

export function menuLabel(item, split) {
  return split && item.id === 'split' ? 'Exit split view' : item.label;
}

export function paletteCommands(workspace, active, archived, mac) {
  const list = commands.filter(item => item.id !== 'palette' && available(item.id, workspace, active, archived))
    .map(item => ({...item, label:menuLabel(item, workspace.split), shortcut:shortcutLabel(item.shortcut, mac)}));
  list.push(entry('groupNew', 'New group…'), entry('openArchive', 'Open Archive'), entry('openTrash', 'Open Trash'));
  for (const [key, name] of Object.entries(themes)) list.push(entry('theme-' + key, name + ' theme', null, 'color appearance'));
  return list;
}
