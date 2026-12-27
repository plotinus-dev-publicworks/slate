import React, {useEffect, useState} from 'react';
import {notePath, recentTabIds, title} from '../core/model.mjs';

// Keep this outside the editors. Switching a pane can unmount the original editor
// before keyup, and a quick tap shouldn't mount any intermediate documents.
export function NavigationKeys({state, active, live, actions, blocked}) {
  const [hint, setHint] = useState(null);
  useEffect(() => {
    if (blocked) return;
    let cycle, timer;
    function cancel() {
      if (!cycle) return;
      clearTimeout(timer);
      cycle = null;
      setHint(null);
    }
    function showCandidate() {
      const {ids, index} = cycle;
      setHint({id:ids[index], index, count:ids.length});
    }
    function keydown(event) {
      if (event.isComposing || event.defaultPrevented) return;
      const {key, ctrlKey, altKey, metaKey, shiftKey} = event;
      if (key === 'Tab' && ctrlKey && !altKey && !metaKey) {
        event.preventDefault();
        event.stopPropagation();
        const first = !cycle;
        if (first) {
          const ids = recentTabIds(live.current);
          if (ids.length < 2) return;
          cycle = {ids, index:0};
        }
        const size = cycle.ids.length;
        cycle.index = (cycle.index + (shiftKey ? -1 : 1) + size) % size;
        if (first) timer = setTimeout(showCandidate, 180);
        else {
          clearTimeout(timer);
          showCandidate();
        }
        return;
      }
      if (cycle && key !== 'Control' && key !== 'Shift') {
        cancel();
        if (key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
      if (altKey && !ctrlKey && !metaKey && !shiftKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        if (event.target.closest?.('input, textarea, select, [role="separator"]')) return;
        event.preventDefault();
        event.stopPropagation();
        actions.current(key === 'ArrowLeft' ? 'back' : 'forward');
      }
    }
    function keyup(event) {
      if (!cycle || event.key !== 'Control') return;
      const {index, ids} = cycle;
      cancel();
      if (index !== 0) actions.current('switchTab', ids[index]);
    }
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('keyup', keyup, true);
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('keyup', keyup, true);
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, [actions, live, blocked, active]);

  if (!hint || !state.notes[hint.id]) return null;
  return <div className="switch-hint" role="status">
    <span dir="auto">{notePath(state, hint.id).map(n => title(state, n.id)).join(' / ')}</span>
    <small>{hint.index + 1} / {hint.count}</small>
  </div>;
}
