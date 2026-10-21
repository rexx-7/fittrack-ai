import { Image, StyleSheet, View } from 'react-native';

type ExerciseGifProps = {
  source: number;
};

export default function ExerciseGif({ source }: ExerciseGifProps) {
  return (
    <View style={styles.container}>
      <Image
        source={source}
        style={styles.gif}
        resizeMode="contain"
        accessibilityLabel="Exercise demonstration"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#151922',
    borderRadius: 12,
    overflow: 'hidden',
    marginVertical: 12,
  },
  gif: {
    width: '100%',
    height: '100%',
  },
});