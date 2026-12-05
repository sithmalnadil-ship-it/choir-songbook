import { Preferences, Setlist, Song } from '../types/song';
import { starterSongs } from '../data/songs';
const DB_NAME = 'choir-songbook', DB_VERSION = 1;
const defaults: Preferences = {
  favorites: ['H-01'], readerFontSize: 20, useFlats: false, theme: 'pitch-black', showChords: true, autoScroll: false, autoScrollSpeed: 2,
  chordNotation: 'letters', colorChords: true, showSectionLabels: false, lineSpacing: 'normal', sortOrder: 'number',
};
function openDb(): Promise<IDBDatabase> { return new Promise((resolve, reject) => { const r = indexedDB.open(DB_NAME, DB_VERSION); r.onerror = () => reject(r.error); r.onupgradeneeded = () => { const db = r.result; ['songs', 'setlists'].forEach(n => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id' }); }); if (!db.objectStoreNames.contains('preferences')) db.createObjectStore('preferences'); }; r.onsuccess = () => resolve(r.result); }); }
async function all<T>(store: string): Promise<T[]> { const db = await openDb(); return new Promise((resolve, reject) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => resolve(r.result as T[]); r.onerror = () => reject(r.error); }); }
async function put<T>(store: string, value: T, key?: IDBValidKey): Promise<void> { const db = await openDb(); return new Promise((resolve, reject) => { const r = key === undefined ? db.transaction(store, 'readwrite').objectStore(store).put(value) : db.transaction(store, 'readwrite').objectStore(store).put(value, key); r.onsuccess = () => resolve(); r.onerror = () => reject(r.error); }); }
async function remove(store: string, key: string): Promise<void> { const db = await openDb(); return new Promise((resolve, reject) => { const r = db.transaction(store, 'readwrite').objectStore(store).delete(key); r.onsuccess = () => resolve(); r.onerror = () => reject(r.error); }); }

export const songbookDb = {
  async hydrate() {
    const cached = await all<Song>('songs');
    const starterIds = new Set(starterSongs.map(song => song.id));
    // Songs the choir added, plus built-in songs that were edited (they carry isCustom)
    const managed = new Map(cached.filter(song => song.isCustom).map(song => [song.id, song] as const));
    const stale = cached.filter(song => !starterIds.has(song.id) && !song.isCustom);
    await Promise.all([
      ...starterSongs.filter(song => !managed.has(song.id)).map(song => put('songs', song)),
      ...stale.map(song => remove('songs', song.id)),
    ]);
    const added = [...managed.values()].filter(song => !starterIds.has(song.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const songs = [...starterSongs.filter(song => !managed.get(song.id)?.isRemoved).map(song => managed.get(song.id) ?? song), ...added];
    const validIds = new Set(songs.map(song => song.id));
    const stored = await this.getPreferences();
    const storedTheme = (stored as Partial<Preferences>).theme;
    const savedFavorites = Array.isArray(stored.favorites) ? stored.favorites : defaults.favorites;
    const favorites = [...new Set(savedFavorites.map(id => id === 'amazing-grace' ? 'H-01' : id).filter(id => validIds.has(id)))];
    return { songs, setlists: await all<Setlist>('setlists'), preferences: { ...defaults, ...stored, favorites, theme: storedTheme === 'light' ? 'light' as const : 'pitch-black' as const } };
  },
  async getPreferences(): Promise<Preferences> { const db = await openDb(); return new Promise((resolve, reject) => { const r = db.transaction('preferences').objectStore('preferences').get('current'); r.onsuccess = () => resolve((r.result as Preferences | undefined) ?? defaults); r.onerror = () => reject(r.error); }); },
  savePreferences: (value: Preferences) => put('preferences', value, 'current'),
  saveSong: (value: Song) => put('songs', value),
  deleteSong: (id: string) => remove('songs', id),
  /** Make the saved copy match the given list exactly (used after syncing with the shared library). */
  async syncSongs(songs: Song[], removedBuiltIns: Song[] = []) {
    const cached = await all<Song>('songs');
    const keep = new Set([...songs, ...removedBuiltIns].map(song => song.id));
    await Promise.all([...songs.map(song => put('songs', song)), ...removedBuiltIns.map(song => put('songs', song)), ...cached.filter(song => !keep.has(song.id)).map(song => remove('songs', song.id))]);
  },
  saveSetlist: (value: Setlist) => put('setlists', value),
  deleteSetlist: (id: string) => remove('setlists', id),
  async reset() { const db = await openDb(); await new Promise<void>((resolve, reject) => { const tx = db.transaction(['songs', 'setlists', 'preferences'], 'readwrite'); ['songs', 'setlists', 'preferences'].forEach(store => tx.objectStore(store).clear()); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close(); },
};
