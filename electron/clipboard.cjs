const {Menu} = require('electron');

function showClipboardMenu(window, context) {
  const {isEditable,selectionText,editFlags} = context;
  if (context.mediaType === 'image' && context.srcURL?.startsWith('blob:')) return;
  if (!isEditable && !selectionText) return;
  const items = [];
  if (isEditable) items.push({role:'cut', enabled:editFlags.canCut});
  items.push({role:'copy', enabled:editFlags.canCopy || Boolean(selectionText)});
  if (isEditable) {
    items.push({role:'paste', enabled:editFlags.canPaste}, {type:'separator'}, {role:'selectAll', enabled:editFlags.canSelectAll});
  }
  Menu.buildFromTemplate(items).popup({window, x:context.x, y:context.y});
}

module.exports = {showClipboardMenu};
