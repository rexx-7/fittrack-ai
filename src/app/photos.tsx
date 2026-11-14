import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { Pressable } from '../components/ui/Haptic';

import { FocusGate } from '../components/ui/FocusGate';
import {
  ActionButton,
  Chip,
  EmptyNote,
  Panel,
  Screen,
  SectionTitle,
} from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { palette, themedStyles } from '../constants/themes';
import { normalizeWeights } from '../lib/body';
import { dateKey, shortDate } from '../lib/dates';
import { confirmAction, notify } from '../lib/dialogs';
import { KEYS, PHOTO_PREFIX } from '../lib/keys';
import { MAX_PHOTOS, PhotoMeta, compareSummary, normalizePhotoIndex } from '../lib/photos';
import { makeId, readJSON, writeJSON } from '../lib/storage';

function PhotosScreen() {
  const [index, setIndex] = useState<PhotoMeta[]>([]);
  const [uris, setUris] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const meta = normalizePhotoIndex(await readJSON<unknown>(KEYS.photosIndex, []));
      setIndex(meta);

      const map: Record<string, string> = {};
      if (meta.length > 0) {
        const pairs = await AsyncStorage.multiGet(meta.map((m) => PHOTO_PREFIX + m.id));
        pairs.forEach(([key, value]) => {
          if (value) map[key.slice(PHOTO_PREFIX.length)] = value;
        });
      }
      setUris(map);
    } catch (error) {
      console.warn('Could not load photos:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const addPhoto = async (source: 'camera' | 'library') => {
    if (busy) return;

    if (index.length >= MAX_PHOTOS) {
      notify(
        'Photo limit reached',
        `You can keep up to ${MAX_PHOTOS} photos. Delete an older one to add another.`,
      );
      return;
    }

    setBusy(true);

    try {
      let result: ImagePicker.ImagePickerResult;

      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          notify(
            'Camera permission needed',
            'Allow camera access in Settings, or choose a photo from your library instead.',
          );
          return;
        }

        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 1,
          base64: false,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 1,
          base64: false,
        });
      }

      if (result.canceled || !result.assets?.[0]) return;

      // Shrink it: photos live in on-device storage, so keep them small.
      const compressed = await ImageManipulator.manipulateAsync(
        result.assets[0].uri,
        [{ resize: { width: 640 } }],
        {
          compress: 0.6,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        },
      );

      if (!compressed.base64) {
        throw new Error('Could not process this photo. Please try a JPEG image.');
      }

      const id = makeId();
      const uri = `data:image/jpeg;base64,${compressed.base64}`;
      await AsyncStorage.setItem(PHOTO_PREFIX + id, uri);

      const weights = normalizeWeights(await readJSON<unknown>(KEYS.weight, []));
      const latest = weights.length > 0 ? weights[weights.length - 1].weight : undefined;

      const next = [{ id, date: dateKey(new Date()), weight: latest }, ...index];
      await writeJSON(KEYS.photosIndex, next);

      setIndex(normalizePhotoIndex(next));
      setUris((prev) => ({ ...prev, [id]: uri }));
    } catch (error) {
      console.warn('Could not add photo:', error);
      notify(
        'Could not add photo',
        error instanceof Error ? error.message : 'Please try again with a different photo.',
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = (photo: PhotoMeta) => {
    confirmAction(
      'Delete this photo?',
      `The photo from ${shortDate(photo.date)} will be removed from this device.`,
      'Delete',
      () => {
        const next = index.filter((p) => p.id !== photo.id);
        setIndex(next);
        setViewing(null);
        setPicked((p) => p.filter((id) => id !== photo.id));
        void AsyncStorage.removeItem(PHOTO_PREFIX + photo.id);
        void writeJSON(KEYS.photosIndex, next);
      },
    );
  };

  const onTap = (photo: PhotoMeta) => {
    if (comparing) {
      setPicked((current) => {
        if (current.includes(photo.id)) return current.filter((id) => id !== photo.id);
        return current.length >= 2 ? [current[1], photo.id] : [...current, photo.id];
      });
    } else {
      setViewing((current) => (current === photo.id ? null : photo.id));
    }
  };

  const toggleCompare = () => {
    setComparing((value) => !value);
    setPicked([]);
    setViewing(null);
  };

  const viewed = index.find((p) => p.id === viewing);
  const comparePair =
    picked.length === 2
      ? picked.map((id) => index.find((p) => p.id === id)).filter((p): p is PhotoMeta => !!p)
      : [];
  const summary = comparePair.length === 2 ? compareSummary(comparePair[0], comparePair[1]) : null;

  return (
    <Screen
      title="Progress photos"
      subtitle="Photos show change the scale can't. Same spot, same light and same time of day makes the difference easy to see."
    >
      <Panel style={styles.addPanel}>
        <View style={styles.addRow}>
          <ActionButton
            title={busy ? 'Working…' : '📷  Take photo'}
            onPress={() => addPhoto('camera')}
            disabled={busy}
            style={styles.addButton}
          />
          <ActionButton
            title="🖼  Library"
            variant="soft"
            onPress={() => addPhoto('library')}
            disabled={busy}
            style={styles.addButton}
          />
        </View>
        <Text style={styles.privacy}>
          Stored privately on this device only, compressed to save space. They are not included in backups.
          {'  '}
          {index.length}/{MAX_PHOTOS} used.
        </Text>
      </Panel>

      {loading ? (
        <ActivityIndicator color={palette.accent} style={styles.loader} />
      ) : index.length === 0 ? (
        <>
          <SectionTitle title="Your photos" />
          <Panel>
            <EmptyNote>
              No photos yet. Take a starting photo today. In a few weeks you'll be glad you did.
            </EmptyNote>
          </Panel>
        </>
      ) : (
        <>
          <SectionTitle
            title="Your photos"
            right={
              index.length >= 2 ? (
                <Chip label={comparing ? 'Cancel compare' : 'Compare'} active={comparing} onPress={toggleCompare} />
              ) : undefined
            }
          />

          {comparing ? (
            <Text style={styles.compareHint}>
              {picked.length === 0
                ? 'Tap two photos to compare them.'
                : picked.length === 1
                  ? 'Tap one more photo.'
                  : 'Comparing the two selected photos.'}
            </Text>
          ) : null}

          {summary ? (
            <Panel style={styles.comparePanel}>
              <View style={styles.compareRow}>
                {[summary.before, summary.after].map((photo, i) => (
                  <View key={photo.id} style={styles.compareCell}>
                    <Text style={styles.compareTag}>{i === 0 ? 'BEFORE' : 'AFTER'}</Text>
                    {uris[photo.id] ? (
                      <Image
                        source={{ uri: uris[photo.id] }}
                        style={styles.compareImage}
                        resizeMode="cover"
                        accessibilityLabel={`${i === 0 ? 'Before' : 'After'} photo from ${shortDate(photo.date)}`}
                      />
                    ) : (
                      <View style={styles.compareImage} />
                    )}
                    <Text style={styles.compareDate}>{shortDate(photo.date)}</Text>
                    {photo.weight !== undefined ? (
                      <Text style={styles.compareMeta}>{photo.weight.toFixed(1)} kg</Text>
                    ) : null}
                  </View>
                ))}
              </View>
              <Text style={styles.compareSummary}>
                {summary.days} day{summary.days === 1 ? '' : 's'} apart
                {summary.weightDelta !== null
                  ? ` · ${summary.weightDelta >= 0 ? '+' : '-'}${Math.abs(summary.weightDelta).toFixed(1)} kg`
                  : ''}
              </Text>
            </Panel>
          ) : null}

          {viewed && !comparing ? (
            <Panel style={styles.viewer}>
              {uris[viewed.id] ? (
                <Image
                  source={{ uri: uris[viewed.id] }}
                  style={styles.viewerImage}
                  resizeMode="contain"
                  accessibilityLabel={`Progress photo from ${shortDate(viewed.date)}`}
                />
              ) : null}
              <View style={styles.viewerFooter}>
                <View>
                  <Text style={styles.viewerDate}>{shortDate(viewed.date)}</Text>
                  {viewed.weight !== undefined ? (
                    <Text style={styles.compareMeta}>{viewed.weight.toFixed(1)} kg at the time</Text>
                  ) : null}
                </View>
                <View style={styles.viewerButtons}>
                  <ActionButton title="Close" variant="soft" onPress={() => setViewing(null)} />
                  <ActionButton title="Delete" variant="danger" onPress={() => remove(viewed)} />
                </View>
              </View>
            </Panel>
          ) : null}

          <View style={styles.grid}>
            {index.map((photo) => {
              const selected = picked.includes(photo.id) || viewing === photo.id;

              return (
                <Pressable
                  key={photo.id}
                  onPress={() => onTap(photo)}
                  style={[styles.thumbWrap, selected && styles.thumbSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={`Photo from ${shortDate(photo.date)}`}
                >
                  {uris[photo.id] ? (
                    <Image source={{ uri: uris[photo.id] }} style={styles.thumb} resizeMode="cover" />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={styles.thumbLabel}>
                    <Text style={styles.thumbDate}>{shortDate(photo.date)}</Text>
                  </View>
                  {comparing && picked.includes(photo.id) ? (
                    <View style={styles.pickBadge}>
                      <Text style={styles.pickBadgeText}>{picked.indexOf(photo.id) + 1}</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}

export default function PhotosScreenGated() {
  return (
    <FocusGate>
      <PhotosScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  loader: { marginTop: 30 },
  addPanel: { marginTop: 4 },
  addRow: { flexDirection: 'row', gap: 10 },
  addButton: { flex: 1 },
  privacy: { color: '#858B99', fontSize: 12, lineHeight: 18, marginTop: 12 },

  compareHint: { color: '#858B99', fontSize: 13, marginBottom: 12 },
  comparePanel: { marginBottom: 14 },
  compareRow: { flexDirection: 'row', gap: 12 },
  compareCell: { flex: 1 },
  compareTag: {
    color: palette.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 7,
  },
  compareImage: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 14,
    backgroundColor: glass.fillInset,
  },
  compareDate: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginTop: 8 },
  compareMeta: { color: '#858B99', fontSize: 11.5, marginTop: 2 },
  compareSummary: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 14,
  },

  viewer: { marginBottom: 14 },
  viewerImage: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 14,
    backgroundColor: glass.fillInset,
  },
  viewerFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
    flexWrap: 'wrap',
  },
  viewerDate: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  viewerButtons: { flexDirection: 'row', gap: 8 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumbWrap: {
    flexBasis: '31.5%',
    flexGrow: 1,
    maxWidth: '33%',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbSelected: { borderColor: palette.accent },
  thumb: { width: '100%', aspectRatio: 3 / 4, backgroundColor: glass.fillInset },
  thumbLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 5,
    paddingHorizontal: 7,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  thumbDate: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  pickBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBadgeText: { color: '#10130B', fontSize: 13, fontWeight: '900' },
}));
