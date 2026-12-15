import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const wheel = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const timing = { duration: 110, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };

function Digit({ digit, size, height, color, direction }: {
  digit: number; size: number; height: number; color: string; direction: number;
}) {
  const position = useSharedValue(digit);
  const target = useSharedValue({ digit, direction });

  useEffect(() => {
    target.value = { digit, direction };
  }, [digit, direction, target]);

  useAnimatedReaction(() => target.value, (next, previous) => {
    if (previous?.digit === next.digit) return;
    const origin = Math.round(position.value);
    const originDigit = ((origin % 10) + 10) % 10;
    let distance = (next.digit - originDigit + 10) % 10;
    if (distance > 5 || (distance === 5 && next.direction < 0)) distance -= 10;
    position.value = withTiming(origin + distance, timing);
  });

  const track = useAnimatedStyle(() => {
    const wrapped = ((position.value % 10) + 10) % 10;
    return { transform: [{ translateY: -wrapped * height }] };
  });

  return (
    <View style={[styles.clip, { height, width: size * 0.60 }]}>
      <Animated.View style={track}>
        {wheel.map((character, index) => (
          <Text key={index} accessible={false} style={[styles.glyph, { color, fontSize: size, height, lineHeight: height }]}>{character}</Text>
        ))}
      </Animated.View>
    </View>
  );
}

export const NumberFlow = memo(function NumberFlow({ value, size = 34, color, direction = 1 }: {
  value: string; size?: number; color: string; direction?: number;
}) {
  const height = Math.ceil(size * 1.18);
  return (
    <View accessible accessibilityLabel={value} style={[styles.row, { height }]}>
      {Array.from(value, (character, index) => {
        const key = value.length - index;
        if (character >= '0' && character <= '9') {
          return <Digit key={key} digit={Number(character)} color={color} height={height} size={size} direction={direction} />;
        }
        const width = size * (character === '—' ? 0.9 : 0.36);
        return (
          <Text key={key} accessible={false} style={[styles.glyph, { color, fontSize: size, height, lineHeight: height, width }]}>{character}</Text>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  glyph: { textAlign: 'center', fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
});
