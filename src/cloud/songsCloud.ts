import { Song } from '../types/song';
import { CLOUD_KEY, CLOUD_URL } from './config';

export type CloudRow = { id: string; data: Song; deleted: boolean; updated_at: string };
export class CloudError extends Error {
  constructor(message: string, readonly kind: 'passcode' | 'offline' | 'server') { super(message); this.name = 'CloudError'; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(`${CLOUD_URL.trim().replace(/\/+$/, '')}/rest/v1/${path}`, {
      ...init,
      signal: controller.signal,
      // Publishable keys must go in the apikey header only (not Authorization)
      headers: { apikey: CLOUD_KEY.trim(), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
  } catch {
    throw new CloudError(navigator.onLine ? 'Could not reach the shared library. Please try again.' : 'You are offline. Connect to the internet to change shared songs.', 'offline');
  } finally {
    window.clearTimeout(timer);
  }
  const text = await response.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { message: text }; }
  if (!response.ok) {
    const message = String((body as { message?: string } | null)?.message ?? response.statusText ?? '');
    if (/wrong passcode/i.test(message)) throw new CloudError('That passcode is not correct.', 'passcode');
    throw new CloudError('The shared library had a problem. Please try again in a moment.', 'server');
  }
  return body as T;
}

export const fetchCloudRows = () => request<CloudRow[]>('songs?select=id,data,deleted,updated_at&order=updated_at.asc&limit=1000');
export const checkPasscode = (passcode: string) => request<boolean>('rpc/check_passcode', { method: 'POST', body: JSON.stringify({ p_passcode: passcode }) });
export const saveCloudSong = (passcode: string, song: Song) => request<null>('rpc/save_song', { method: 'POST', body: JSON.stringify({ p_passcode: passcode, p_id: song.id, p_data: song }) });
export const deleteCloudSong = (passcode: string, id: string) => request<null>('rpc/delete_song', { method: 'POST', body: JSON.stringify({ p_passcode: passcode, p_id: id }) });

export const restoreCloudSong = (passcode: string, id: string) => request<null>('rpc/save_song', { method: 'POST', body: JSON.stringify({ p_passcode: passcode, p_id: id, p_data: { id, restoreOriginal: true } }) });

/**
 * Combine the built-in songs, this device's saved songs, and the shared library.
 * - a shared version of a song wins
 * - a shared "deleted" row removes the song for everybody
 * - a shared "restoreOriginal" row means: use the built-in wording again
 * - songs that exist only on this device are kept, never silently dropped
 * - a built-in song missing from this device's list was deleted here, so it stays deleted
 */
export function mergeCloud(starter: Song[], local: Song[], rows: CloudRow[]): { songs: Song[]; cloudIds: Set<string>; removedStarterIds: string[] } {
  const live = new Map<string, Song>();
  const gone = new Set<string>();
  const restored = new Set<string>();
  for (const row of rows) {
    live.delete(row.id); gone.delete(row.id); restored.delete(row.id);
    if (row.deleted) gone.add(row.id);
    else if ((row.data as { restoreOriginal?: boolean } | null)?.restoreOriginal) restored.add(row.id);
    else live.set(row.id, { ...row.data, isCustom: true });
  }
  const starterIds = new Set(starter.map(song => song.id));
  const localById = new Map(local.map(song => [song.id, song] as const));
  const songs: Song[] = [];
  for (const song of starter) {
    if (gone.has(song.id)) continue;
    const shared = live.get(song.id);
    if (shared) { songs.push(shared); continue; }
    if (restored.has(song.id)) { songs.push(song); continue; }
    const mine = localById.get(song.id);
    if (!mine) continue;
    songs.push(mine);
  }
  const extras = new Map<string, Song>();
  for (const [id, song] of localById) if (song.isCustom && !starterIds.has(id) && !gone.has(id)) extras.set(id, song);
  for (const [id, song] of live) if (!starterIds.has(id)) extras.set(id, song);
  songs.push(...[...extras.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  const present = new Set(songs.map(song => song.id));
  return { songs, cloudIds: new Set(live.keys()), removedStarterIds: starter.filter(song => !present.has(song.id)).map(song => song.id) };
}
