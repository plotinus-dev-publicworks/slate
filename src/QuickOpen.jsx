import React, {useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Archive, Command, FileText, Folder, Heading, ListOrdered, Search, X} from 'lucide-react';
import {quickChoice, quickLookup, quickPreview} from '../core/quick-open.mjs';
import {VirtualList} from './VirtualList.jsx';
import './quick-open.css';

const modes = [
  ['', 'Notes'], ['#', 'Groups'], ['@', 'Headings'], [':', 'Line'], ['>', 'Commands']
];
const icons = {note:FileText, group:Folder, command:Command, jump:Heading};
const rowKey = item => `${item.type}:${item.id}:${item.position ?? ''}`;

export function QuickOpen({state, initialQuery = '', commands, choose, close}) {
  const [query, setQuery] = useState(initialQuery);
  const [highlight, setHighlight] = useState(null);
  const prefix = useId();
  const input = useRef(null), list = useRef(null), previousFocus = useRef(null);
  const lookup = useMemo(() => quickLookup(state), [state]);
  const {items, empty} = useMemo(() => lookup.results(query, commands), [lookup, query, commands]);
  const mode = modes.find(([key]) => key === query.trimStart()[0])?.[0] ?? '';
  const index = Math.max(0, highlight ? items.findIndex(item => rowKey(item) === highlight) : 0);
  const active = items[index];
  const activeKey = active && rowKey(active);
  const preview = useMemo(() => quickPreview(state, active), [state, active]);
  const canSplit = active && quickChoice(active, lookup.focused, true).split;
  const summary = items.length ? `${items.length} ${items.length === 1 ? 'result' : 'results'}` : empty;
  const primary = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl';

  useLayoutEffect(() => {
    // On a keyed mode change the outgoing popup must restore its target
    // before the incoming popup remembers where to return.
    previousFocus.current = document.activeElement;
    input.current.focus();
    return () => {
      const target = previousFocus.current;
      if (target?.isConnected && !target.closest('.document-pane:not(.focused)')) {
        target.focus({preventScroll:true});
      }
    };
  }, []);
  useLayoutEffect(() => {
    if (activeKey) list.current?.scrollToIndex(index);
  }, [index, activeKey, query]);

  const change = value => {
    setQuery(value);
    setHighlight(null);
  };
  const switchMode = key => {
    const term = query.trimStart().slice(mode.length);
    if (mode !== key) change(key + (key === ':' && !/^\d+$/.test(term) ? '' : term));
    input.current.focus({preventScroll:true});
  };
  const accept = (item, split) => {
    if (!item) return;
    if (item.type !== 'command') previousFocus.current = null;
    choose(quickChoice(item, lookup.focused, split));
  };
  const keyDown = event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll('input, button:not([tabindex="-1"])');
      const first = controls[0], last = controls[controls.length - 1];
      if (event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    } else if (event.target === input.current) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) accept(active, event.ctrlKey || event.metaKey);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = index + (event.key === 'ArrowDown' ? 1 : -1);
        if (items.length) setHighlight(rowKey(items[(next + items.length) % items.length]));
      }
    }
  };
  return <div className="modal-backdrop quick-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) {
      event.preventDefault();
      close();
    }
  }}>
    <section className="quick-open" role="dialog" aria-modal="true" aria-label="Go to Anything" onKeyDown={keyDown}>
      <div className="quick-input">
        <Search size={19} aria-hidden="true"/>
        <input ref={input} role="combobox" aria-label="Go to Anything" aria-autocomplete="list" aria-expanded="true"
          aria-controls={`${prefix}-list`} aria-activedescendant={active ? `${prefix}-item-${index}` : undefined}
          aria-describedby={`${prefix}-modes ${prefix}-keys`} value={query} onChange={e => change(e.target.value)}
          placeholder="Find a note by title or path" autoComplete="off" spellCheck={false}/>
        <button className="icon-button" aria-label="Close Go to Anything" onClick={close}><X size={17}/></button>
      </div>
      <div className="quick-modes" id={`${prefix}-modes`}>
        {modes.map(([key, label]) => <button key={key} aria-label={label} aria-pressed={mode === key}
          onMouseDown={event => event.preventDefault()} onClick={() => switchMode(key)}>
          {key && <b>{key}</b>}{label}
        </button>)}
        <span role="status">{items.length ? summary : ''}</span>
      </div>
      <VirtualList ref={list} id={`${prefix}-list`} className="quick-list" role="listbox" aria-label="Results"
        items={items} itemKey={rowKey} rowHeight={40} renderItem={(item, i) => {
          const Icon = item.archived ? Archive : mode === ':' ? ListOrdered : icons[item.type];
          return <button key={rowKey(item)} role="option" aria-selected={i === index} tabIndex={-1}
            aria-posinset={i+1} aria-setsize={items.length} id={`${prefix}-item-${i}`} className="quick-option"
            onMouseDown={event => event.preventDefault()} onClick={event => accept(item, event.ctrlKey || event.metaKey)}>
            <Icon size={16} aria-hidden="true"/>
            <span>{item.label}</span>
            {item.detail && <small>{item.detail}</small>}
            {item.archived && <em>Archived</em>}
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </button>;
        }}/>
      {!active && <div className="quick-empty" role="status">{empty}</div>}
      {preview !== null && <div className="quick-preview" role="region" aria-label="Preview"><div>{preview}</div></div>}
      <footer className="quick-keys" id={`${prefix}-keys`}>
        <span><kbd>↑ ↓</kbd> Select</span>
        <span><kbd>Enter</kbd> {mode === '>' ? 'Run' : active?.type === 'jump' ? 'Go to' : 'Open'}</span>
        {canSplit && <span><kbd>{primary} Enter</kbd> Open beside</span>}
        <span><kbd>Esc</kbd> Close</span>
      </footer>
    </section>
  </div>;
}
