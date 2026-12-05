import { Song, SongLine, SongSection } from '../types/song';

// A chord such as C, F#m, Bb, Am7, Cmaj7, Dsus4, G/B, F#m7b5
const CHORD = /^[A-G][#b]?(?:maj|min|dim|aug|m|M)?\d{0,2}(?:sus\d?|add\d{1,2}|maj\d{1,2}|dim|aug|[b#]\d{1,2})*(?:\/[A-G][#b]?)?$/;
// Section titles such as VERSE 1, Chorus, [Bridge], Pre-Chorus:
const HEADER = /^[[(]?\s*(intro|verse|chorus|pre-?chorus|bridge|interlude|instrumental|outro|ending|tag|refrain|coda|part)\s*(\d+)?\s*[\])]?\s*:?$/i;

type Row = { kind: 'blank' | 'header' | 'chords' | 'lyric'; value: string };

function classify(line: string): Row {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'blank', value: '' };
  const header = trimmed.match(HEADER);
  if (header) {
    const name = header[1].toUpperCase().replace('PRECHORUS', 'PRE-CHORUS');
    return { kind: 'header', value: header[2] ? `${name} ${header[2]}` : name };
  }
  const tokens = trimmed.replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length && tokens.every(token => CHORD.test(token))) return { kind: 'chords', value: line.trimEnd() };
  return { kind: 'lyric', value: line.trimEnd() };
}

function newSection(sections: SongSection[], label: string): SongSection {
  const section: SongSection = { id: `s${sections.length + 1}`, type: label, label, lines: [] };
  sections.push(section);
  return section;
}

/** Turns pasted text (chords written above lyrics) into song sections. */
export function parseChordSheet(raw: string): SongSection[] {
  const rows = raw.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n').map(classify);
  const sections: SongSection[] = [];
  let current: SongSection | null = null;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const next = rows[i + 1];
    if (row.kind === 'blank') { current = null; continue; }
    if (row.kind === 'header') { current = newSection(sections, row.value); continue; }
    if (!current) current = newSection(sections, `PART ${sections.length + 1}`);
    if (row.kind === 'chords') {
      if (next && next.kind === 'lyric') { current.lines.push({ chords: row.value, text: next.value }); i++; }
      else current.lines.push({ chords: row.value, text: '' });
    } else {
      current.lines.push({ chords: '', text: row.value });
    }
  }
  return sections.filter(section => section.lines.length > 0);
}

function flatten(line: SongLine): { chords: string; text: string } {
  if (!Array.isArray(line)) return line;
  let chords = '';
  let text = '';
  for (const part of line) {
    if (part.chord) chords = chords.padEnd(text.length, ' ') + part.chord + ' ';
    text += part.text;
  }
  return { chords: chords.trimEnd(), text };
}

/** Turns a saved song back into editable text. */
export function songToChordSheet(song: Song): string {
  return song.sections.map(section => {
    const header = section.label || String(section.type);
    const body = section.lines.map(line => {
      const { chords, text } = flatten(line);
      if (chords.trim() && !text.trim()) return chords;
      return chords.trim() ? `${chords}\n${text}` : text;
    }).join('\n');
    return `${header}\n${body}`;
  }).join('\n\n');
}
