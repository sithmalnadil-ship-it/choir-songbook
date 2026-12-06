import { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, Lock, Music2, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import { Song } from '../types/song';
import { parseChordSheet, songToChordSheet } from '../music/chordSheet';

type Props = {
  song?: Song;
  keys: string[];
  categories: string[];
  existingCount: number;
  /** is the shared choir library switched on? */
  cloudEnabled: boolean;
  /** has the choir passcode already been entered on this device? */
  hasPasscode: boolean;
  /** is this one of the built-in songs? */
  isBundled: boolean;
  /** does the shared library already have this song? */
  sharedOnCloud: boolean;
  onSave: (song: Song, passcode?: string) => Promise<void>;
  onDelete: (id: string, passcode?: string) => Promise<void>;
  onRestore: (id: string, passcode?: string) => Promise<void>;
  onClose: () => void;
};

const newId = () => `custom-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
const HEADINGS = ['INTRO', 'VERSE', 'CHORUS', 'BRIDGE', 'OUTRO'];

export default function SongEditor({ song, keys, categories, existingCount, cloudEnabled, hasPasscode, isBundled, sharedOnCloud, onSave, onDelete, onRestore, onClose }: Props) {
  const [title, setTitle] = useState(song?.title ?? '');
  const [titleEnglish, setTitleEnglish] = useState(song?.titleEnglish ?? '');
  const [number, setNumber] = useState(song?.number ?? '');
  const [category, setCategory] = useState(song?.category ?? '');
  const [language, setLanguage] = useState<Song['language']>(song?.language ?? 'English');
  const [originalKey, setOriginalKey] = useState(song?.originalKey ?? 'C');
  const [sheet, setSheet] = useState(() => (song ? songToChordSheet(song) : ''));
  const [code, setCode] = useState('');
  const [published, setPublished] = useState(song?.isPublished !== false);
  const [confirm, setConfirm] = useState<'delete' | 'restore' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLTextAreaElement>(null);

  const needsCode = cloudEnabled && !hasPasscode;
  const canRestore = isBundled && Boolean(song?.isCustom);

  // Stop the page behind the window from scrolling while it is open
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  const sections = useMemo(() => parseChordSheet(sheet), [sheet]);
  const lineCount = sections.reduce((total, section) => total + section.lines.length, 0);
  const chordLines = sections.reduce((total, section) => total + section.lines.filter(line => !Array.isArray(line) && line.chords.trim()).length, 0);

  const addHeading = (kind: string) => {
    const count = sections.filter(section => String(section.label).startsWith(kind)).length;
    const label = kind === 'VERSE' ? `VERSE ${count + 1}` : kind;
    setSheet(current => `${current.trimEnd()}${current.trim() ? '\n\n' : ''}${label}\n`);
    requestAnimationFrame(() => {
      const box = sheetRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      box.scrollTop = box.scrollHeight;
    });
  };

  const submit = async () => {
    setError('');
    if (!title.trim()) { setError('Please enter the song title.'); return; }
    if (!sections.length) { setError('Please paste the lyrics (with chords above them if you have them).'); return; }
    if (needsCode && !code.trim()) { setError('Please enter the choir editor passcode.'); return; }
    const now = new Date().toISOString();
    setBusy(true);
    try {
      await onSave({
        ...song,
        id: song?.id ?? newId(),
        number: number.trim() || `U-${String(existingCount + 1).padStart(3, '0')}`,
        title: title.trim(),
        titleEnglish: titleEnglish.trim() || undefined,
        language,
        category: (category.trim() || 'UNCATEGORIZED').toUpperCase(),
        originalKey,
        sections,
        isPublished: published,
        isCustom: true,
        createdAt: song?.createdAt ?? now,
        updatedAt: now,
      }, needsCode ? code.trim() : undefined);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  const act = async (kind: 'delete' | 'restore') => {
    if (!song) return;
    if (confirm !== kind) { setConfirm(kind); return; }
    const needsServer = cloudEnabled && (kind === 'delete' ? isBundled || sharedOnCloud : sharedOnCloud);
    if (needsServer && needsCode && !code.trim()) { setError('Please enter the choir editor passcode first.'); setConfirm(null); return; }
    setError('');
    setBusy(true);
    const entered = needsCode && code.trim() ? code.trim() : undefined;
    try { if (kind === 'delete') await onDelete(song.id, entered); else await onRestore(song.id, entered); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Something went wrong. Please try again.'); setBusy(false); setConfirm(null); }
  };

  return (
    <div className="modal-backdrop picker-backdrop editor-backdrop" role="presentation">
      <section className="song-editor glass" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div className="ed-head">
          <span className="ed-badge">{song ? <Pencil size={20} /> : <Music2 size={20} />}</span>
          <div className="ed-titles">
            <p className="eyebrow">{song ? 'EDIT SONG' : 'NEW SONG'}</p>
            <h2 id="editor-title">{song ? 'Edit song' : 'Add a song'}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="ed-body">
          <p className={`ed-scope${cloudEnabled ? ' shared' : ''}`}>
            {cloudEnabled ? <><Cloud size={15} /> Saving shares this song with everyone in your choir.</> : <>Saved on this device only.</>}
          </p>

          {needsCode && (
            <div className="ed-lock">
              <span className="ed-lock-icon"><Lock size={18} /></span>
              <div>
                <label className="ed-field">Choir editor passcode
                  <input type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} placeholder="Ask your choir admin" />
                </label>
                <p className="ed-lock-hint">You only need to enter this once on each device.</p>
              </div>
            </div>
          )}

          <div className="ed-group">
            <h3 className="ed-group-title">Song details</h3>
            <div className="ed-grid">
              <label className="ed-field wide">Title
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Song title" />
              </label>
              <label className="ed-field wide">English title (optional)
                <input value={titleEnglish} onChange={e => setTitleEnglish(e.target.value)} placeholder="Shown under the title" />
              </label>
              <label className="ed-field">Song number (optional)
                <input value={number} onChange={e => setNumber(e.target.value)} placeholder="e.g. H-05" />
              </label>
              <label className="ed-field">Category
                <input list="song-categories" value={category} onChange={e => setCategory(e.target.value)} placeholder="e.g. HYMNS" />
                <datalist id="song-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
              </label>
              <label className="ed-field">Language
                <select value={language} onChange={e => setLanguage(e.target.value as Song['language'])}>
                  {(['English', 'Sinhala', 'Tamil', 'Latin'] as const).map(l => <option key={l}>{l}</option>)}
                </select>
              </label>
              <label className="ed-field">Original key
                <select value={originalKey} onChange={e => setOriginalKey(e.target.value)}>
                  {keys.map(k => <option key={k}>{k}</option>)}
                </select>
              </label>
            </div>
            <label className="ed-switch">
              <input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} />
              <span className="ed-switch-track" aria-hidden="true"><i /></span>
              <span className="ed-switch-copy"><b>{published ? 'Visible to everyone' : 'Draft: only editors can see it'}</b><small>{published ? 'Choir members can find and read this song.' : 'Hidden from choir members until you turn this back on.'}</small></span>
            </label>
          </div>

          <div className="ed-group">
            <h3 className="ed-group-title">Lyrics &amp; chords</h3>
            <div className="ed-chips">
              <span>Add a heading:</span>
              {HEADINGS.map(kind => <button type="button" key={kind} className="ed-chip" onClick={() => addHeading(kind)}>{kind}</button>)}
            </div>
            <p className="ed-tip"><b>Tip:</b> put each chord line directly above its lyric line. A heading on its own line, or a blank line, starts a new part.</p>
            <div className="ed-sheet">
              <textarea ref={sheetRef} value={sheet} onChange={e => setSheet(e.target.value)} spellCheck={false} wrap="off" aria-label="Lyrics and chords" placeholder={'VERSE 1\nC          G\nAmazing grace how sweet the sound\nAm         F\nThat saved a wretch like me'} />
            </div>
            <div className="ed-stats">
              <span><b>{sections.length}</b> parts</span>
              <span><b>{lineCount}</b> lines</span>
              <span>chords on <b>{chordLines}</b> lines</span>
            </div>
          </div>

        </div>

        {error && <div className="ed-error-bar"><p className="ed-error" role="alert">{error}</p></div>}

        <div className="ed-foot">
          {song ? (
            <div className="ed-foot-left">
              {canRestore && (
                <button className="modal-cancel" onClick={() => void act('restore')} disabled={busy}>
                  <RotateCcw size={16} /> {confirm === 'restore' ? 'Tap again to restore' : 'Restore original'}
                </button>
              )}
              <button className="destructive-button" onClick={() => void act('delete')} disabled={busy}>
                <Trash2 size={16} /> {confirm === 'delete' ? 'Tap again to delete' : 'Delete song'}
              </button>
            </div>
          ) : <span />}
          <div>
            <button className="modal-cancel" onClick={onClose}>Cancel</button>
            <button className="primary-button" onClick={() => void submit()} disabled={busy}>{busy ? 'Saving…' : song ? 'Save changes' : 'Add song'}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
