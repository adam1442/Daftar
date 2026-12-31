// Copy into gen/android/app/src/main/java/app/daftar/workspace/ after `tauri android init`.
package app.daftar.workspace

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class ShareArgs {
  lateinit var path: String
  var mime: String? = null
  lateinit var mode: String
}

/** Shares or views one file from the app cache through the template's FileProvider. */
@TauriPlugin
class SharePlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun share(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(ShareArgs::class.java)
      val file = File(args.path).canonicalFile
      val root = File(activity.cacheDir, "shared").canonicalFile
      require(file.parentFile == root) { "File is outside the share folder" }
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
      val type = args.mime ?: "application/octet-stream"
      val intent = if (args.mode == "view") {
        Intent(Intent.ACTION_VIEW).setDataAndType(uri, type)
      } else {
        Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri)
      }
      intent.clipData = ClipData.newRawUri(file.name, uri)
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      activity.startActivity(Intent.createChooser(intent, file.name))
      invoke.resolve()
    } catch (error: Exception) {
      invoke.reject(error.message ?: "Could not share the file")
    }
  }
}
