import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, scrollTo, useAnimatedRef, useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { PriceTag } from './components/price-tag';
import { compareTags, digits, newTag, type Field, type Tag } from './comparison';
import { color } from './theme';
import { appVersion, checkUpdates, defaultRepository, installUpdate, repositoryName, type Release } from './updates';

const storageKey = 'ave-price-comparison-v1';
const initialTags = [{ ...newTag('1'), price: '99' }];
const rankDescription = 'Свайпните по заголовку или краю карточки, чтобы сменить ценник.';
const side = 20;
const gap = 8;

function restoredTags(value: unknown): Tag[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry.price !== 'string' || typeof entry.cents !== 'string' || typeof entry.weight !== 'string') return [];
    return [{
      id: String(index + 1), price: digits(entry.price, 'price'), cents: digits(entry.cents, 'cents').padStart(2, '0'),
      weight: digits(entry.weight, 'weight'),
    }];
  });
}

function IconButton({ label, symbol, tone, onPress }: {
  label: string; symbol: 'trash' | '×' | '+'; tone?: 'positive' | 'negative'; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      android_ripple={{ color: color.border }} style={[styles.icon, symbol === 'trash' && styles.trash, tone === 'positive' && styles.add, tone === 'negative' && styles.remove]}>
      {symbol === 'trash' ? (
        <View style={styles.trashIcon}>
          <View style={styles.trashHandle} />
          <View style={styles.trashLid} />
          <View style={styles.trashBin} />
        </View>
      ) : <Text style={[styles.iconText, tone === 'positive' && styles.addText, tone === 'negative' && styles.removeText]}>{symbol}</Text>}
    </Pressable>
  );
}

function Comparison() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.max(220, width - side * 2);
  const step = cardWidth + gap;
  const [tags, setTags] = useState(initialTags);
  const [active, setActive] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [repository, setRepository] = useState(defaultRepository);
  const [draftRepo, setDraftRepo] = useState(defaultRepository);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [release, setRelease] = useState<Release | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useAnimatedRef<Animated.ScrollView>();
  const targetIndex = useRef<number | null>(null);
  const nextId = useRef(2);
  const ranks = useMemo(() => compareTags(tags), [tags]);
  const selectedIndex = useSharedValue(0);
  const swipeStart = useSharedValue(0);
  const swiping = useSharedValue(false);
  const lastIndex = tags.length - 1;

  useEffect(() => {
    selectedIndex.value = active;
  }, [active, selectedIndex]);

  const horizontal = useMemo(() => Gesture.Pan().activeOffsetX([-12, 12]).failOffsetY([-16, 16]).maxPointers(1)
    .onStart(() => {
      swiping.value = true;
      swipeStart.value = Math.max(0, Math.min(lastIndex, selectedIndex.value));
    })
    .onUpdate(event => {
      const start = swipeStart.value;
      const min = Math.max(0, start - 1) * step;
      const max = Math.min(lastIndex, start + 1) * step;
      const offset = Math.max(min, Math.min(max, start * step - event.translationX));
      scrollTo(list, offset, 0, false);
    })
    .onEnd((event, success) => {
      if (!success) return;
      const direction = Math.abs(event.translationX) >= 12 ? -Math.sign(event.translationX) : 0;
      const next = Math.max(0, Math.min(lastIndex, swipeStart.value + direction));
      swiping.value = false;
      selectedIndex.value = next;
      scrollTo(list, next * step, 0, true);
      runOnJS(setActive)(next);
    })
    .onFinalize(() => {
      if (!swiping.value) return;
      swiping.value = false;
      scrollTo(list, swipeStart.value * step, 0, true);
    }), [lastIndex, list, selectedIndex, step, swipeStart, swiping]);
  const vertical = useMemo(() => Gesture.Native(), []);
  const scrollGestures = useMemo(() => [horizontal, vertical], [horizontal, vertical]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!mounted || !raw) return;
      const data = JSON.parse(raw);
      const restored = restoredTags(data.tags);
      if (restored.length) {
        nextId.current = restored.length + 1;
        setTags(restored);
        const index = Number.isSafeInteger(data.active) ? Math.min(restored.length - 1, Math.max(0, data.active)) : 0;
        targetIndex.current = index;
        setActive(index);
      }
      if (typeof data.repository === 'string') {
        const name = repositoryName(data.repository);
        if (name) { setRepository(name); setDraftRepo(name); }
      }
    }).catch(() => undefined).finally(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(storageKey, JSON.stringify({ tags, active, repository })).catch(() => undefined);
    }, 140);
    return () => clearTimeout(timer);
  }, [active, loaded, repository, tags]);

  useEffect(() => {
    if (!loaded) return;
    let mounted = true;
    checkUpdates(repository).then(latest => {
      if (mounted && latest) setRelease(latest);
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [loaded, repository]);

  useEffect(() => {
    if (!loaded || targetIndex.current === null) return;
    const timer = setTimeout(() => {
      const index = targetIndex.current;
      if (index === null) return;
      targetIndex.current = null;
      list.current?.scrollTo({ x: index * step, animated: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [list, loaded, step, tags.length]);

  const change = useCallback((id: string, field: Field, value: string) => {
    setTags(current => current.map(tag => tag.id === id && tag[field] !== value ? { ...tag, [field]: value } : tag));
  }, []);

  function addTag() {
    Keyboard.dismiss();
    const index = tags.length;
    targetIndex.current = index;
    setActive(index);
    setTags([...tags, newTag(String(nextId.current++))]);
  }

  function deleteTag() {
    Keyboard.dismiss();
    const remaining = tags.filter((_, index) => index !== active);
    if (!remaining.length) remaining.push(newTag(String(nextId.current++)));
    const index = Math.min(active, remaining.length - 1);
    targetIndex.current = index;
    setTags(remaining);
    setActive(index);
  }

  function resetTags() {
    Keyboard.dismiss();
    Alert.alert('Начать новое сравнение?', 'Текущие ценники будут удалены.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Начать', style: 'destructive', onPress: () => {
        targetIndex.current = 0;
        setTags([newTag(String(nextId.current++))]);
        setActive(0);
      } },
    ]);
  }

  const resetTag = useCallback((id: string) => {
    Keyboard.dismiss();
    const empty = newTag(String(nextId.current++));
    setTags(current => current.map(tag => tag.id === id ? empty : tag));
  }, []);

  function goToTag(index: number) {
    Keyboard.dismiss();
    targetIndex.current = null;
    setActive(index);
    list.current?.scrollTo({ x: index * step, animated: true });
  }

  async function check() {
    const name = repositoryName(draftRepo);
    if (!name) {
      setStatus('Введите адрес в формате владелец/репозиторий.');
      return;
    }
    setRepository(name);
    setDraftRepo(name);
    setRelease(null);
    setStatus('Проверяем GitHub…');
    setBusy(true);
    try {
      const latest = await checkUpdates(name);
      setRelease(latest);
      setStatus(latest ? 'Доступна версия ' + latest.version : 'У вас уже актуальная версия.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Не удалось проверить обновления.');
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    if (!release || busy) return;
    setBusy(true);
    setStatus('Загружаем и проверяем APK…');
    try {
      const result = await installUpdate(release);
      setStatus(result === 'permission'
        ? 'Разрешите установку из этого приложения в настройках Android, затем снова нажмите «Установить».'
        : 'Подтвердите обновление в окне Android.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Не удалось установить обновление.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.toolbar}>
        <IconButton label="Удалить все ценники" symbol="trash" onPress={resetTags} />
        <Text style={styles.position} accessibilityLiveRegion="polite">{active + 1} / {tags.length}</Text>
        <View style={styles.toolbarActions}>
          <IconButton label="Удалить текущий ценник" symbol="×" tone="negative" onPress={deleteTag} />
          <IconButton label="Добавить ценник" symbol="+" tone="positive" onPress={addTag} />
        </View>
      </View>
      {loaded && (
        <View style={styles.markersBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.markers} accessibilityLabel="Переход между ценниками">
            {tags.map((tag, index) => {
              const rank = ranks.get(tag.id);
              const tint = rank === 'best' ? color.mint : rank === 'worst' ? color.rose : color.secondary;
              const suffix = rank === 'best' ? ', самый выгодный' : rank === 'worst' ? ', самый невыгодный' : '';
              return (
                <Pressable key={tag.id} accessibilityRole="button" accessibilityLabel={'Ценник ' + (index + 1) + suffix}
                  accessibilityState={{ selected: active === index }} style={styles.markerButton} onPress={() => goToTag(index)}>
                  <View style={[styles.marker, { borderColor: tint }, active === index && styles.markerActive]} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
      {!loaded ? <ActivityIndicator color={color.mint} style={styles.loading} /> : (
        <GestureDetector gesture={vertical}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <GestureDetector gesture={horizontal}>
              <Animated.ScrollView ref={list} horizontal scrollEnabled={false}
                showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.cards}>
                {tags.map((tag, index) => <PriceTag key={tag.id} tag={tag} index={index} rank={ranks.get(tag.id)}
                  width={cardWidth} onChange={change} onReset={resetTag} scrollGestures={scrollGestures} />)}
              </Animated.ScrollView>
            </GestureDetector>
            {tags.length > 1 && <Text style={styles.hint}>{rankDescription}</Text>}
            <Pressable accessibilityRole="button" onPress={() => setUpdateOpen(true)} style={styles.updateLink}>
              <Text style={styles.updateText}>{release ? 'Доступно обновление ' + release.version : 'Обновления · ' + appVersion}</Text>
            </Pressable>
          </ScrollView>
        </GestureDetector>
      )}
      <Modal visible={updateOpen} transparent animationType="none" onRequestClose={() => setUpdateOpen(false)}>
        <SafeAreaView style={styles.modalScrim}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Обновления</Text>
            <Text style={styles.dialogText}>Установлена версия {appVersion}</Text>
            <TextInput value={draftRepo} onChangeText={value => {
              setDraftRepo(value);
              setRelease(null);
              setStatus('');
            }} accessibilityLabel="Репозиторий GitHub" autoCapitalize="none" autoCorrect={false}
              editable={!busy} placeholder="владелец/репозиторий" placeholderTextColor={color.secondary} style={styles.repoInput} />
            <Text style={styles.dialogText} accessibilityLiveRegion="polite">{status || (release ? 'Доступна версия ' + release.version : 'Проверка через GitHub Releases')}</Text>
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" onPress={() => setUpdateOpen(false)} style={styles.dialogButton}>
                <Text style={styles.updateText}>Закрыть</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={release ? install : check}
                style={[styles.dialogButton, styles.add, busy && styles.disabled]}>
                <Text style={styles.dialogButtonText}>{release ? 'Установить' : 'Проверить'}</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <GestureHandlerRootView style={styles.root}><SafeAreaProvider><Comparison /></SafeAreaProvider></GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  safe: { flex: 1, backgroundColor: color.background },
  loading: { marginTop: 64 },
  toolbar: { marginHorizontal: 10, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toolbarActions: { flexDirection: 'row', gap: 6 },
  icon: { width: 48, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, overflow: 'hidden', backgroundColor: color.card },
  iconText: { color: color.text, fontSize: 28, fontWeight: '700', includeFontPadding: false },
  add: { backgroundColor: color.mint }, addText: { color: color.background },
  remove: { backgroundColor: color.worstSurface }, removeText: { color: color.rose },
  position: { color: color.secondary, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  trash: { backgroundColor: '#dce8e2' },
  trashIcon: { alignItems: 'center', gap: 1 },
  trashHandle: { width: 7, height: 3, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color.black },
  trashLid: { width: 20, height: 2, borderRadius: 1, backgroundColor: color.black },
  trashBin: { width: 14, height: 14, borderWidth: 2, borderTopWidth: 0, borderColor: color.black, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  markersBar: { alignItems: 'center', paddingHorizontal: side },
  markers: { paddingHorizontal: 2, alignItems: 'center' },
  markerButton: { width: 30, height: 36, alignItems: 'center', justifyContent: 'center' },
  marker: { width: 15, height: 15, borderRadius: 7.5, borderWidth: 3 },
  markerActive: { width: 19, height: 19, borderRadius: 9.5 },
  cards: { paddingHorizontal: side, gap, paddingVertical: 5, alignItems: 'flex-start' },
  hint: { marginHorizontal: side, marginTop: 8, color: color.secondary, fontSize: 13, lineHeight: 18 },
  updateLink: { alignSelf: 'flex-start', marginHorizontal: side, minHeight: 44, justifyContent: 'center' },
  updateText: { color: color.mint, fontSize: 14, fontWeight: '700' },
  modalScrim: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 22 },
  dialog: { padding: 18, borderRadius: 18, gap: 12, backgroundColor: color.card, borderWidth: 1, borderColor: color.border },
  dialogTitle: { color: color.text, fontSize: 24, fontWeight: '700' },
  dialogText: { color: color.secondary, fontSize: 14, lineHeight: 20 },
  repoInput: { paddingHorizontal: 12, minHeight: 48, borderRadius: 9, backgroundColor: color.field, color: color.text, fontSize: 15 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  dialogButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center' },
  dialogButtonText: { color: color.background, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
