package expo.modules.yomistorage

import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import java.io.File
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Finds the app's own folder on a removable card. Writing there needs no permission.
 * The downloads folder is made here: expo-file-system cannot create paths on a card.
 */
class YomiStorageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("YomiStorage")

    // Taps on the notification's Pause and Resume buttons.
    Events("onDownloadAction")

    OnCreate {
      DownloadNotifier.listener = { action -> sendEvent("onDownloadAction", mapOf("action" to action)) }
    }

    OnDestroy {
      DownloadNotifier.listener = null
    }

    Function("removableVolumes") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.getExternalFilesDirs(null)
        .filterNotNull()
        .filter {
          Environment.isExternalStorageRemovable(it) &&
            Environment.getExternalStorageState(it) == Environment.MEDIA_MOUNTED
        }
        .mapNotNull {
          val downloads = File(it, "r2-downloads")
          if (!downloads.isDirectory && !downloads.mkdirs()) return@mapNotNull null
          mapOf(
            "downloads" to Uri.fromFile(downloads).toString(),
            "free" to it.usableSpace.toDouble()
          )
        }
    }

    // Adds a finished video to the Gallery on the SD card. The system lets an app create
    // its own media there without any permission, and the Gallery then lists it.
    AsyncFunction("addToSdGallery") { fileUri: String, name: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw Exception("Adding to the SD card Gallery needs Android 10 or newer.")
      val volume = MediaStore.getExternalVolumeNames(context)
        .firstOrNull { it != MediaStore.VOLUME_EXTERNAL_PRIMARY }
        ?: throw Exception("The Gallery does not see the SD card.")
      val source = File(Uri.parse(fileUri).path ?: throw Exception("Bad file address."))
      val extension = name.substringAfterLast('.', "").lowercase()
      val values = ContentValues().apply {
        put(MediaStore.Video.Media.DISPLAY_NAME, name)
        put(MediaStore.Video.Media.MIME_TYPE, MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: "video/mp4")
        put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/Yomi")
        put(MediaStore.Video.Media.IS_PENDING, 1)
      }
      val resolver = context.contentResolver
      val item = resolver.insert(MediaStore.Video.Media.getContentUri(volume), values)
        ?: throw Exception("The Gallery refused the file.")
      try {
        val output = resolver.openOutputStream(item) ?: throw Exception("Could not write to the SD card.")
        output.use { out -> source.inputStream().use { input -> input.copyTo(out, 1 shl 20) } }
        val done = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
        resolver.update(item, done, null, null)
      } catch (e: Exception) {
        resolver.delete(item, null, null)
        throw e
      }
      item.toString()
    }

    // Removes a Gallery entry this app made on the SD card.
    Function("removeFromSdGallery") { uri: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      try {
        context.contentResolver.delete(Uri.parse(uri), null, null) > 0
      } catch (e: Exception) {
        false
      }
    }

    // Shows, or updates, the ongoing download notification and keeps the app alive for it.
    Function("showDownload") { title: String, text: String, big: String, percent: Int, paused: Boolean ->
      val context = appContext.reactContext
      if (context != null) {
        if (!DownloadService.running) {
          val intent = Intent(context, DownloadService::class.java)
            .putExtra("title", title).putExtra("text", text).putExtra("big", big).putExtra("percent", percent).putExtra("paused", paused)
          try {
            ContextCompat.startForegroundService(context, intent)
          } catch (e: Exception) {
            // Android refused to start it from the background. The notice below still shows.
          }
        }
        DownloadNotifier.showProgress(context, title, text, big, percent, paused)
      }
      null
    }

    Function("clearDownload") {
      val context = appContext.reactContext
      if (context != null) {
        context.stopService(Intent(context, DownloadService::class.java))
        DownloadNotifier.clearProgress(context)
      }
      null
    }

    // A notice that stays after the download ends.
    Function("showDownloadResult") { tag: String, title: String, text: String ->
      val context = appContext.reactContext
      if (context != null) DownloadNotifier.showResult(context, tag, title, text)
      null
    }

    AsyncFunction("inspectVideo") { uriString: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      VideoInspector.inspect(context, uriString)
    }
  }
}
