import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOutDown, FadeOutUp, ReduceMotion } from 'react-native-reanimated';

const enterUp = FadeInDown.duration(120).reduceMotion(ReduceMotion.System);
const exitUp = FadeOutUp.duration(120).reduceMotion(ReduceMotion.System);
const enterDown = FadeInUp.duration(120).reduceMotion(ReduceMotion.System);
const exitDown = FadeOutDown.duration(120).reduceMotion(ReduceMotion.System);

export function NumberFlow({ value, size = 34, color, direction = 1 }: {
  value: string; size?: number; color: string; direction?: number;
}) {
  const height = Math.ceil(size * 1.18);
  return (
    <View accessible accessibilityLabel={value} style={[styles.row, { height }]}>
      {Array.from(value, (character, index) => {
        const numeric = character >= '0' && character <= '9';
        return (
          <View key={value.length - index} style={[styles.clip, { height, width: size * (numeric ? 0.60 : 0.36) }]}>
            {numeric ? (
              <Animated.Text key={character} entering={direction < 0 ? enterDown : enterUp}
                exiting={direction < 0 ? exitDown : exitUp} accessible={false}
                style={[styles.digit, { color, fontSize: size, lineHeight: height }]}>
                {character}
              </Animated.Text>
            ) : (
              <Text accessible={false} style={[styles.digit, { color, fontSize: size, lineHeight: height }]}>{character}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  digit: { position: 'absolute', width: '100%', textAlign: 'center', fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
});
