import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, Text, TextInput, View } from 'react-native';
import { FocusGate } from '../components/ui/FocusGate';
import { Pressable } from '../components/ui/Haptic';
import { palette } from '../constants/themes';
import { GlassTabBar } from '../components/ui/GlassTabBar';
import * as social from '../lib/social';
import { writeJSON } from '../lib/storage';

// The same capsule as FitTrack's tab bar: draggable lens, swell and haptics.
const SOCIAL_TABS = [
  { name: 'Home', icon: 'home', fallback: 'Home' },
  { name: 'Search', icon: 'search', fallback: 'Search' },
  { name: 'Post', icon: 'post', fallback: 'Post' },
  { name: 'Ranking', icon: 'ranking', fallback: 'Ranking' },
  { name: 'Messages', icon: 'messages', fallback: 'Messages' },
];
// Profile is opened from the top-right button, so the lens hides there.
const SOCIAL_ROUTES = [...SOCIAL_TABS.map((t) => t.name), 'profile'].map((name) => ({ name, key: name }));

type Data = Awaited<ReturnType<typeof social.loadSocial>> & Awaited<ReturnType<typeof social.loadFeed>>;

// Stands in until the first load finishes, so nothing ever reads from null.
const EMPTY: Data = { profiles: [], links: [], stats: [], posts: [], likes: [], comments: [], messages: [] };

function SocialScreen() {
  'use no memo';
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<'Home' | 'Search' | 'Post' | 'Ranking' | 'Profile' | 'Messages'>('Home');
  const [open, setOpen] = useState('');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [c, setC] = useState('');
  const [signup, setSignup] = useState(false);
  const [chat, setChat] = useState('');
  const [draft, setDraft] = useState('');
  const [picked, setPicked] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const s = await social.getSession();
    setMe(s?.user.id ?? null);
    setData(s ? { ...(await social.loadSocial(s.user.id)), ...(await social.loadFeed()) } : null);
  }, []);
  const run = async (job: () => Promise<unknown>) => {
    setError('');
    try { await job(); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
  };
  // Reload on each visit, and stop chat polling when leaving.
  useFocusEffect(useCallback(() => { run(async () => {}); return () => setChat(''); }, []));
  useEffect(() => {
    if (!chat) return;
    const t = setInterval(() => refresh().catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [chat, refresh]);

  const text = { color: '#F5F5F7' };
  const input = { ...text, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: 'rgba(22,25,36,0.62)', borderRadius: 14, padding: 14 };
  const round = { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center' as const, justifyContent: 'center' as const, overflow: 'hidden' as const };
  const button = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ backgroundColor: palette.accent, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center' }}>
      <Text style={{ color: '#000', fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  const field = (value: string, set: (v: string) => void, placeholder: string, secure = false) => (
    <TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor="#888"
      secureTextEntry={secure} autoCapitalize="none" style={input} />
  );

  const d = data ?? EMPTY;
  const mine = d.profiles.find((p) => p.id === me);
  const linkWith = (id: string) => d.links.find((f) => f.from_id === id || f.to_id === id);
  const circle = d.profiles.filter((p) => p.id === me || linkWith(p.id)?.status === 'accepted');

  useEffect(() => {
    if (data) writeJSON('@social_photo', mine?.avatar_url ?? null);
  }, [data, mine?.avatar_url]);

  const changePhoto = () => run(async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
    if (r.canceled) return;
    const small = await ImageManipulator.manipulateAsync(r.assets[0].uri, [{ resize: { width: 400 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
    await social.uploadAvatar(me!, small.uri);
  });

  const avatar = (p: social.Profile, size = 44) => p.avatar_url
    ? <Image source={{ uri: p.avatar_url }} style={{ width: size, height: size, borderRadius: size / 2 }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#8884', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={text}>{p.username[0].toUpperCase()}</Text>
      </View>;

  // Rank by estimated one-rep max, for each exercise.
  const boards = new Map<string, { name: string; rows: { user: string; value: number }[] }>();
  circle.forEach((p) => d.stats.find((s) => s.id === p.id)?.prs.forEach((r) => {
    if (!r.best1RM) return;
    const board = boards.get(r.key) ?? { name: r.exercise, rows: [] };
    board.rows.push({ user: p.username, value: r.best1RM });
    boards.set(r.key, board);
  }));

  const who = (id: string) => d.profiles.find((p) => p.id === id);
  const friends = circle.filter((p) => p.id !== me);
  const go = (next: typeof tab) => { setTab(next); setDraft(''); setChat(''); setOpen(''); setA(''); };

  const pickPost = () => run(async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
    if (r.canceled) return;
    const img = await ImageManipulator.manipulateAsync(r.assets[0].uri, [{ resize: { width: 1080 } }], { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG });
    setPicked(img.uri);
  });

  const card = (post: social.Post) => {
    const author = who(post.user_id);
    const likes = d.likes.filter((l) => l.post_id === post.id);
    const liked = likes.some((l) => l.user_id === me);
    return (
      <View key={post.id} style={{ gap: 8, marginBottom: 12 }}>
        {author ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{avatar(author, 34)}<Text style={[text, { fontWeight: '700' }]}>{author.username}</Text></View> : null}
        <Image source={{ uri: post.image_url }} style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }} />
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text style={[text, { fontSize: 18 }]} onPress={() => run(() => social.toggleLike(post.id, me!, liked))}>{liked ? '❤️' : '🤍'} {likes.length}</Text>
          {post.user_id === me ? <Text style={{ color: '#F87171' }} onPress={() => run(async () => { await social.deletePost(post.id); setOpen(''); })}>Delete</Text> : null}
        </View>
        {post.caption ? <Text style={text}><Text style={{ fontWeight: '700' }}>{author?.username} </Text>{post.caption}</Text> : null}
        {d.comments.filter((m) => m.post_id === post.id).map((m) => <Text key={m.id} style={text}><Text style={{ fontWeight: '700' }}>{who(m.user_id)?.username} </Text>{m.body}</Text>)}
        <TextInput key={d.comments.filter((m) => m.post_id === post.id).length} placeholder="Add a comment…" placeholderTextColor="#888" style={input} returnKeyType="send"
          onSubmitEditing={(e) => { const body = e.nativeEvent.text.trim(); if (body) run(() => social.addComment(post.id, me!, body)); }} />
      </View>
    );
  };

  const grid = (user: string) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {d.posts.filter((p) => p.user_id === user).map((p) => (
        <Pressable key={p.id} onPress={() => setOpen(`post${p.id}`)} style={{ width: '33.33%', padding: 1 }}>
          <Image source={{ uri: p.image_url }} style={{ width: '100%', aspectRatio: 1 }} />
        </Pressable>
      ))}
    </View>
  );
  const opened = d.posts.find((p) => open === `post${p.id}`);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 42, paddingBottom: 130, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Text style={[text, { fontSize: 28, fontWeight: '800', marginTop: 8 }]}>{tab === 'Home' ? 'Social' : tab}</Text>
        <View style={{ gap: 10 }}>
          {mine ? (
            <Pressable accessibilityLabel="My profile" onPress={() => go('Profile')} style={[round, { borderColor: palette.accent }]}>
              {avatar(mine, 44)}
            </Pressable>
          ) : null}
          <Pressable accessibilityLabel="Back to FitTrack" onPress={() => router.navigate('/')} style={[round, { borderColor: palette.accent }]}>
            <Text style={{ fontSize: 20 }}>💪</Text>
            <Text style={{ color: palette.accent, fontSize: 7, fontWeight: '800' }}>FitTrack</Text>
          </Pressable>
        </View>
      </View>
      {error ? <Text style={{ color: '#F87171' }}>{error}</Text> : null}
      {!me ? (
        <View style={{ gap: 12, paddingTop: 60 }}>
          <Text style={[text, { fontSize: 40, fontWeight: '800', fontStyle: 'italic', textAlign: 'center' }]}>FitTrack</Text>
          <Text style={{ color: '#999', textAlign: 'center', marginBottom: 12 }}>{signup ? 'Join your friends and share your lifts.' : 'Log in to see your friends.'}</Text>
          {signup ? field(c, setC, 'Username') : null}
          {field(a, setA, 'Email')}
          {field(b, setB, 'Password (6+ characters)', true)}
          {button(signup ? 'Sign up' : 'Log in', () => run(async () => {
            const username = c.trim().toLowerCase();
            if (signup && !/^[a-z0-9._]{3,20}$/.test(username)) throw new Error('Username: 3–20 letters, numbers, dots or underscores.');
            await social.signIn(a, b, signup);
            const s = await social.getSession();
            if (signup && s) await social.saveProfile(s.user.id, { username }, true);
            setA(''); setB('');
          }))}
          <Text style={{ color: palette.accent, textAlign: 'center' }} onPress={() => setSignup(!signup)}>
            {signup ? 'Have an account? Log in' : "Don't have an account? Sign up"}
          </Text>
        </View>
      ) : !data ? (
        <>
          <Text style={text}>{error ? 'Could not load.' : 'Loading…'}</Text>
          {button('Retry', () => run(async () => {}))}
          {button('Log out', () => run(social.signOut))}
        </>
      ) : !mine ? (
        <>
          {field(a, setA, 'Choose a username')}
          {button('Create profile', () => run(async () => { await social.saveProfile(me, { username: a.trim().toLowerCase() }, true); setA(''); }))}
        </>
      ) : (
        <>
          {opened ? <><Text style={{ color: palette.accent }} onPress={() => setOpen('')}>Close post</Text>{card(opened)}</> : null}
          {tab === 'Home' && !opened ? (d.posts.length ? d.posts.map(card) : <Text style={text}>No posts yet. Add friends or share your first one.</Text>) : null}
          {tab === 'Post' ? (
            <>
              {picked ? <Image source={{ uri: picked }} style={{ width: '100%', aspectRatio: 1 }} /> : null}
              {button(picked ? 'Choose another photo' : 'Choose a workout photo', pickPost)}
              {picked ? field(draft, setDraft, 'Write a caption…') : null}
              {picked ? button('Share', () => run(async () => { await social.createPost(me, picked, draft.trim()); setPicked(''); setDraft(''); go('Home'); })) : null}
            </>
          ) : null}
          {tab === 'Profile' ? (
            <>
              <Pressable onPress={changePhoto} style={{ alignItems: 'center', gap: 6 }}>
                {avatar(mine, 96)}
                <Text style={text}>@{mine.username} · change photo</Text>
              </Pressable>
              <Text style={[text, { textAlign: 'center' }]}>{d.posts.filter((p) => p.user_id === me).length} posts · {friends.length} friends</Text>
              {grid(me)}
              {button('Body details & settings', () => router.navigate('/profile'))}
              {button('Log out', () => run(async () => { await social.signOut(); await writeJSON('@social_photo', null); }))}
            </>
          ) : null}
          {tab === 'Messages' ? (chat ? (
            <>
              <Text style={[text, { fontWeight: '700' }]} onPress={() => setChat('')}>‹ {who(chat)?.username}</Text>
              {d.messages.filter((m) => m.from_id === chat || m.to_id === chat).map((m) => (
                <Text key={m.id} style={{ alignSelf: m.from_id === me ? 'flex-end' : 'flex-start', maxWidth: '80%', backgroundColor: m.from_id === me ? palette.accent : 'rgba(255,255,255,0.14)', color: m.from_id === me ? '#000' : '#FFF', padding: 10, borderRadius: 16, overflow: 'hidden' }}>{m.body}</Text>
              ))}
              {field(draft, setDraft, 'Message…')}
              {button('Send', () => { const body = draft.trim(); if (body) run(async () => { await social.sendMessage(me, chat, body); setDraft(''); }); })}
            </>
          ) : friends.length ? friends.map((p) => (
            <Pressable key={p.id} onPress={() => { setDraft(''); setChat(p.id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {avatar(p)}<Text style={text}>{p.username}</Text>
            </Pressable>
          )) : <Text style={text}>Add a friend to start chatting.</Text>) : null}
          {tab === 'Search' && !opened ? (
            <>
              {field(a, setA, 'Search usernames')}
              {d.profiles.filter((p) => p.id !== me && (a ? p.username.includes(a.toLowerCase()) : linkWith(p.id))).slice(0, 50).map((p) => {
                const f = linkWith(p.id);
                const stats = d.stats.find((s) => s.id === p.id);
                return (
                  <View key={p.id} style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {avatar(p)}
                      <Text style={[text, { flex: 1 }]} onPress={() => setOpen(open === p.id ? '' : p.id)}>@{p.username}</Text>
                      {!f ? button('Add', () => run(() => social.sendRequest(me, p.id)))
                        : f.status === 'pending' && f.to_id === me ? button('Accept', () => run(() => social.acceptRequest(f))) : null}
                      {f ? button(f.status === 'accepted' ? 'Remove' : f.to_id === me ? 'Decline' : 'Cancel', () => run(() => social.removeFriend(f))) : null}
                    </View>
                    {open === p.id && f?.status === 'accepted' && stats ? (
                      <View style={{ gap: 4 }}>
                        <Text style={[text, { fontWeight: '700' }]}>Split</Text>
                        {Object.entries(stats.split).map(([day, list]) => <Text key={day} style={text}>{day}: {list.join(', ') || 'Rest'}</Text>)}
                        <Text style={[text, { fontWeight: '700' }]}>PRs (estimated 1RM)</Text>
                        {stats.prs.filter((r) => r.best1RM).map((r) => <Text key={r.key} style={text}>{r.exercise}: {r.best1RM} kg</Text>)}
                        {grid(p.id)}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : tab === 'Ranking' ? (
            [...boards.entries()].map(([key, board]) => (
              <View key={key} style={{ gap: 4 }}>
                <Text style={[text, { fontWeight: '700' }]}>{board.name}</Text>
                {board.rows.sort((x, y) => y.value - x.value).map((r, i) => <Text key={r.user} style={text}>{i + 1}. @{r.user} · {r.value} kg</Text>)}
              </View>
            ))
          ) : null}
        </>
      )}
    </ScrollView>
    {mine ? (
      <GlassTabBar
        tabs={SOCIAL_TABS}
        state={{ routes: SOCIAL_ROUTES, index: SOCIAL_ROUTES.findIndex((r) => r.name === (tab === 'Profile' ? 'profile' : tab)) }}
        descriptors={{}}
        navigation={{ emit: () => ({ defaultPrevented: false }), navigate: (name: typeof tab) => go(name) }}
      />
    ) : null}
    </View>
  );
}

export default function Social() {
  return (
    <FocusGate>
      <SocialScreen />
    </FocusGate>
  );
}
