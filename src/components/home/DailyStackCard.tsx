import React, { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { dateKey } from '../../lib/dates';
import {
  HABIT_SUGGESTIONS,
  HabitsState,
  MAX_HABITS,
  addHabit,
  habitStreak,
  isDone,
  pruneLog,
  removeHabit,
  toggleHabit,
} from '../../lib/habits';
import { KEYS } from '../../lib/keys';
import { makeId, writeJSON } from '../../lib/storage';
import { GlassCard } from '../ui/Glass';

/**
 * A daily checklist for supplements and habits (creatine, whey, vitamins...)
 * with a streak for each. Saved on the device as you tick things off.
 */
export function DailyStackCard({ initial }: { initial: HabitsState }) {
  const [state, setState] = useState<HabitsState>(initial);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  // Pick up changes when the screen reloads its data.
  useEffect(() => {
    setState(initial);
  }, [initial]);

  const today = dateKey(new Date());

  const commit = (next: HabitsState) => {
    setState(next);
    void writeJSON(KEYS.habits, pruneLog(next));
  };

  const add = (name: string) => {
    const next = addHabit(state, name, makeId());
    if (next !== state) commit(next);
    setDraft('');
  };

  const doneCount = state.items.filter((h) => isDone(state, today, h.id)).length;
  const available = HABIT_SUGGESTIONS.filter(
    (s) => !state.items.some((h) => h.name.toLowerCase() === s.toLowerCase()),
  );
  const full = state.items.length >= MAX_HABITS;

  return (
    <GlassCard style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>TODAY</Text>
          <Text style={styles.sub}>
            {state.items.length === 0
              ? 'Supplements and habits you want to keep up'
              : `${doneCount} of ${state.items.length} done today`}
          </Text>
        </View>

        <View style={styles.headerButtons}>
          {state.items.length > 0 ? (
            <Pressable onPress={() => setEditing((v) => !v)} accessibilityRole="button">
              <Text style={styles.link}>{editing ? 'Done' : 'Edit'}</Text>
            </Pressable>
          ) : null}
          {!full ? (
            <Pressable
              onPress={() => setAdding((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Add an item"
              style={styles.plus}
            >
              <Text style={styles.plusText}>{adding ? '×' : '+'}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {state.items.map((habit) => {
        const done = isDone(state, today, habit.id);
        const streak = habitStreak(state, habit.id);

        return (
          <View key={habit.id} style={styles.itemRow}>
            <Pressable
              style={styles.itemMain}
              onPress={() => commit(toggleHabit(state, today, habit.id))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={habit.name}
            >
              <View style={[styles.check, done && styles.checkDone]}>
                {done ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text style={[styles.itemName, done && styles.itemNameDone]}>
                {habit.name}
              </Text>
              {streak >= 2 ? <Text style={styles.streak}>🔥 {streak}</Text> : null}
            </Pressable>

            {editing ? (
              <Pressable
                onPress={() => commit(removeHabit(state, habit.id))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${habit.name}`}
                style={styles.remove}
              >
                <Text style={styles.removeText}>✕</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {adding ? (
        <View style={styles.addBox}>
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. Creatine"
              placeholderTextColor="#6B7280"
              maxLength={28}
              returnKeyType="done"
              onSubmitEditing={() => add(draft)}
            />
            <Pressable
              onPress={() => add(draft)}
              style={[styles.addButton, !draft.trim() && styles.addDisabled]}
              disabled={!draft.trim()}
              accessibilityRole="button"
            >
              <Text style={styles.addButtonText}>Add</Text>
            </Pressable>
          </View>

          {available.length > 0 ? (
            <View style={styles.suggestions}>
              {available.map((name) => (
                <Pressable key={name} onPress={() => add(name)} style={styles.suggestion}>
                  <Text style={styles.suggestionText}>+ {name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </GlassCard>
  );
}

const styles = themedStyles(() => ({
  card: { marginBottom: 18 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerText: { flex: 1, paddingRight: 10 },
  eyebrow: { color: palette.accent, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  sub: { color: '#858B99', fontSize: 12.5, marginTop: 5, lineHeight: 18 },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { color: palette.accent, fontSize: 12, fontWeight: '800' },
  plus: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  plusText: { color: palette.accent, fontSize: 18, fontWeight: '800', marginTop: -1 },

  itemRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 10 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: palette.accent, borderColor: palette.accent },
  checkMark: { color: '#10130B', fontSize: 14, fontWeight: '900' },
  itemName: { flex: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  itemNameDone: { color: '#858B99', textDecorationLine: 'line-through' },
  streak: { color: '#FDBA74', fontSize: 12, fontWeight: '800' },
  remove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glass.danger,
  },
  removeText: { color: '#FCA5A5', fontSize: 12, fontWeight: '900' },

  addBox: { marginTop: 14, gap: 10 },
  addRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    backgroundColor: glass.fillInset,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 14,
  },
  addButton: {
    backgroundColor: palette.accent,
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addDisabled: { opacity: 0.4 },
  addButtonText: { color: '#10130B', fontSize: 14, fontWeight: '900' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  suggestion: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: glass.fillRaised,
    borderColor: glass.edge,
    borderWidth: 1,
  },
  suggestionText: { color: '#C3C7D1', fontSize: 12, fontWeight: '800' },
}));
