import { Image } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { adjustedValue, costPerKg, digits, normalize, screenSteps, type Field, type Rank, type Tag } from '../comparison';
import { color } from '../theme';
import { NumberFlow } from './ui/number-flow';

const banner = require('../assets/ave-banner.png');
const presets = ['00', '90', '99'];
const labels = { price: 'Цена', cents: 'Копейки', weight: 'Вес в граммах' };
const rankLabels = { best: 'Самый выгодный', worst: 'Самый невыгодный', equal: 'Одинаковая цена за кг' };

type ScrollGesture = ReturnType<typeof Gesture.Native> | ReturnType<typeof Gesture.Pan>;
type Change = (id: string, field: Field, value: string) => void;

function NumericField({ tag, field, onChange, scrollGestures }: {
  tag: Tag; field: Field; onChange: Change; scrollGestures: ScrollGesture[];
}) {
  const [focused, setFocused] = useState(false);
  const [direction, setDirection] = useState(1);
  const value = tag[field];
  const currentValue = useRef(value);
  currentValue.current = value;
  const inputRef = useRef<TextInput>(null);
  const small = field === 'cents';
  useEffect(() => {
    if (!focused) return;
    const subscription = Keyboard.addListener('keyboardDidHide', () => inputRef.current?.blur());
    return () => subscription.remove();
  }, [focused]);

  const fieldGesture = useMemo(() => {
    let start = 0n;
    let originX = 0;
    let originY = 0;
    let width = 0;
    let height = 0;
    let verticalDirection = 0;
    let last = '';
    const pan = Gesture.Pan().minDistance(5).maxPointers(1).runOnJS(true)
      .blocksExternalGesture(...scrollGestures)
      .onTouchesDown(event => {
        const touch = event.changedTouches[0];
        if (!touch) return;
        originX = touch.absoluteX;
        originY = touch.absoluteY;
        ({ width, height } = Dimensions.get('screen'));
      })
      .onStart(() => {
        last = currentValue.current;
        start = BigInt(last || '0');
        verticalDirection = 0;
      })
      .onUpdate(event => {
        const x = event.translationX;
        const y = -event.translationY;
        const horizontal = small ? Math.trunc(x / 12) : screenSteps(x, originX, width - originX, 99);
        const vertical = small ? Math.trunc(y / 12) : screenSteps(y, height - originY, originY, 20);
        if (!small && verticalDirection === 0 && vertical !== 0) verticalDirection = Math.sign(vertical);
        const next = adjustedValue(field, start, vertical * (verticalDirection || 1), horizontal);
        if (next === last) return;
        setDirection(BigInt(next || '0') < BigInt(last || '0') ? -1 : 1);
        last = next;
        onChange(tag.id, field, next);
      });
    const tap = Gesture.Tap().runOnJS(true).onEnd((_event, success) => {
      if (success) inputRef.current?.focus();
    });
    return Gesture.Race(pan, tap);
  }, [field, onChange, scrollGestures, small, tag.id]);

  function typed(next: string) {
    onChange(tag.id, field, digits(next, field));
  }

  function blur() {
    setFocused(false);
    onChange(tag.id, field, normalize(currentValue.current, field));
  }

  return (
      <View style={[styles.field, small && styles.smallField, focused && styles.fieldFocused]}>
        <View style={[styles.editable, small && styles.smallEditable]}>
          {!focused && (
            <View pointerEvents="none" style={styles.numerals} importantForAccessibility="no-hide-descendants">
              <NumberFlow value={small ? normalize(value, field) : value || '—'} size={small ? 16 : 34}
                color={value || small ? color.text : color.secondary} direction={direction} />
            </View>
          )}
          <TextInput ref={inputRef} value={value} inputMode="numeric" keyboardType="number-pad"
            pointerEvents={focused ? 'auto' : 'none'} importantForAccessibility={focused ? 'auto' : 'no'}
            selectTextOnFocus={small} onChangeText={typed} onFocus={() => setFocused(true)} onBlur={blur}
            accessibilityLabel={labels[field]} autoCorrect={false} underlineColorAndroid="transparent"
            cursorColor={color.mint} selectionColor={color.mintDark}
            style={[styles.input, small && styles.smallInput, !focused && styles.invisible, focused && field === 'price' && { width: Math.max(34, value.length * 22 + 6) }]} />
          {field === 'price' && <NumberFlow value={',' + normalize(tag.cents, 'cents')} color={color.secondary} />}
        </View>
        {!small && <Text style={styles.arrows} importantForAccessibility="no">↕↔</Text>}
        {(!focused || !small) && (
          <GestureDetector gesture={fieldGesture}>
            <View collapsable={false} pointerEvents="box-only" accessible={!focused} accessibilityRole="button"
              accessibilityLabel={labels[field]} accessibilityValue={{ text: value || 'Пусто' }}
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={event => {
                if (event.nativeEvent.actionName === 'activate') inputRef.current?.focus();
              }} style={[StyleSheet.absoluteFill, focused && styles.arrowGestureSurface]} />
          </GestureDetector>
        )}
      </View>
  );
}

export const PriceTag = memo(function PriceTag({ tag, index, rank, width, onChange, onReset, scrollGestures }: {
  tag: Tag; index: number; rank?: Rank; width: number; onChange: Change;
  onReset: (id: string) => void; scrollGestures: ScrollGesture[];
}) {
  return (
    <View style={[styles.card, { width }, rank === 'best' && styles.best, rank === 'worst' && styles.worst]}>
      <View style={styles.heading}>
        <View style={styles.headingText}>
          <Text style={styles.title}>Ценник {index + 1}</Text>
          {rank && <Text style={[styles.rank, rank === 'best' && styles.goodText, rank === 'worst' && styles.badText]}>{rankLabels[rank]}</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Очистить этот ценник"
          onPress={() => onReset(tag.id)} android_ripple={{ color: '#0002' }} style={styles.reset}>
          <Text style={styles.resetIcon}>⟳</Text>
        </Pressable>
      </View>
      <View style={styles.section}>
        <View style={styles.priceHeader}>
          <Text style={styles.label}>Цена</Text>
          <View style={styles.presets}>
            {presets.map(preset => (
              <Pressable key={preset} accessibilityRole="button" accessibilityLabel={preset + ' копеек'}
                accessibilityState={{ selected: normalize(tag.cents, 'cents') === preset }}
                style={({ pressed }) => [styles.preset, normalize(tag.cents, 'cents') === preset && styles.presetOn, pressed && styles.pressed]}
                onPress={() => onChange(tag.id, 'cents', preset)}>
                <Text style={styles.presetText}>{preset}</Text>
              </Pressable>
            ))}
            <NumericField tag={tag} field="cents" onChange={onChange} scrollGestures={scrollGestures} />
          </View>
        </View>
        <NumericField tag={tag} field="price" onChange={onChange} scrollGestures={scrollGestures} />
      </View>
      <View style={styles.section}>
        <Text style={styles.label}>Вес, г</Text>
        <NumericField tag={tag} field="weight" onChange={onChange} scrollGestures={scrollGestures} />
      </View>
      <View style={styles.section}>
        <Text style={styles.label}>Стоимость за кг</Text>
        <View style={[styles.field, styles.result, rank === 'best' && styles.resultBest, rank === 'worst' && styles.resultWorst]}>
          <NumberFlow value={costPerKg(tag)} color={rank === 'best' ? color.mint : rank === 'worst' ? color.rose : color.text} />
        </View>
      </View>
      <Image source={banner} style={styles.banner} contentFit="contain" accessibilityLabel="Ave Price Comparison" />
    </View>
  );
});

const styles = StyleSheet.create({
  card: { padding: 14, gap: 14, borderRadius: 18, borderWidth: 1, borderColor: color.border, backgroundColor: color.card },
  best: { backgroundColor: color.bestSurface, borderColor: color.mint },
  worst: { backgroundColor: color.worstSurface, borderColor: color.rose },
  heading: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  headingText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  reset: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 9, backgroundColor: '#e5eee9' },
  resetIcon: { color: color.black, fontSize: 28, fontWeight: '700', includeFontPadding: false },
  title: { color: color.secondary, fontSize: 14, fontWeight: '700' },
  rank: { color: color.secondary, fontSize: 13, fontWeight: '700' },
  goodText: { color: color.mint }, badText: { color: color.rose },
  section: { gap: 6 },
  label: { color: color.text, fontSize: 22, fontWeight: '700' },
  priceHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  presets: { flexDirection: 'row', gap: 4 },
  preset: { width: 36, height: 38, borderRadius: 8, borderWidth: 1, borderColor: color.border, backgroundColor: color.field, alignItems: 'center', justifyContent: 'center' },
  presetOn: { backgroundColor: color.mintDark, borderColor: color.mint },
  pressed: { opacity: 0.7 },
  presetText: { color: color.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  field: { minHeight: 58, flexDirection: 'row', alignItems: 'center', borderRadius: 11, borderWidth: 1, borderColor: color.border, backgroundColor: color.field, overflow: 'hidden' },
  fieldFocused: { borderColor: color.mint },
  smallField: { minHeight: 38, width: 36, height: 38, borderRadius: 8, backgroundColor: color.mintDark },
  editable: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0, paddingHorizontal: 10, overflow: 'hidden' },
  smallEditable: { paddingHorizontal: 2, justifyContent: 'center' },
  numerals: { flexShrink: 1, overflow: 'hidden' },
  input: { flexShrink: 1, minWidth: 24, padding: 0, color: color.text, fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  smallInput: { minWidth: 0, width: 22, fontSize: 16, textAlign: 'center' },
  invisible: { ...StyleSheet.absoluteFillObject, opacity: 0, width: '100%' },
  arrowGestureSurface: { left: undefined, width: 54 },
  arrows: { paddingHorizontal: 12, color: color.mint, fontSize: 19 },
  result: { paddingHorizontal: 10 },
  resultBest: { backgroundColor: color.mintDark },
  resultWorst: { backgroundColor: color.roseDark },
  banner: { height: 70, borderRadius: 9, backgroundColor: color.black },
});
