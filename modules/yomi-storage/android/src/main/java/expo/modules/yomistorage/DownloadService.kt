package expo.modules.yomistorage

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Keeps the app alive while a download runs, so it carries on when Yomi is left.
 * It only owns the notification; the download itself is done by the app.
 */
class DownloadService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    running = true
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Android requires this call soon after the service is started, whatever happens next.
    val notification = DownloadNotifier.build(
      this,
      intent?.getStringExtra("title") ?: "Downloading",
      intent?.getStringExtra("text") ?: "",
      intent?.getStringExtra("big") ?: "",
      intent?.getIntExtra("percent", -1) ?: -1,
      true,
      intent?.getBooleanExtra("paused", false) ?: false
    )
    try {
      if (Build.VERSION.SDK_INT >= 29) {
        startForeground(DownloadNotifier.ONGOING_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
      } else {
        startForeground(DownloadNotifier.ONGOING_ID, notification)
      }
    } catch (e: Exception) {
      stopSelf()
    }
    return START_NOT_STICKY
  }

  // Android may time-limit data-sync foreground services. Remove the stale ongoing notice
  // immediately; the next genuine download update may start a fresh service instance.
  override fun onTimeout(startId: Int, fgsType: Int) {
    stopForeground(true)
    stopSelf()
  }

  companion object {
    @Volatile
    var running = false
  }
}
