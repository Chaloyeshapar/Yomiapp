package expo.modules.yomistorage

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Receives taps on the Pause and Resume buttons of the download notification. */
class DownloadActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra("action") ?: return
    // Without a running app there is no download to pause or resume.
    DownloadNotifier.listener?.invoke(action)
  }
}
