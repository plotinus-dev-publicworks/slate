# Keyboard navigation and commands

## State and ownership

The open surface is transient. It is either the existing menu/dialog, the shared Go to Anything dialog (including command mode), or a held Ctrl+Tab gesture. One gesture freezes an ordered list of open note IDs and a candidate index. Its visibility is delayed to avoid drawing a switcher during a quick tap. Command names, keyboard hints, available actions, paths and previews are derived from the command list, current workspace and focused editor. Never persist previews or a second copy of the text. The library owns navigation, closed tabs, views and revisions. See [navigation](navigation-history.md), [selections](multiple-cursors.md) and [quick lookup](quick-open.md) for the models.

## Events, visibility and effects

- Ctrl+P opens Go to Anything. Ctrl+K starts in command mode. Only a picker can replace another picker. Dialog typing and composing text take precedence over workspace navigation. Changing a query, highlighting a row and cancelling are local. Cancellation restores focus and never issues a note open. Opening the same mode twice is harmless.
- Enter or click commits one result. A note opens in the focused pane. Ctrl+Enter can open a different note beside it. A heading or line targets the current note. Selecting a group reveals its sidebar list, including when the sidebar was hidden. A command uses the same action as its menu entry. Wait until the picker unmounts before sending actions such as Paste to the editor. Reject an invalid target instead of silently applying the action to another document.
- A Ctrl+Tab press starts or advances a cycle. Shift reverses it. Escape, window blur and unrelated interaction cancel. Releasing Ctrl commits just the final selection. A delayed switcher may show the candidate, but its timer must never change the selected note. With no alternative tab, leave the workspace unchanged.
- Alt+Left/Right and mouse back/forward navigate outside dialogs and form inputs. Ctrl+Shift+T restores a closed tab. Commands are ordered. A second press consumes a second entry only if one exists. All ordinary storage retries use the original command ID. History affects navigation only, independently of text undo/redo.
- The editor owns Ctrl+D, Alt+click, Ctrl+Shift+L and Escape. The selection count is visible while several ranges exist. Escape reduces the selection before any outer shortcut runs. Existing daily and preview shortcuts remain unchanged.

## Checks

Reusing the command list for both the menu and picker is equivalent when the command ID, target and eligibility agree. Hiding a transient switcher on a short tap is equivalent for document state. Focus timing and OS key delivery require desktop tests. In particular, paste from command mode must reach the intended editor, a cancelled preview must leave tab order and cursor untouched, and holding Ctrl while cycling three times must add only the final visit to history.
