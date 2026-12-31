package app.daftar.update

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

class UpdateFileProvider : FileProvider()

@InvokeArg
class InstallArgs {
  lateinit var path: String
}

/** Opens the system installer for an APK that Rust has downloaded and verified. */
@TauriPlugin
class UpdatePlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun install(invoke: Invoke) {
    try {
      val file = File(invoke.parseArgs(InstallArgs::class.java).path).canonicalFile
      val root = File(activity.cacheDir, "updates").canonicalFile
      require(file.parentFile == root && file.extension == "apk") { "Unexpected package path" }

      val result = JSObject()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        !activity.packageManager.canRequestPackageInstalls()
      ) {
        activity.startActivity(
          Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:${activity.packageName}")
          )
        )
        result.put("status", "permission")
      } else {
        val authority = "${activity.packageName}.daftar.update.fileprovider"
        val uri = FileProvider.getUriForFile(activity, authority, file)
        val intent = Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(intent)
        result.put("status", "installer")
      }
      invoke.resolve(result)
    } catch (error: Exception) {
      invoke.reject(error.message ?: "Could not start the installer")
    }
  }
}
