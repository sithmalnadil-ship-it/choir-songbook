import { Song } from '../types/song';
import { parseChordSheet } from './chordSheet';

export type ImportItem = { song: Song; notes: string[] };
export type ImportResult = { items: ImportItem[]; problems: string[] };

const FLAT_TO_SHARP: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' };
const META: Record<string, string> = { title: 'title', 'english title': 'titleEnglish', english: 'titleEnglish', number: 'number', no: 'number', category: 'category', key: 'originalKey', language: 'language', author: 'author', draft: 'draft' };

const hash = (text: string) => { let h = 5381; for (const ch of text) h = ((h << 5) + h + (ch.codePointAt(0) ?? 0)) | 0; return (h >>> 0).toString(36); };

/** "Bb", "f#m", "A minor" → the spelling the app uses (sharps only): "A#", "F#m", "Am" */
export function normalizeKey(raw: string): string | null {
  const m = raw.trim().match(/^([A-Ga-g])([#b♯♭]?)\s*(minor|min|m|major|maj)?$/);
  if (!m) return null;
  let note = m[1].toUpperCase() + (m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2]);
  if (note.endsWith('b')) note = FLAT_TO_SHARP[note] ?? note;
  return note + (m[3] === 'm' || m[3] === 'min' || m[3] === 'minor' ? 'm' : '');
}

function detectLanguage(text: string): Song['language'] {
  if (/[\u0D80-\u0DFF]/.test(text)) return 'Sinhala';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'Tamil';
  return 'English';
}
function parseLanguage(value: string, fallback: Song['language']): Song['language'] {
  const v = value.trim().toLowerCase();
  if (v.startsWith('sinh')) return 'Sinhala';
  if (v.startsWith('tam')) return 'Tamil';
  if (v.startsWith('lat')) return 'Latin';
  if (v.startsWith('eng')) return 'English';
  return fallback;
}
const truthy = (value: string) => /^(yes|y|true|1|draft)$/i.test(value.trim());

function numberAllocator(existing: Song[]) {
  const used = new Set(existing.map(s => s.number.toLowerCase()));
  let next = existing.length + 1;
  return () => { let n = ''; do { n = `U-${String(next++).padStart(3, '0')}`; } while (used.has(n.toLowerCase())); used.add(n.toLowerCase()); return n; };
}

/** Text format: songs separated by a line of ===, each starting with "Title:", "Key:" … lines, then the chords-above-lyrics text. */
export function parseSongText(raw: string, existing: Song[]): ImportResult {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
  const blocks = text.split(/^\s*={3,}\s*$/m).map(b => b.trim()).filter(Boolean);
  const items: ImportItem[] = [];
  const problems: string[] = [];
  const byNumber = new Map(existing.map(s => [s.number.toLowerCase(), s] as const));
  const allocate = numberAllocator(existing);
  const seen = new Set<string>();
  const now = new Date().toISOString();
  blocks.forEach((block, index) => {
    const lines = block.split('\n');
    const meta: Record<string, string> = {};
    let i = 0;
    for (; i < lines.length; i++) {
      const m = lines[i].match(/^\s*([A-Za-z ]{2,14}?)\s*:\s*(.*)$/);
      const key = m ? META[m[1].trim().toLowerCase()] : undefined;
      if (m && key) meta[key] = m[2].trim(); else break;
    }
    const label = `Song ${index + 1}${meta.title ? ` (“${meta.title}”)` : ''}`;
    if (!meta.title) { problems.push(`${label}: there is no “Title:” line, so it was skipped.`); return; }
    const sections = parseChordSheet(lines.slice(i).join('\n'));
    if (!sections.length) { problems.push(`${label}: no lyrics found under the details, so it was skipped.`); return; }
    const notes: string[] = [];
    let originalKey = 'C';
    if (meta.originalKey) {
      const key = normalizeKey(meta.originalKey);
      if (key) originalKey = key; else notes.push(`Key “${meta.originalKey}” was not understood, using C`);
    } else notes.push('No key given, using C');
    const match = meta.number ? byNumber.get(meta.number.toLowerCase()) : undefined;
    const number = meta.number || allocate();
    const slug = number.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = match?.id ?? (meta.number && slug ? `imp-${slug}` : `imp-${hash(meta.title.toLowerCase())}`);
    if (seen.has(id)) { problems.push(`${label}: same number or title as an earlier song in this file, so it was skipped.`); return; }
    seen.add(id);
    const previous = existing.find(s => s.id === id);
    items.push({
      notes,
      song: {
        id, number, title: meta.title, titleEnglish: meta.titleEnglish || undefined, author: meta.author || undefined,
        language: parseLanguage(meta.language ?? '', detectLanguage(meta.title + lines.join(''))),
        category: (meta.category || 'UNCATEGORIZED').toUpperCase(), originalKey, sections,
        isPublished: !(meta.draft && truthy(meta.draft)), isCustom: true, createdAt: previous?.createdAt ?? now, updatedAt: now,
      },
    });
  });
  if (!blocks.length) problems.push('The file is empty.');
  return { items, problems };
}

/** JSON format: the file made by “Export all songs” (a list of songs, or { songs: [...] }). */
export function parseSongJson(raw: string, existing: Song[]): ImportResult {
  let data: unknown;
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { return { items: [], problems: ['This file is not valid JSON, so nothing could be read.'] }; }
  const list = Array.isArray(data) ? data : Array.isArray((data as { songs?: unknown })?.songs) ? (data as { songs: unknown[] }).songs : null;
  if (!list) return { items: [], problems: ['No list of songs was found in this file.'] };
  const items: ImportItem[] = [];
  const problems: string[] = [];
  const allocate = numberAllocator(existing);
  const seen = new Set<string>();
  const now = new Date().toISOString();
  list.forEach((entry, index) => {
    const r = entry as Partial<Song> | null;
    const label = `Song ${index + 1}${r && typeof r.title === 'string' ? ` (“${r.title}”)` : ''}`;
    if (!r || typeof r.title !== 'string' || !r.title.trim()) { problems.push(`${label}: no title, so it was skipped.`); return; }
    if (!Array.isArray(r.sections) || !r.sections.length || !r.sections.every(s => s && Array.isArray(s.lines))) { problems.push(`${label}: no readable lyrics, so it was skipped.`); return; }
    const id = typeof r.id === 'string' && r.id ? r.id : `imp-${hash(r.title.toLowerCase())}`;
    if (seen.has(id)) { problems.push(`${label}: appears twice in this file, so the second one was skipped.`); return; }
    seen.add(id);
    const previous = existing.find(s => s.id === id);
    const key = typeof r.originalKey === 'string' ? normalizeKey(r.originalKey) : null;
    items.push({
      notes: key ? [] : ['No valid key, using C'],
      song: {
        ...r, id, title: r.title.trim(), number: typeof r.number === 'string' && r.number ? r.number : allocate(),
        language: r.language === 'Sinhala' || r.language === 'Tamil' || r.language === 'Latin' ? r.language : detectLanguage(r.title),
        category: (typeof r.category === 'string' && r.category ? r.category : 'UNCATEGORIZED').toUpperCase(), originalKey: key ?? 'C',
        sections: r.sections, isPublished: r.isPublished !== false, isCustom: true, isRemoved: undefined,
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : previous?.createdAt ?? now, updatedAt: now,
      } as Song,
    });
  });
  if (!list.length) problems.push('The file has no songs in it.');
  return { items, problems };
}

export function parseImportFile(name: string, text: string, existing: Song[]): ImportResult {
  const looksJson = /\.json$/i.test(name) || /^[\s\uFEFF]*[[{]/.test(text);
  return looksJson ? parseSongJson(text, existing) : parseSongText(text, existing);
}

export const EXAMPLE_FILE = `# Choir Songbook: example song file
# Lines starting with # are ignored. Put a line with === between songs.
# At the top of each song write the details (only Title is required), then a blank line, then the song.
# Put each chord line directly above the words it belongs to. Headings like VERSE 1 or CHORUS start a new part.

Title: Amazing Grace
Number: E-01
Category: HYMNS
Key: G
Language: English

VERSE 1
G          C        G
Amazing grace how sweet the sound
Em         D
That saved a wretch like me

CHORUS
C          G
I once was lost but now am found
D          G
Was blind but now I see

===

Title: Second Example Song
Number: E-02
Category: PRAISE
Key: Bb
Draft: yes

VERSE 1
Bb         F
Write your next song here
Gm         Eb
Just like the first one
`;
