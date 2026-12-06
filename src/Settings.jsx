import React, {useEffect, useId, useState} from 'react';
import {ArrowUpRight, Check, Folder, FolderPlus, Leaf, Minus, Monitor, Moon, Plus, RotateCcw, ShieldCheck, Sun} from 'lucide-react';

const themes = [['dark', 'Midnight', Moon], ['paper', 'Paper', Sun], ['forest', 'Forest', Leaf], ['system', 'System', Monitor]];

export function SettingsPanel({prefs, dataPath, recovery, command, action}) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const preference = change => command('PREF', change);
  const tabs = [
    ['General', <GeneralSettings prefs={prefs} preference={preference}/>],
    ['Editor', <EditorSettings prefs={prefs} preference={preference}/>],
    ['Library', <LibrarySettings dataPath={dataPath} recovery={recovery} action={action}/>]
  ];

  function navigate(event) {
    const next = {
      ArrowLeft: (selected + tabs.length - 1) % tabs.length,
      ArrowRight: (selected + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }

  return <>
    <div className="settings-tabs" role="tablist" aria-label="Settings sections" onKeyDown={navigate}>
      {tabs.map(([label], index) => <button key={label} type="button" role="tab" id={`${id}-tab-${index}`}
        aria-selected={selected === index} aria-controls={`${id}-panel-${index}`} tabIndex={selected === index ? 0 : -1}
        onClick={() => setSelected(index)}>{label}</button>)}
    </div>
    {tabs.map(([label, content], index) => <div key={label} className="settings-pane" role="tabpanel" id={`${id}-panel-${index}`}
      aria-labelledby={`${id}-tab-${index}`} hidden={index !== selected}>
      {index === selected && content}
    </div>)}
  </>;
}

function GeneralSettings({prefs, preference}) {
  return <>
    <h3 className="settings-section-title">Color theme</h3>
    <div className="theme-options">
      {themes.map(([theme, label, Icon]) => <button key={theme} type="button" aria-pressed={prefs.theme === theme}
        className={`theme-option ${prefs.theme === theme ? 'selected' : ''}`} onClick={() => preference({theme})}>
        <div className={`theme-swatch swatch-${theme}`}><div/><span/><span/></div>
        <span><Icon size={13}/>{label}{prefs.theme === theme && <Check size={13}/>}</span>
      </button>)}
    </div>
  </>;
}

function EditorSettings({prefs, preference}) {
  return <>
    <div className="settings-row">
      <label htmlFor="writing-font">Writing font</label>
      <select id="writing-font" value={prefs.font} onChange={event => preference({font: event.target.value})}>
        <option value="sans">Modern sans</option><option value="mono">Monospace</option><option value="serif">Classic serif</option>
      </select>
    </div>
    <div className="settings-row">
      <span id="writing-size">Text size</span>
      <div className="size-input" role="group" aria-labelledby="writing-size">
        <button type="button" aria-label="Decrease font size" onClick={() => preference({fontSize: prefs.fontSize - 1})}><Minus size={13}/></button>
        <span>{prefs.fontSize} px</span>
        <button type="button" aria-label="Increase font size" onClick={() => preference({fontSize: prefs.fontSize + 1})}><Plus size={13}/></button>
      </div>
    </div>
    {[['wrap', 'Wrap long lines'], ['lineNumbers', 'Show line numbers']].map(([key, label]) => <div className="settings-row" key={key}>
      <span>{label}</span><button type="button" role="switch" aria-checked={prefs[key]} aria-label={label}
        className={`toggle ${prefs[key] ? 'on' : ''}`} onClick={() => preference({[key]: !prefs[key]})}><span/></button>
    </div>)}
  </>;
}

function LibrarySettings({dataPath, recovery, action}) {
  const [backups, setBackups] = useState([]);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const refreshBackups = () => window.margin.backups().then(setBackups).catch(error => setError(error.message));
  useEffect(() => { refreshBackups(); }, []);

  async function choose(mode) {
    setChoosing(true);
    setError('');
    try { await window.margin.changeLibrary(mode); }
    catch (error) { setError(error.message); }
    finally { setChoosing(false); }
  }

  return <section className="library-settings" aria-label="Library storage">
    <h3 className="settings-section-title">Storage folder</h3>
    <code data-testid="current-library-folder">{dataPath}</code>
    <div className="settings-buttons library-folder-actions">
      <button type="button" className="secondary-button" disabled={choosing} onClick={() => choose('choose')}><Folder size={14}/>Choose folder…</button>
      <button type="button" className="secondary-button" disabled={choosing} onClick={() => choose('migrate')}><FolderPlus size={14}/>Migrate existing notes…</button>
    </div>
    <p className="fine-print">When you choose a new folder, Slate asks whether to migrate your library or start empty. Use Migrate existing notes to reuse a folder with a blank Slate library.</p>
    {recovery && <div className="library-recovery">
      <button type="button" className="text-button" disabled={choosing} onClick={() => choose('recover')}><RotateCcw size={14}/>{recovery.kind === 'default' ? 'Open default library' : 'Open previous library'}</button>
      <span title={recovery.directory}>{recovery.directory}</span>
    </div>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <div className="backup-info">{backups.length ? `Latest backup ${backups[0].name.replace(/^margin-/, '').slice(0, 16).replace('T', ' ')}` : 'Your first backup will appear here.'}</div>
    <div className="settings-buttons">
      <button type="button" className="secondary-button" onClick={async () => { await action('backup'); await refreshBackups(); }}><ShieldCheck size={14}/>Back up now</button>
      <button type="button" className="secondary-button" disabled={choosing} onClick={() => choose('restore')}><RotateCcw size={14}/>Restore from backup…</button>
      <button type="button" className="text-button" onClick={() => action('showData')}>Open library folder<ArrowUpRight size={13}/></button>
    </div>
  </section>;
}
