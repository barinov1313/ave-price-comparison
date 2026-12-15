import { requireOptionalNativeModule } from 'expo';
import config from './app.json';

export const appVersion = config.expo.version;
export const defaultRepository = config.expo.extra.releaseRepository;
const updater = requireOptionalNativeModule<{
  install(url: string, checksum: string, size: number): Promise<'permission' | 'installer'>;
}>('AveUpdater');

export type Release = { version: string; url: string; checksum: string; size: number };

export function repositoryName(value: string) {
  const name = value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(name) && !name.split('/').some(part => part === '.' || part === '..') ? name : '';
}

export function newerVersion(tag: string, current: string) {
  const parse = (value: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value)?.slice(1).map(Number);
  const latest = parse(tag);
  const installed = parse(current);
  if (!latest || !installed) return false;
  const index = latest.findIndex((part, i) => part !== installed[i]);
  return index !== -1 && latest[index] > installed[index];
}

function readAsset(asset: unknown, repository: string) {
  if (typeof asset !== 'object' || !asset) return null;
  const value = asset as Record<string, unknown>;
  if (value.name !== 'ave-price-comparison.apk' || typeof value.browser_download_url !== 'string' ||
      typeof value.digest !== 'string' || typeof value.size !== 'number' || value.size < 1) return null;
  const url = new URL(value.browser_download_url);
  const prefix = '/' + repository.toLowerCase() + '/releases/download/';
  const checksum = /^sha256:([a-f0-9]{64})$/i.exec(value.digest)?.[1]?.toLowerCase();
  if (url.origin !== 'https://github.com' || url.username || url.password ||
      !url.pathname.toLowerCase().startsWith(prefix) || !checksum) return null;
  return { url: url.href, checksum, size: value.size };
}

export async function checkUpdates(repository: string): Promise<Release | null> {
  const name = repositoryName(repository);
  if (!name) throw new Error('Введите адрес GitHub в формате владелец/репозиторий.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('https://api.github.com/repos/' + name + '/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' }, signal: controller.signal,
    });
    if (response.status === 404) throw new Error('Публичный репозиторий или релиз пока недоступен.');
    if (!response.ok) throw new Error('GitHub не ответил на проверку обновлений.');
    const release = await response.json();
    if (typeof release.tag_name !== 'string' || !newerVersion(release.tag_name, appVersion)) return null;
    const asset = Array.isArray(release.assets) && release.assets.map((item: unknown) => readAsset(item, name)).find(Boolean);
    if (!asset) throw new Error('В релизе отсутствует APK с контрольной суммой SHA-256.');
    return { version: release.tag_name, ...asset };
  } finally {
    clearTimeout(timeout);
  }
}

export async function installUpdate(release: Release) {
  if (!updater) throw new Error('Для установки обновлений нужна APK-версия приложения.');
  return updater.install(release.url, release.checksum, release.size);
}
