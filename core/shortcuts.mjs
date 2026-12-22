// One command per chord. Electron intercepts before native menus/editor keymaps.
export function shortcutAction(key,shift=false){
  const k=key.toLowerCase();
  if(k==='z')return shift?'redo':'undo';if(k==='y')return 'redo';
  if(k==='n')return 'new';if(k==='w')return 'close';if(k==='o')return 'import';
  if(k==='f')return shift?'search':'find';if(k==='s')return shift?'export':'flush';
  if(shift&&(k==='\\'||k==='|'))return 'split';
  if(k===',')return 'settings';if(k==='\\')return 'sidebar';
  if(k==='p'&&shift)return 'preview';if(k==='enter'&&shift)return 'focus';
  if(k==='d'&&shift)return 'daily';if(k==='='||k==='+')return 'larger';if(k==='-')return 'smaller';
  return null;
}
