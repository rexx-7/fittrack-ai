import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import exerciseCatalogue from '../../data/exerciseCatalogue.json';
import { FINE_MUSCLES, FineMuscle, TARGET_TO_MUSCLE } from '../../lib/muscles';
import { BodyFigure, Fills } from '../progress/MusclesCard';
import { Pressable, TouchableOpacity } from '../ui/Haptic';

// Public ImageKit endpoint, same one the workout tab uses for exercise stills.
const IMAGEKIT_ENDPOINT = 'https://ik.imagekit.io/rexy';
const stillOf = (id: string) => `${IMAGEKIT_ENDPOINT}/fittrack-exercises/still/${id}.webp`;

type Row = {
  id: string;
  name: string;
  bodyPart: string;
  equipment: string;
  target: string;
  muscle: FineMuscle | null;
  cardio: boolean;
  description?: string;
  instructions?: string[];
  search: string;
};

const PAGE = 30;

const BODY_PARTS: { key: string; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'back', label: 'Back' },
  { key: 'cardio', label: 'Cardio' },
  { key: 'chest', label: 'Chest' },
  { key: 'full body', label: 'Full Body' },
  { key: 'lower arms', label: 'Lower Arms' },
  { key: 'lower legs', label: 'Lower Legs' },
  { key: 'neck', label: 'Neck' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'upper arms', label: 'Upper Arms' },
  { key: 'upper legs', label: 'Upper Legs' },
  { key: 'waist', label: 'Waist' },
];

const EQUIPMENT: { key: string; label: string; match: string[] }[] = [
  { key: 'any', label: 'Any equipment', match: [] },
  { key: 'body', label: 'Body Weight', match: ['body weight'] },
  { key: 'dumbbell', label: 'Dumbbell', match: ['dumbbell'] },
  { key: 'barbell', label: 'Barbell', match: ['barbell', 'ez barbell', 'olympic barbell', 'trap bar'] },
  { key: 'cable', label: 'Cable', match: ['cable'] },
  { key: 'machine', label: 'Machine', match: ['leverage machine', 'smith machine', 'sled machine'] },
  { key: 'kettlebell', label: 'Kettlebell', match: ['kettlebell'] },
  { key: 'band', label: 'Band', match: ['band', 'resistance band'] },
];

const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

let cache: Row[] | null = null;
/** The catalogue once, one entry per exercise name, tagged with its muscle. */
function allRows(): Row[] {
  if (cache) return cache;
  const seen = new Set<string>();
  const rows: Row[] = [];
  (exerciseCatalogue as any[]).forEach((it) => {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const target = String(it.target ?? '').toLowerCase();
    const bodyPart = String(it.bodyPart ?? '').toLowerCase();
    const equipment = String(it.equipment ?? '').toLowerCase();
    const cardio = it.category === 'cardio' || bodyPart === 'cardio' || target === 'cardiovascular system';
    rows.push({
      id: String(it.id ?? '').padStart(4, '0'),
      name,
      bodyPart,
      equipment,
      target,
      muscle: TARGET_TO_MUSCLE[target] ?? null,
      cardio,
      description: it.description,
      instructions: it.instructions,
      search: `${key} ${target} ${equipment}`,
    });
  });
  cache = rows;
  return rows;
}

const BASE_FILL = '#3C3C40';
const SELECTED_FILL = '#2E7D4A';

export type ExplorePick = { id: string; name: string };

export function ExploreMuscles({
  visible,
  onClose,
  onAdd,
  dayLabel,
  startOn,
  inline = false,
}: {
  visible: boolean;
  onClose?: () => void;
  /** Adds the exercise to the chosen day. */
  onAdd: (pick: ExplorePick) => void;
  dayLabel: string;
  startOn?: 'cardio';
  /** Render inside the page (the Workout tab) instead of as a full screen. */
  inline?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const rows = useMemo(allRows, []);
  const [muscle, setMuscle] = useState<FineMuscle | null>(null);
  const [part, setPart] = useState('all');
  const [equip, setEquip] = useState('any');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const chipsRef = useRef<ScrollView>(null);
  const chipX = useRef<Record<string, number>>({});

  // Each time the screen opens, start from the entry point that was used.
  useEffect(() => {
    if (!visible) return;
    setMuscle(null);
    setPart(startOn === 'cardio' ? 'cardio' : 'all');
    setEquip('any');
    setQuery('');
    setLimit(PAGE);
    setOpen(null);
    setAdded({});
  }, [visible, startOn]);

  const counts = useMemo(() => {
    const c = {} as Record<FineMuscle, number>;
    FINE_MUSCLES.forEach((m) => (c[m] = 0));
    rows.forEach((r) => {
      if (r.muscle) c[r.muscle] += 1;
    });
    return c;
  }, [rows]);

  const fills = useMemo(() => {
    const out = {} as Fills;
    FINE_MUSCLES.forEach((m) => (out[m] = m === muscle ? SELECTED_FILL : BASE_FILL));
    return out;
  }, [muscle]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const eq = EQUIPMENT.find((e) => e.key === equip)?.match ?? [];
    return rows.filter((r) => {
      if (muscle && r.muscle !== muscle) return false;
      if (part === 'cardio' ? !r.cardio : part !== 'all' && r.bodyPart !== part) return false;
      if (eq.length && !eq.includes(r.equipment)) return false;
      return !q || r.search.includes(q);
    });
  }, [rows, muscle, part, equip, query]);

  useEffect(() => setLimit(PAGE), [muscle, part, equip, query]);

  const pickMuscle = useCallback((m: FineMuscle) => {
    setMuscle(m);
    setPart('all');
    const x = chipX.current[m];
    if (x !== undefined) chipsRef.current?.scrollTo({ x: Math.max(0, x - 40), animated: true });
  }, []);

  const pickPart = (k: string) => {
    setPart(k);
    setMuscle(null);
  };

  const clear = () => {
    setMuscle(null);
    setPart('all');
    setEquip('any');
    setQuery('');
  };

  const heading = muscle ? `Exercises for ${muscle}` : part !== 'all' ? `${BODY_PARTS.find((p) => p.key === part)?.label} exercises` : 'All exercises';
  const shown = filtered.slice(0, limit);

  const content = (
    <>
          <View style={styles.header}>
            {inline ? null : (
              <TouchableOpacity onPress={onClose} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
                <Text style={styles.backText}>‹</Text>
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, inline && styles.titleInline]}>Explore muscles</Text>
              <Text style={styles.subtitle}>Choose a muscle to see exercises that train it.</Text>
            </View>

          </View>

          <View style={styles.bodyCard}>
            <View style={styles.figures}>
              <View style={styles.figure}>
                <BodyFigure view="front" fills={fills} selected={muscle} onSelect={pickMuscle} />
              </View>
              <View style={styles.figure}>
                <BodyFigure view="back" fills={fills} selected={muscle} onSelect={pickMuscle} />
              </View>
            </View>
            <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.muscleChips}>
              {FINE_MUSCLES.map((m) => (
                <Pressable
                  key={m}
                  onLayout={(e) => {
                    chipX.current[m] = e.nativeEvent.layout.x;
                  }}
                  onPress={() => pickMuscle(m)}
                  style={[styles.muscleChip, muscle === m && styles.chipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: muscle === m }}
                >
                  <Text style={[styles.muscleChipText, muscle === m && styles.chipTextOn]}>
                    {m} <Text style={[styles.count, muscle === m && styles.chipTextOn]}>{counts[m]}</Text>
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={styles.listHead}>
            <Text style={styles.listTitle} numberOfLines={1}>{heading}</Text>
            {muscle || part !== 'all' || equip !== 'any' || query ? (
              <TouchableOpacity onPress={clear} accessibilityRole="button">
                <Text style={styles.clear}>Clear selection</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={styles.addingTo}>Tap + Plan to add an exercise to {dayLabel}.</Text>

          <View style={styles.searchRow}>
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search..."
              placeholderTextColor="#858B99"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
            <View style={styles.total}>
              <Text style={styles.totalText}>{filtered.length}</Text>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {BODY_PARTS.map((p) => (
              <Pressable key={p.key} onPress={() => pickPart(p.key)} style={[styles.pill, part === p.key && !muscle && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: part === p.key && !muscle }}>
                <Text style={[styles.pillText, part === p.key && !muscle && styles.chipTextOn]}>{p.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {EQUIPMENT.map((e) => (
              <Pressable key={e.key} onPress={() => setEquip(e.key)} style={[styles.pill, equip === e.key && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: equip === e.key }}>
                <Text style={[styles.pillText, equip === e.key && styles.chipTextOn]}>{e.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {shown.length === 0 ? <Text style={styles.empty}>No exercises match. Try clearing a filter.</Text> : null}

          {shown.map((r) => {
            const isAdded = !!added[r.id];
            const expanded = open === r.id;
            return (
              <View key={r.id} style={styles.item}>
                <View style={styles.itemRow}>
                  <Pressable onPress={() => setOpen(expanded ? null : r.id)} style={styles.itemMain} accessibilityRole="button" accessibilityLabel={`${r.name}. Show details`}>
                    <Thumb uri={stillOf(r.id)} />
                    <View style={styles.itemText}>
                      <Text style={styles.itemName}>{title(r.name)}</Text>
                      <Text style={styles.itemSub}>
                        {r.cardio ? 'Cardio' : `Primary target · ${title(r.target)}`} · {title(r.equipment)}
                      </Text>
                    </View>
                  </Pressable>
                  <TouchableOpacity
                    onPress={() => {
                      onAdd({ id: r.id, name: r.name });
                      setAdded((a) => ({ ...a, [r.id]: true }));
                    }}
                    style={[styles.plan, isAdded && styles.planDone]}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${r.name} to ${dayLabel}`}
                  >
                    <Text style={styles.planText}>{isAdded ? '✓ Added' : '+ Plan'}</Text>
                  </TouchableOpacity>
                </View>
                {expanded ? (
                  <View style={styles.details}>
                    {r.description ? <Text style={styles.detailText}>{r.description}</Text> : null}
                    {(r.instructions ?? []).map((step, i) => (
                      <Text key={i} style={styles.detailText}>{i + 1}. {step}</Text>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}

          {filtered.length > shown.length ? (
            <TouchableOpacity onPress={() => setLimit((l) => l + PAGE)} style={styles.more} accessibilityRole="button">
              <Text style={styles.moreText}>Show more ({filtered.length - shown.length} left)</Text>
            </TouchableOpacity>
          ) : null}
    </>
  );

  if (inline) return <View style={styles.inline}>{content}</View>;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => onClose?.()}>
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {content}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Thumb({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={[styles.thumb, styles.thumbFallback]}>
        <Text style={styles.thumbFallbackText}>FIT</Text>
      </View>
    );
  }
  return <Image source={{ uri }} style={styles.thumb} resizeMode="cover" onError={() => setFailed(true)} />;
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: '#06070B', paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: glass.fillRaised },
  backText: { color: '#FFFFFF', fontSize: 28, lineHeight: 30, marginTop: -2 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  titleInline: { fontSize: 22 },
  inline: { marginTop: 8, marginBottom: 20 },
  subtitle: { color: '#9CA3AF', fontSize: 14, marginTop: 2 },
  bodyCard: { backgroundColor: glass.fill, borderRadius: 24, paddingTop: 14, paddingBottom: 12, overflow: 'hidden' },
  figures: { flexDirection: 'row', gap: 6, paddingHorizontal: 18 },
  figure: { flex: 1, aspectRatio: 200 / 410 },
  muscleChips: { paddingHorizontal: 14, paddingTop: 14, gap: 8 },
  muscleChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 },
  muscleChipText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  count: { color: '#9CA3AF', fontWeight: '500' },
  chipOn: { backgroundColor: palette.accent },
  chipTextOn: { color: '#0B0D12' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22 },
  listTitle: { color: '#9CA3AF', fontSize: 15, flex: 1 },
  clear: { color: palette.accent, fontSize: 15, fontWeight: '600' },
  addingTo: { color: '#6B7280', fontSize: 12.5, marginTop: 4, marginBottom: 12 },
  searchRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  search: { flex: 1, height: 46, borderRadius: 14, paddingHorizontal: 14, backgroundColor: glass.fillRaised, color: '#FFFFFF', fontSize: 16 },
  total: { minWidth: 56, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: glass.fillRaised },
  totalText: { color: '#C3C7D1', fontSize: 14, fontWeight: '700' },
  chipRow: { gap: 8, paddingBottom: 10 },
  pill: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: glass.fillRaised },
  pillText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  empty: { color: '#9CA3AF', fontSize: 14, textAlign: 'center', marginVertical: 24 },
  item: { backgroundColor: glass.fill, borderRadius: 20, marginTop: 10, overflow: 'hidden' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#FFFFFF' },
  thumbFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: glass.fillInset },
  thumbFallbackText: { color: '#6B7280', fontSize: 12, fontWeight: '800' },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemText: { flex: 1 },
  itemName: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  itemSub: { color: '#9CA3AF', fontSize: 13, marginTop: 3 },
  plan: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, backgroundColor: 'rgba(74,222,128,0.16)' },
  planDone: { backgroundColor: 'rgba(255,255,255,0.08)' },
  planText: { color: palette.accent, fontSize: 15, fontWeight: '700' },
  details: { paddingHorizontal: 14, paddingBottom: 14, gap: 6 },
  detailText: { color: '#B6BBC6', fontSize: 13.5, lineHeight: 19 },
  more: { alignItems: 'center', paddingVertical: 16 },
  moreText: { color: palette.accent, fontSize: 15, fontWeight: '700' },
}));
