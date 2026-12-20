package com.barinov1313.avepricecomparison;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class GitHubUpdates {
    static final String DEFAULT_REPOSITORY = "barinov1313/ave-price-comparison";
    private static final String APK_NAME = "ave-price-comparison.apk";
    private static final long MAX_APK_BYTES = 300L * 1024 * 1024;
    private static final Pattern VERSION = Pattern.compile("v?([0-9]{1,9})\\.([0-9]{1,9})\\.([0-9]{1,9})");
    private static final Pattern DIGEST = Pattern.compile("sha256:([a-fA-F0-9]{64})");

    static final class Release {
        final String repository, version, checksum;
        final URL url;
        final long size;

        Release(String repository, String version, URL url, String checksum, long size) {
            this.repository = repository;
            this.version = version;
            this.url = url;
            this.checksum = checksum;
            this.size = size;
        }
    }

    static String repositoryName(String input) {
        String name = input.trim().replaceFirst("(?i)^https://github\\.com/", "")
            .replaceFirst("/$", "").replaceFirst("\\.git$", "");
        if (!name.matches("[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")) return "";
        for (String part : name.split("/")) {
            if (part.equals(".") || part.equals("..")) return "";
        }
        return name;
    }

    static Release check(String repository) throws Exception {
        String name = repositoryName(repository);
        if (name.isEmpty()) throw new IOException("Введите адрес GitHub в формате владелец/репозиторий.");
        HttpURLConnection connection = connect(new URL("https://api.github.com/repos/" + name + "/releases/latest"));
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        JSONObject data;
        try {
            int status = connection.getResponseCode();
            if (status == 404) throw new IOException("Публичный репозиторий или релиз пока недоступен.");
            if (status != 200) throw new IOException("GitHub не ответил на проверку обновлений.");
            data = new JSONObject(readText(connection.getInputStream(), 1024 * 1024));
        } finally {
            connection.disconnect();
        }
        String version = data.optString("tag_name");
        if (!newer(version)) return null;
        JSONArray assets = data.optJSONArray("assets");
        if (assets != null) {
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null || !APK_NAME.equals(asset.optString("name"))) continue;
                Matcher digest = DIGEST.matcher(asset.optString("digest"));
                long size = asset.optLong("size");
                if (!digest.matches() || size < 1 || size > MAX_APK_BYTES) continue;
                URL url = new URL(asset.optString("browser_download_url"));
                String prefix = ("/" + name + "/releases/download/").toLowerCase(Locale.ROOT);
                if (secure(url) && url.getHost().equalsIgnoreCase("github.com")
                    && url.getPath().toLowerCase(Locale.ROOT).startsWith(prefix)) {
                    return new Release(name, version, url, digest.group(1).toLowerCase(Locale.ROOT), size);
                }
            }
        }
        throw new IOException("В релизе отсутствует APK с контрольной суммой SHA-256.");
    }

    private static boolean newer(String candidate) {
        Matcher actual = VERSION.matcher(candidate);
        Matcher installed = VERSION.matcher(BuildConfig.VERSION_NAME);
        if (!actual.matches() || !installed.matches()) return false;
        for (int part = 1; part <= 3; part++) {
            int difference = Integer.parseInt(actual.group(part)) - Integer.parseInt(installed.group(part));
            if (difference != 0) return difference > 0;
        }
        return false;
    }

    static Intent prepareInstaller(Context context, Release release) throws Exception {
        File directory = new File(context.getCacheDir(), "apk-updates");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Не удалось создать папку обновлений.");
        File pending = File.createTempFile("update-", ".apk", directory);
        File archive = new File(directory, release.checksum + ".apk");
        try {
            download(release, pending);
            PackageInfo incoming = context.getPackageManager().getPackageArchiveInfo(pending.getPath(), 0);
            if (incoming == null || !context.getPackageName().equals(incoming.packageName)
                || versionCode(incoming) <= BuildConfig.VERSION_CODE) {
                throw new IOException("APK относится к другому приложению или его версия не новее установленной.");
            }
            if ((archive.exists() && !archive.delete()) || !pending.renameTo(archive)) {
                throw new IOException("Не удалось сохранить обновление.");
            }
        } finally {
            pending.delete();
        }
        File[] old = directory.listFiles();
        if (old != null) for (File entry : old) if (!entry.equals(archive)) entry.delete();
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".updates", archive);
        return new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private static void download(Release release, File pending) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpURLConnection connection = openDownload(release.url);
        long length = 0;
        try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(pending)) {
            byte[] buffer = new byte[64 * 1024];
            for (int count; (count = input.read(buffer)) != -1;) {
                length += count;
                if (length > release.size) throw new IOException("Размер APK отличается от указанного в релизе.");
                digest.update(buffer, 0, count);
                output.write(buffer, 0, count);
            }
        } finally {
            connection.disconnect();
        }
        StringBuilder actual = new StringBuilder(64);
        for (byte value : digest.digest()) actual.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        if (length != release.size || !actual.toString().equals(release.checksum)) {
            throw new IOException("Контрольная сумма APK не совпала.");
        }
    }

    private static HttpURLConnection openDownload(URL url) throws IOException {
        for (int hop = 0; hop < 5; hop++) {
            String host = url.getHost().toLowerCase(Locale.ROOT);
            if (!secure(url) || !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com")
                || host.equals("objects.githubusercontent.com"))) throw new IOException("Недопустимый адрес APK.");
            HttpURLConnection connection = connect(url);
            connection.setRequestProperty("Accept-Encoding", "identity");
            try {
                int status = connection.getResponseCode();
                if (status == 200) return connection;
                String location = connection.getHeaderField("Location");
                if ((status != 301 && status != 302 && status != 303 && status != 307 && status != 308) || location == null) {
                    throw new IOException("GitHub не выдал файл обновления.");
                }
                url = new URL(url, location);
            } catch (IOException error) {
                connection.disconnect();
                throw error;
            }
            connection.disconnect();
        }
        throw new IOException("Слишком много перенаправлений при скачивании.");
    }

    private static boolean secure(URL url) {
        return "https".equals(url.getProtocol()) && url.getUserInfo() == null && (url.getPort() == -1 || url.getPort() == 443);
    }

    private static HttpURLConnection connect(URL url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(12_000);
        connection.setReadTimeout(20_000);
        connection.setRequestProperty("User-Agent", "AvePriceComparison/" + BuildConfig.VERSION_NAME);
        return connection;
    }

    static String readText(InputStream source, int limit) throws IOException {
        try (InputStream input = source; ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count = input.read(buffer)) != -1;) {
                if (bytes.size() + count > limit) throw new IOException("Ответ превышает допустимый размер.");
                bytes.write(buffer, 0, count);
            }
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
