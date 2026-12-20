# Ave Price Comparison

Начиная с 1.0.11 релизная Android-сборка находится в `lightweight/`. Калькулятор работает офлайн в системном WebView. Предыдущий проект Expo сохранён в репозитории. При обновлении приложение переносит ценники из его локальной базы.

## Сборка APK

Установите JDK 17 или 21, Gradle 8.14.3 и Android SDK 36. Переменные `JAVA_HOME` и `ANDROID_HOME` должны указывать на установленные инструменты. Перед сборкой подпишите релиз тем же ключом с псевдонимом `ave-price`, передав путь к PKCS#12 и пароль через `AVE_KEYSTORE_FILE` и `AVE_SIGNING_PASSWORD`.

```powershell
gradle -p lightweight assembleRelease lintRelease
```

Файл сборки находится в `lightweight/build/outputs/apk/release/AvePriceComparison-release.apk`. HTML калькулятора находится в `lightweight/src/main/assets/index.html`. В рабочей папке с отдельным HTML-демо перед релизом обновите эту копию из корневого `index.html`. Для установки требуется Android 7.0 (API 24) или новее с актуальным Android System WebView.

## Обновления из GitHub

1. Увеличьте `versionName` и `versionCode` в `lightweight/build.gradle`.
2. Соберите APK с прежним идентификатором `com.barinov1313.avepricecomparison` и прежней подписью.
3. Опубликуйте соответствующий тег вида `v1.0.11` и приложите подписанный файл под именем `ave-price-comparison.apk`.

Источник по умолчанию — публичный `barinov1313/ave-price-comparison`. Приложение сверяет размер и SHA-256 APK с GitHub Releases, затем проверяет идентификатор и код пакета. Системный установщик Android проверяет подпись и запрашивает подтверждение.
