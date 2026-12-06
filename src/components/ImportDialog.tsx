import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { Song } from '../types/song';
import { EXAMPLE_FILE, ImportItem, parseImportFile } from '../music/songImport';

type Stage = 'pick' | 'review' | 'working' | 'done';
type Props = {
  existing: Song[];
  cloudEnabled: boolean;
  onImport: (songs: Song[], onProgress: (done: number) => void) => Promise<{ saved: number; failed: { title: string; message: string }[] }>;
  onClose: () => void;
};

export default function ImportDialog({ existing, cloudEnabled, onImport, onClose }: Props) {
  const [stage, setStage] = useState<Stage>('pick');
  const [fileName, setFileName] = useState('');
  const [items, setItems] = useState<ImportItem[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [asDraft, setAsDraft] = useState(false);
  const [progress, setProgress] = useState(0);
  const [outcome, setOutcome] = useState<{ saved: number; failed: { title: string; message: string }[] } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [readError, setReadError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const existingIds = useMemo(() => new Set(existing.map(song => song.id)), [existing]);
  const newCount = items.filter(item => !existingIds.has(item.song.id)).length;
  const updateCount = items.length - newCount;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setReadError('');
    try {
      const parsed = parseImportFile(file.name, await file.text(), existing);
      setItems(parsed.items); setProblems(parsed.problems); setFileName(file.name); setStage('review');
    } catch { setReadError('That file could not be opened. Please try another one.'); }
  };

  const downloadExample = () => {
    const url = URL.createObjectURL(new Blob([EXAMPLE_FILE], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'songs-example.txt'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const start = async () => {
    const songs = items.map(item => (asDraft ? { ...item.song, isPublished: false } : item.song));
    setProgress(0); setStage('working');
    const result = await onImport(songs, setProgress);
    setOutcome(result); setStage('done');
  };

  const busy = stage === 'working';
  return (
    <div className="modal-backdrop picker-backdrop editor-backdrop" role="presentation">
      <section className="song-editor import-dialog glass" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="ed-head">
          <span className="ed-badge"><Upload size={20} /></span>
          <div className="ed-titles">
            <p className="eyebrow">ADMIN TOOLS</p>
            <h2 id="import-title">Import songs</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" disabled={busy}><X size={18} /></button>
        </div>

        <div className="ed-body">
          {stage === 'pick' && (
            <>
              <p className="ed-tip">Load many songs at once from a <b>.txt</b> file you write (see the example), or a <b>.json</b> file made by “Export all songs”. Importing the same file again <b>updates</b> the songs instead of making copies.</p>
              <div
                className={`imp-drop${dragging ? ' over' : ''}`}
                onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={e => { e.preventDefault(); setDragging(false); void readFile(e.dataTransfer.files?.[0]); }}
              >
                <Upload size={26} />
                <b>Drop a file here</b>
                <span>or</span>
                <button type="button" className="primary-button" onClick={() => inputRef.current?.click()}>Choose a file</button>
                <input ref={inputRef} type="file" accept=".txt,.json,text/plain,application/json" hidden aria-label="Choose a songs file" onChange={e => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
              {readError && <p className="ed-error" role="alert">{readError}</p>}
              <button type="button" className="imp-example" onClick={downloadExample}><Download size={16} /> Download an example file to copy</button>
            </>
          )}

          {stage === 'review' && (
            <>
              <div className="imp-summary">
                <span><b>{items.length}</b> {items.length === 1 ? 'song' : 'songs'} found in <em>{fileName}</em></span>
                {items.length > 0 && <span className="imp-counts"><i className="new">{newCount} new</i><i className="upd">{updateCount} will be updated</i></span>}
              </div>
              {problems.length > 0 && (
                <div className="imp-problems" role="alert">
                  <b>{problems.length === 1 ? '1 problem' : `${problems.length} problems`}</b>
                  <ul>{problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
                </div>
              )}
              {items.length > 0 && (
                <ul className="imp-list" aria-label="Songs to import">
                  {items.map(item => (
                    <li key={item.song.id} className="imp-row">
                      <div>
                        <b lang={item.song.language === 'Sinhala' ? 'si' : undefined}>{item.song.title}</b>
                        <span>{item.song.number} · {item.song.category} · Key {item.song.originalKey} · {item.song.sections.length} {item.song.sections.length === 1 ? 'part' : 'parts'}{item.notes.length ? ` · ${item.notes.join(', ')}` : ''}</span>
                      </div>
                      <em className={existingIds.has(item.song.id) ? 'upd' : 'new'}>{existingIds.has(item.song.id) ? 'Update' : 'New'}</em>
                    </li>
                  ))}
                </ul>
              )}
              {items.length > 0 && (
                <label className="ed-switch">
                  <input type="checkbox" checked={asDraft} onChange={e => setAsDraft(e.target.checked)} />
                  <span className="ed-switch-track" aria-hidden="true"><i /></span>
                  <span className="ed-switch-copy"><b>Import as drafts</b><small>Drafts are hidden from choir members until you publish them. Good for checking first.</small></span>
                </label>
              )}
            </>
          )}

          {stage === 'working' && (
            <div className="imp-working" role="status">
              <b>Importing {progress} of {items.length}…</b>
              <div className="imp-bar"><i style={{ width: `${items.length ? (progress / items.length) * 100 : 0}%` }} /></div>
              <span>{cloudEnabled ? 'Saving to the shared library. Please keep this open.' : 'Saving to this device.'}</span>
            </div>
          )}

          {stage === 'done' && outcome && (
            <div className="imp-done" role="status">
              <b>{outcome.saved === 1 ? '1 song imported.' : `${outcome.saved} songs imported.`}</b>
              {outcome.failed.length === 0 ? <span>{cloudEnabled ? 'Everyone in your choir can see them now.' : 'They are saved on this device.'}</span> : (
                <div className="imp-problems" role="alert">
                  <b>{outcome.failed.length} could not be saved</b>
                  <ul>{outcome.failed.map((f, index) => <li key={index}>{f.title}: {f.message}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="ed-foot">
          {stage === 'review' ? <button className="modal-cancel" onClick={() => { setStage('pick'); setItems([]); setProblems([]); }}>Choose another file</button> : <span />}
          <div>
            {stage !== 'done' && <button className="modal-cancel" onClick={onClose} disabled={busy}>Cancel</button>}
            {stage === 'review' && <button className="primary-button" onClick={() => void start()} disabled={items.length === 0}>{items.length === 1 ? 'Import 1 song' : `Import ${items.length} songs`}</button>}
            {stage === 'done' && <button className="primary-button" onClick={onClose}>Done</button>}
          </div>
        </div>
      </section>
    </div>
  );
}
