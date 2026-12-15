import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { appVersion, checkUpdates, defaultRepository, installUpdate, repositoryName, type Release } from './updates';

const storageKey = 'ave-price-comparison-v1';
const localOrigin = 'https://ave.local/';
const calculatorAsset = require('./assets/calculator.html');
const bannerAsset = require('./assets/ave-banner.png');
type Tag = { price: string; cents: string; weight: string };
type Saved = { tags: Tag[]; active: number };

function validatedState(value: unknown): Saved {
  if (!value || typeof value !== 'object') return { tags: [], active: 0 };
  const entry = value as { tags?: unknown; active?: unknown };
  const tags = Array.isArray(entry.tags) ? entry.tags.flatMap((tag: unknown) => {
    if (!tag || typeof tag !== 'object') return [];
    const { price, cents, weight } = tag as Partial<Tag>;
    if (typeof price !== 'string' || typeof cents !== 'string' || typeof weight !== 'string') return [];
    return [{
      price: price.replace(/\D/g, ''),
      cents: cents.replace(/\D/g, '').slice(0, 2).padStart(2, '0'),
      weight: weight.replace(/\D/g, ''),
    }];
  }) : [];
  const active = typeof entry.active === 'number' && Number.isSafeInteger(entry.active) ? entry.active : 0;
  return { tags, active };
}

function Calculator() {
  const saved = useRef<Saved>({ tags: [], active: 0 });
  const repositoryRef = useRef(defaultRepository);
  const [document, setDocument] = useState<{ html: string; baseUrl: string }>();
  const [loadError, setLoadError] = useState(false);
  const [repository, setRepository] = useState(defaultRepository);
  const [draftRepo, setDraftRepo] = useState(defaultRepository);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [release, setRelease] = useState<Release | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    async function prepare() {
      const [assets, raw] = await Promise.all([
        Asset.loadAsync([calculatorAsset, bannerAsset]),
        AsyncStorage.getItem(storageKey).catch(() => null),
      ]);
      if (!alive) return;
      if (raw) {
        try {
          const previous = JSON.parse(raw);
          saved.current = validatedState(previous);
          repositoryRef.current = typeof previous.repository === 'string'
            ? repositoryName(previous.repository) || defaultRepository : defaultRepository;
        } catch {
          saved.current = { tags: [], active: 0 };
        }
      }
      const [htmlUri, bannerUri] = assets.map(asset => asset.localUri);
      if (!htmlUri || !bannerUri) throw new Error('Calculator assets unavailable');
      const [html, banner] = await Promise.all([new File(htmlUri).text(), new File(bannerUri).base64()]);
      if (!alive) return;
      const config = JSON.stringify({
        saved: saved.current, version: appVersion, banner: 'data:image/png;base64,' + banner,
      }).replace(/</g, '\\u003c');
      const policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;\">";
      const combined = html.replace('</head>', policy + '<script>window.__AVE_APP__=' + config + ';</script></head>');
      setRepository(repositoryRef.current);
      setDraftRepo(repositoryRef.current);
      setDocument({ html: combined, baseUrl: localOrigin });
    }
    prepare().catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!document) return;
    let alive = true;
    checkUpdates(repository).then(latest => {
      if (alive && latest) setRelease(latest);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [document, repository]);

  function persist() {
    AsyncStorage.setItem(storageKey, JSON.stringify({
      ...saved.current, repository: repositoryRef.current,
    })).catch(() => undefined);
  }

  function pageMessage(event: WebViewMessageEvent) {
    const { data } = event.nativeEvent;
    if (data === 'updates') {
      setUpdateOpen(true);
      return;
    }
    try {
      const state = validatedState(JSON.parse(data));
      if (!state.tags.length) return;
      saved.current = state;
      persist();
    } catch {
      // Ignore messages that do not contain calculator state.
    }
  }

  async function check() {
    const name = repositoryName(draftRepo);
    if (!name) {
      setStatus('Введите адрес в формате владелец/репозиторий.');
      return;
    }
    repositoryRef.current = name;
    persist();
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
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      {document ? (
        <WebView source={document} originWhitelist={['https://ave.local', 'about:blank']}
          onShouldStartLoadWithRequest={request => request.url === localOrigin || request.url === 'https://ave.local' || request.url === 'about:blank'}
          onMessage={pageMessage} allowFileAccess={false} setSupportMultipleWindows={false}
          mixedContentMode="never" overScrollMode="never" style={styles.root} />
      ) : (
        <View style={styles.loading}>
          {loadError ? <Text>Не удалось открыть встроенный калькулятор.</Text> : <ActivityIndicator color="#006987" />}
        </View>
      )}
      <Modal visible={updateOpen} transparent animationType="none" onRequestClose={() => setUpdateOpen(false)}>
        <SafeAreaView style={styles.modalScrim}>
          <View style={styles.dialog}>
            <Text style={styles.title}>Обновления</Text>
            <Text style={styles.text}>Установлена версия {appVersion}</Text>
            <TextInput value={draftRepo} onChangeText={value => {
              setDraftRepo(value);
              setRelease(null);
              setStatus('');
            }} accessibilityLabel="Репозиторий GitHub" autoCapitalize="none" autoCorrect={false}
              editable={!busy} placeholder="владелец/репозиторий" style={styles.repoInput} />
            <Text style={styles.text} accessibilityLiveRegion="polite">
              {status || (release ? 'Доступна версия ' + release.version : 'Проверка через GitHub Releases')}
            </Text>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={() => setUpdateOpen(false)} style={styles.button}>
                <Text style={styles.link}>Закрыть</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={release ? install : check}
                style={[styles.button, styles.primary, busy && styles.disabled]}>
                <Text style={styles.primaryLabel}>{release ? 'Установить' : 'Проверить'}</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Calculator /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  modalScrim: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 22 },
  dialog: { padding: 18, borderRadius: 18, gap: 12, backgroundColor: '#fff' },
  title: { color: '#141414', fontSize: 24, fontWeight: '700' },
  text: { color: '#495764', fontSize: 14, lineHeight: 20 },
  repoInput: { paddingHorizontal: 12, minHeight: 48, borderRadius: 9, backgroundColor: '#eef1f4', color: '#141414', fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center' },
  primary: { backgroundColor: '#006987' },
  primaryLabel: { color: '#fff', fontSize: 14, fontWeight: '700' },
  link: { color: '#006987', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
