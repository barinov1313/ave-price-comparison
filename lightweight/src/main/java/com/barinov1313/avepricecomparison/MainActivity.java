package com.barinov1313.avepricecomparison;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteException;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.graphics.ColorUtils;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://ave.local/";
    private static final String STORAGE_KEY = "ave-price-comparison-v1";
    private static final int HEADER = Color.rgb(34, 46, 87);
    private static final int PAPER = Color.rgb(12, 15, 23);
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private SharedPreferences preferences;
    private FrameLayout root;
    private View statusBar;
    private WebView web;
    private GitHubUpdates.Release latest;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        preferences = getSharedPreferences("calculator", MODE_PRIVATE);
        migrateExpoState();

        root = new FrameLayout(this);
        root.setBackgroundColor(PAPER);
        statusBar = new View(this);
        statusBar.setBackgroundColor(HEADER);
        root.addView(statusBar, new FrameLayout.LayoutParams(-1, 0));
        web = new WebView(this);
        web.setBackgroundColor(PAPER);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            int top = insets.getSystemWindowInsetTop();
            int bottom = insets.getSystemWindowInsetBottom();
            int left = insets.getSystemWindowInsetLeft();
            int right = insets.getSystemWindowInsetRight();
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = Math.max(bars.bottom, insets.getInsets(WindowInsets.Type.ime()).bottom);
                left = bars.left;
                right = bars.right;
            }
            FrameLayout.LayoutParams calculator = (FrameLayout.LayoutParams) web.getLayoutParams();
            calculator.setMargins(left, top, right, bottom);
            web.setLayoutParams(calculator);
            statusBar.setLayoutParams(new FrameLayout.LayoutParams(-1, top));
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        setContentView(root);
        applyChromeColors(preferences.getInt("theme-top", HEADER), preferences.getInt("theme-bottom", PAPER));
        root.requestApplyInsets();

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.equals(ORIGIN + "fonts/inter.css")) return asset("fonts/inter.css", "text/css");
                if (url.equals(ORIGIN + "android-app/assets/ave-banner.png")) return asset("ave-banner.png", "image/png");
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new CalculatorBridge(), "ReactNativeWebView");
        try {
            String html = GitHubUpdates.readText(getAssets().open("index.html"), 256 * 1024);
            JSONObject initial = new JSONObject().put("version", BuildConfig.VERSION_NAME)
                .put("saved", validatedState(preferences.getString(STORAGE_KEY, "{}")));
            String policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; "
                + "script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src data:; img-src 'self';\">";
            String config = "<script>window.__AVE_APP__=" + initial.toString().replace("<", "\\u003c") + ";</script>";
            web.loadDataWithBaseURL(ORIGIN, html.replace("<head>", "<head>" + policy)
                .replace("</head>", config + "</head>"), "text/html", "UTF-8", null);
        } catch (IOException | JSONException error) {
            TextView message = new TextView(this);
            message.setText("Не удалось открыть встроенный калькулятор.");
            setContentView(message);
        }

        String repository = preferences.getString("repository", GitHubUpdates.DEFAULT_REPOSITORY);
        network.execute(() -> {
            try {
                GitHubUpdates.Release found = GitHubUpdates.check(repository);
                runOnUiThread(() -> {
                    if (repository.equals(preferences.getString("repository", GitHubUpdates.DEFAULT_REPOSITORY))) latest = found;
                });
            } catch (Exception ignored) {
                // Manual checks show any network error in the update dialog.
            }
        });
    }

    private WebResourceResponse asset(String name, String mime) {
        try {
            return new WebResourceResponse(mime, mime.equals("text/css") ? "UTF-8" : null, getAssets().open(name));
        } catch (IOException error) {
            return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
        }
    }

    @SuppressWarnings("deprecation")
    private void applyChromeColors(int top, int bottom) {
        root.setBackgroundColor(bottom);
        statusBar.setBackgroundColor(top);
        web.setBackgroundColor(bottom);
        getWindow().setStatusBarColor(top);
        getWindow().setNavigationBarColor(bottom);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), root);
        controller.setAppearanceLightStatusBars(ColorUtils.calculateLuminance(top) > .3);
        controller.setAppearanceLightNavigationBars(ColorUtils.calculateLuminance(bottom) > .3);
    }

    private void migrateExpoState() {
        if (preferences.contains(STORAGE_KEY)) return;
        File previous = getDatabasePath("RKStorage");
        if (!previous.isFile()) return;
        try (SQLiteDatabase database = SQLiteDatabase.openDatabase(previous.getPath(), null, SQLiteDatabase.OPEN_READONLY);
             Cursor value = database.query("catalystLocalStorage", new String[]{"value"}, "key = ?",
                 new String[]{STORAGE_KEY}, null, null, null)) {
            if (!value.moveToFirst()) return;
            String old = value.getString(0);
            String repository = GitHubUpdates.repositoryName(new JSONObject(old).optString("repository"));
            SharedPreferences.Editor change = preferences.edit().putString(STORAGE_KEY, validatedState(old).toString());
            if (!repository.isEmpty()) change.putString("repository", repository);
            change.apply();
        } catch (SQLiteException | JSONException ignored) {
            // Invalid legacy data leaves the calculator ready to start a new comparison.
        }
    }

    private static JSONObject validatedState(String text) throws JSONException {
        JSONObject state = new JSONObject(text);
        JSONArray incoming = state.optJSONArray("tags");
        JSONArray tags = new JSONArray();
        if (incoming != null) {
            for (int i = 0; i < incoming.length(); i++) {
                JSONObject entry = incoming.optJSONObject(i);
                if (entry == null || !(entry.opt("price") instanceof String)
                    || !(entry.opt("weight") instanceof String) || !(entry.opt("cents") instanceof String)) continue;
                tags.put(new JSONObject()
                    .put("price", entry.getString("price").replaceAll("[^0-9]", ""))
                    .put("weight", entry.getString("weight").replaceAll("[^0-9]", ""))
                    .put("cents", fractionDigits(entry.getString("cents")))
                    .put("weightCents", fractionDigits(entry.optString("weightCents", "00"))));
            }
        }
        return new JSONObject().put("tags", tags)
            .put("active", Math.max(0, Math.min(tags.length() - 1, state.optInt("active"))));
    }

    private static String fractionDigits(String value) {
        String digits = value.replaceAll("[^0-9]", "");
        return digits.substring(0, Math.min(2, digits.length()));
    }

    private final class CalculatorBridge {
        @JavascriptInterface public void postMessage(String data) {
            if ("updates".equals(data)) {
                runOnUiThread(MainActivity.this::showUpdates);
                return;
            }
            if (data != null && data.matches("colors:#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}")) {
                int top = Color.parseColor(data.substring(7, 14));
                int bottom = Color.parseColor(data.substring(15));
                preferences.edit().putInt("theme-top", top).putInt("theme-bottom", bottom).apply();
                runOnUiThread(() -> applyChromeColors(top, bottom));
                return;
            }
            if (data == null || data.length() > 1024 * 1024) return;
            try {
                JSONObject saved = validatedState(data);
                if (saved.getJSONArray("tags").length() > 0) {
                    preferences.edit().putString(STORAGE_KEY, saved.toString()).apply();
                }
            } catch (JSONException ignored) {
                // Ignore messages other than calculator state.
            }
        }
    }

    private void showUpdates() {
        if (isFinishing() || isDestroyed()) return;
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int spacing = (int) (24 * getResources().getDisplayMetrics().density);
        content.setPadding(spacing, spacing / 2, spacing, 0);
        TextView version = new TextView(this);
        version.setText("Установлена версия " + BuildConfig.VERSION_NAME);
        content.addView(version);
        EditText repository = new EditText(this);
        repository.setText(preferences.getString("repository", GitHubUpdates.DEFAULT_REPOSITORY));
        repository.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        repository.setSingleLine(true);
        repository.setHint("владелец/репозиторий");
        repository.setContentDescription("Репозиторий GitHub");
        content.addView(repository);
        content.setFocusableInTouchMode(true);
        content.requestFocus();
        TextView status = new TextView(this);
        status.setText(latest == null ? "Проверка через GitHub Releases" : "Доступна версия " + latest.version);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        content.addView(status);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Обновления").setView(content)
            .setNegativeButton("Закрыть", null).setPositiveButton(latest == null ? "Проверить" : "Установить", null).create();
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            String name = GitHubUpdates.repositoryName(repository.getText().toString());
            if (name.isEmpty()) {
                status.setText("Введите адрес в формате владелец/репозиторий.");
                return;
            }
            GitHubUpdates.Release selected = latest;
            boolean install = selected != null && name.equals(selected.repository);
            if (install && Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                status.setText("Разрешите установку из этого приложения и снова нажмите «Установить».");
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                return;
            }
            preferences.edit().putString("repository", name).apply();
            repository.setEnabled(false);
            button.setEnabled(false);
            status.setText(install ? "Загружаем и проверяем APK…" : "Проверяем GitHub…");
            network.execute(() -> {
                try {
                    if (install) {
                        Intent installer = GitHubUpdates.prepareInstaller(this, selected);
                        runOnUiThread(() -> {
                            if (!dialog.isShowing() || isFinishing()) return;
                            restoreUpdateControls(dialog, repository);
                            try {
                                startActivity(installer);
                                status.setText("Подтвердите обновление в окне Android.");
                            } catch (android.content.ActivityNotFoundException error) {
                                status.setText("На устройстве недоступен установщик Android.");
                            }
                        });
                    } else {
                        GitHubUpdates.Release found = GitHubUpdates.check(name);
                        runOnUiThread(() -> {
                            latest = found;
                            restoreUpdateControls(dialog, repository);
                            status.setText(found == null ? "У вас уже актуальная версия." : "Доступна версия " + found.version);
                        });
                    }
                } catch (Exception error) {
                    runOnUiThread(() -> {
                        restoreUpdateControls(dialog, repository);
                        status.setText(error.getMessage() == null ? "Не удалось выполнить обновление." : error.getMessage());
                    });
                }
            });
        });
        if (latest == null) dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
    }

    private void restoreUpdateControls(AlertDialog dialog, EditText repository) {
        repository.setEnabled(true);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setText(latest == null ? "Проверить" : "Установить");
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("typeof window.closeAveSettings === 'function' && window.closeAveSettings()", closed -> {
            if (!"true".equals(closed) && !isFinishing()) super.onBackPressed();
        });
    }

    @Override protected void onDestroy() {
        network.shutdownNow();
        if (web != null) {
            web.removeJavascriptInterface("ReactNativeWebView");
            if (web.getParent() instanceof android.view.ViewGroup) {
                ((android.view.ViewGroup) web.getParent()).removeView(web);
            }
            web.destroy();
        }
        super.onDestroy();
    }
}
