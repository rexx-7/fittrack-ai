import { normalizeHistory, personalRecords } from './fitness';
import { DEFAULT_PLAN } from './data';
import { KEYS } from './keys';
import { ANON, URL_BASE } from './online';
import { readJSON, writeJSON } from './storage';

// Deliberately outside the app key prefix, so login tokens never go into backups.
const SESSION = '@social_session';

export type Session = { access_token: string; refresh_token: string; expires_at: number; user: { id: string } };
export type Profile = { id: string; username: string; avatar_url: string | null };
export type Stats = { id: string; split: Record<string, string[]>; prs: { key: string; exercise: string; best1RM: number }[] };
export type Friendship = { from_id: string; to_id: string; status: 'pending' | 'accepted' };

async function call<T>(path: string, init: RequestInit = {}, token = ANON): Promise<T> {
  const res = await fetch(URL_BASE + path, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers as object) },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(body?.msg || body?.message || body?.error_description || `Request failed (${res.status})`);
  return body as T;
}

export async function getSession(): Promise<Session | null> {
  const s = await readJSON<Session | null>(SESSION, null);
  if (!s || s.expires_at * 1000 > Date.now() + 60000) return s;
  const next = await call<Session>('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: JSON.stringify({ refresh_token: s.refresh_token }),
  });
  await writeJSON(SESSION, next);
  return next;
}

export async function signIn(email: string, password: string, create: boolean) {
  const s = await call<Session>(create ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', {
    method: 'POST', body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!s.access_token) throw new Error('Check your email to confirm, then sign in.');
  await writeJSON(SESSION, s);
}

export const signOut = () => writeJSON(SESSION, null);

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const s = await getSession();
  if (!s) throw new Error('Please sign in.');
  return call<T>(path, init, s.access_token);
}

const upsert = { Prefer: 'resolution=merge-duplicates' };

export async function loadSocial(me: string) {
  const [profiles, links] = await Promise.all([
    api<Profile[]>('/rest/v1/profiles?select=*&limit=1000'),
    api<Friendship[]>('/rest/v1/friendships?select=*'),
  ]);
  if (profiles.some((p) => p.id === me)) {
    const plan = await readJSON(KEYS.plan, DEFAULT_PLAN);
    const history = normalizeHistory(await readJSON(KEYS.history, []));
    const prs = personalRecords(history).map((r) => ({ key: r.key, exercise: r.exercise, best1RM: Math.round(r.best1RM * 10) / 10 }));
    await api('/rest/v1/stats', { method: 'POST', headers: upsert, body: JSON.stringify({ id: me, split: plan, prs }) });
  }
  const stats = await api<Stats[]>('/rest/v1/stats?select=*');
  return { profiles, links, stats };
}

export const saveProfile = (id: string, fields: Partial<Profile>, isNew: boolean) =>
  api(isNew ? '/rest/v1/profiles' : `/rest/v1/profiles?id=eq.${id}`, {
    method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(isNew ? { id, ...fields } : fields),
  });

export async function uploadAvatar(id: string, uri: string) {
  const s = await getSession();
  const data = await (await fetch(uri)).arrayBuffer();
  const path = `${id}/avatar.jpg`;
  await call(`/storage/v1/object/avatars/${path}`, {
    method: 'POST', body: data, headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
  }, s?.access_token);
  await saveProfile(id, { avatar_url: `${URL_BASE}/storage/v1/object/public/avatars/${path}?v=${Date.now()}` }, false);
}

export const sendRequest = (from_id: string, to_id: string) =>
  api('/rest/v1/friendships', { method: 'POST', body: JSON.stringify({ from_id, to_id }) });
export const acceptRequest = (f: Friendship) =>
  api(`/rest/v1/friendships?from_id=eq.${f.from_id}&to_id=eq.${f.to_id}`, { method: 'PATCH', body: JSON.stringify({ status: 'accepted' }) });
export const removeFriend = (f: Friendship) =>
  api(`/rest/v1/friendships?from_id=eq.${f.from_id}&to_id=eq.${f.to_id}`, { method: 'DELETE' });

export type Post = { id: number; user_id: string; image_url: string; caption: string };
export type Like = { post_id: number; user_id: string };
export type Comment = { id: number; post_id: number; user_id: string; body: string };
export type Message = { id: number; from_id: string; to_id: string; body: string };

export async function loadFeed() {
  const [posts, likes, comments, messages] = await Promise.all([
    api<Post[]>('/rest/v1/posts?select=*&order=id.desc&limit=60'),
    api<Like[]>('/rest/v1/likes?select=*&order=post_id.desc&limit=1000'),
    api<Comment[]>('/rest/v1/comments?select=*&order=id.desc&limit=1000'),
    api<Message[]>('/rest/v1/messages?select=*&order=id.desc&limit=500'),
  ]);
  return { posts, likes, comments: comments.reverse(), messages: messages.reverse() };
}

const add = (table: string, row: object) => api(`/rest/v1/${table}`, { method: 'POST', body: JSON.stringify(row) });

export async function createPost(user_id: string, uri: string, caption: string) {
  const s = await getSession();
  const path = `${user_id}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const data = await (await fetch(uri)).arrayBuffer();
  await call(`/storage/v1/object/posts/${path}`, { method: 'POST', body: data, headers: { 'Content-Type': 'image/jpeg' } }, s?.access_token);
  await add('posts', { user_id, caption, image_url: `${URL_BASE}/storage/v1/object/public/posts/${path}` });
}
export const deletePost = (id: number) => api(`/rest/v1/posts?id=eq.${id}`, { method: 'DELETE' });
export const toggleLike = (post_id: number, user_id: string, liked: boolean) =>
  liked ? api(`/rest/v1/likes?post_id=eq.${post_id}&user_id=eq.${user_id}`, { method: 'DELETE' }) : add('likes', { post_id, user_id });
export const addComment = (post_id: number, user_id: string, body: string) => add('comments', { post_id, user_id, body });
export const sendMessage = (from_id: string, to_id: string, body: string) => add('messages', { from_id, to_id, body });
