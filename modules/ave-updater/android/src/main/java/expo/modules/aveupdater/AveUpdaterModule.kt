package expo.modules.aveupdater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

class UpdateFileProvider : FileProvider()

class AveUpdaterModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AveUpdater")
    AsyncFunction("install") { address: String, checksum: String, size: Double ->
      install(requireNotNull(appContext.reactContext), address, checksum, size.toLong())
    }
  }

  private fun install(context: Context, address: String, checksum: String, size: Long): String {
    require(checksum.matches(Regex("[0-9a-f]{64}")) && size in 1L..(300L * 1024L * 1024L))
    if (Build.VERSION.SDK_INT >= 26 && !context.packageManager.canRequestPackageInstalls()) {
      context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      return "permission"
    }

    val folder = File(context.cacheDir, "apk-updates").apply { mkdirs() }
    val staged = File.createTempFile("download-", ".apk", folder)
    val apk = File(folder, "$checksum.apk")
    try {
      download(address, staged, checksum, size)
      verifyPackage(context, staged)
      if (apk.exists()) apk.delete()
      check(staged.renameTo(apk)) { "Не удалось сохранить обновление." }
    } finally {
      staged.delete()
    }
    folder.listFiles()?.filter { it != apk }?.forEach { it.delete() }

    val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
    context.startActivity(Intent(Intent.ACTION_VIEW)
      .setDataAndType(uri, "application/vnd.android.package-archive")
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    return "installer"
  }

  private fun openDownload(address: String): HttpURLConnection {
    var url = URL(address)
    repeat(5) {
      require(url.protocol == "https" && url.userInfo == null && (url.port == -1 || url.port == 443))
      require(url.host in setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"))
      val connection = url.openConnection() as HttpURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 15_000
      connection.readTimeout = 30_000
      connection.setRequestProperty("Accept-Encoding", "identity")
      val code = connection.responseCode
      if (code == 200) return connection
      val location = connection.getHeaderField("Location")
      connection.disconnect()
      require(code in setOf(301, 302, 303, 307, 308) && location != null) { "GitHub не выдал файл обновления." }
      url = URL(url, location)
    }
    error("Слишком много перенаправлений при скачивании.")
  }

  private fun download(address: String, file: File, checksum: String, size: Long) {
    val digest = MessageDigest.getInstance("SHA-256")
    val connection = openDownload(address)
    var length = 0L
    try {
      connection.inputStream.use { input ->
        file.outputStream().use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            length += count
            require(length <= size) { "Размер APK отличается от указанного в релизе." }
            digest.update(buffer, 0, count)
            output.write(buffer, 0, count)
          }
        }
      }
    } finally {
      connection.disconnect()
    }
    val actual = digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
    require(length == size && actual == checksum) { "Контрольная сумма APK не совпала." }
  }

  @Suppress("DEPRECATION")
  private fun verifyPackage(context: Context, apk: File) {
    val manager = context.packageManager
    val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    val installed = manager.getPackageInfo(context.packageName, flags)
    val update = requireNotNull(manager.getPackageArchiveInfo(apk.absolutePath, flags)) { "Файл не является APK." }
    require(update.packageName == installed.packageName && versionCode(update) > versionCode(installed)) {
      "APK относится к другому приложению или его версия не новее установленной."
    }
    require(signatures(installed).isNotEmpty() && signatures(installed) == signatures(update)) {
      "Подпись APK не совпадает с установленным приложением."
    }
  }

  @Suppress("DEPRECATION")
  private fun signatures(info: PackageInfo): Set<String> {
    val certificates = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
    return certificates.orEmpty().map { it.toCharsString() }.toSet()
  }

  @Suppress("DEPRECATION")
  private fun versionCode(info: PackageInfo): Long =
    if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
}
