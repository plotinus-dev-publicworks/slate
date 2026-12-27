import React from 'react';
import {commandById, shortcutLabel} from '../core/commands.mjs';

const groups = [
  ['Navigate', ['quick', ['Open result beside this note', 'Mod+Enter'], 'palette', 'back', 'forward', ['Switch recent tabs', 'Ctrl+Tab'], 'reopen', 'search', 'split']],
  ['Edit', ['selectNext', ['Add a cursor', 'Alt+Click'], 'splitLines', 'singleCursor', 'find', 'undo', 'redo']],
  ['Workspace', ['new', 'close', 'daily', 'export', 'settings', 'preview', 'focus', 'sidebar']]
];

export function Shortcuts() {
  return <>
    <p className="dialog-description">Open Go to Anything and type a note title, <kbd>@</kbd> for headings, <kbd>:</kbd> for a line, <kbd>#</kbd> for groups or <kbd>&gt;</kbd> for commands.</p>
    {groups.map(([group, entries]) => <section key={group} className="shortcut-list">
      <h3>{group}</h3>
      {entries.map(item => {
        const {label, shortcut} = Array.isArray(item) ? {label:item[0], shortcut:item[1]} : commandById.get(item);
        return <div key={label}><span>{label}</span><kbd>{shortcutLabel(shortcut, window.margin?.platform === 'darwin')}</kbd></div>;
      })}
    </section>)}
    <p className="fine-print">Drag tabs to reorder them. Drag a note onto a group to move it. Right-click notes and groups for more options. Double-click a note’s heading to rename it.</p>
  </>;
}
