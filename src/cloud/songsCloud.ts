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

/**
 * Combine the built-in songs, this device's saved songs, and the shared library.
 * - a shared version of a song wins
 * - a "deleted" shared row means: go back to the built-in version (or hide the song)
 * - songs that exist only on this device are kept, never silently dropped
 */
export function mergeCloud(starter: Song[], local: Song[], rows: CloudRow[]): { songs: Song[]; cloudIds: Set<string> } {
  const live = new Map<string, Song>();
  const gone = new Set<string>();
  for (const row of rows) {
    if (row.deleted) { gone.add(row.id); live.delete(row.id); }
    else { live.set(row.id, { ...row.data, isCustom: true }); gone.delete(row.id); }
  }
  const starterIds = new Set(starter.map(song => song.id));
  const localManaged = new Map(local.filter(song => song.isCustom).map(song => [song.id, song] as const));
  const songs = starter.map(song => live.get(song.id) ?? (gone.has(song.id) ? song : localManaged.get(song.id) ?? song));
  const extras = new Map<string, Song>();
  for (const [id, song] of localManaged) if (!starterIds.has(id) && !gone.has(id)) extras.set(id, song);
  for (const [id, song] of live) if (!starterIds.has(id)) extras.set(id, song);
  songs.push(...[...extras.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  return { songs, cloudIds: new Set(live.keys()) };
}
