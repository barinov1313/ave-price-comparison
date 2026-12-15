# Ave Price Comparison

Android-приложение на Expo. Интерфейс калькулятора находится в `assets/calculator.html` и загружается из APK в Android WebView. Это копия согласованного `index.html` из рабочего проекта. После изменений демо скопируйте этот файл в `assets/calculator.html` перед сборкой, чтобы жесты и внешний вид совпадали. Ценники сохраняются на устройстве. Сравнение использует точную стоимость за килограмм, а поле результата показывает её с округлением до копеек.

## Сборка APK

Установите Node.js 22, JDK 17 или 21 и Android SDK. Для SDK Expo 54 используются Android 36, Build Tools 36.0.0, NDK 27.1.12297006 и CMake 3.22.1. Переменные `JAVA_HOME` и `ANDROID_HOME` должны указывать на установленные инструменты.

Из этой папки выполните:

```powershell
npm ci
node metro.config.js
npx expo prebuild --platform android --no-install
# Укажите полный путь к PKCS#12 и передайте пароль через переменную среды.
# Файл подписания должен содержать ключ с псевдонимом ave-price.
Set-Location android
.\gradlew.bat :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64'
```

Переменные сборки `AVE_KEYSTORE_FILE` и `AVE_SIGNING_PASSWORD` читаются из окружения. Готовый файл находится в `android/app/build/outputs/apk/release/app-release.apk`.

## Обновления из GitHub

- В `app.json` увеличьте версию `expo.version` и код `expo.android.versionCode`, затем опубликуйте тег такого же вида, как `v1.0.1`.
- Загрузите подписанный APK в GitHub Releases с именем `ave-price-comparison.apk`. Ключ и пароль храните вне Git.
- Каждую версию подписывайте тем же ключом и сохраняйте `com.barinov1313.avepricecomparison` в качестве идентификатора пакета. Приложение проверяет SHA-256, идентификатор пакета и код версии. Установщик Android проверяет совместимость подписи и запрашивает подтверждение установки.
- Источник обновлений по умолчанию — публичный `barinov1313/ave-price-comparison`. Изменить его можно через «Обновления» в приложении.

Проверки исходников: `npx tsc --noEmit` и `npx expo lint`.
