package expo.modules.yomistorage

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

/** System notifications for real download state. */
object DownloadNotifier {
  // Channel settings are immutable after creation. v3 gives existing installs a quiet channel.
  private const val CHANNEL = "yomi_downloads_v3"
  private const val OLD_CHANNEL = "yomi_downloads"
  private const val PREVIOUS_CHANNEL = "yomi_downloads_v2"
  const val ONGOING_ID = 4101
  private const val RESULT_ID = 4200

  /** Set by the module while the app is running; receives "pause" and "resume". */
  @Volatile var listener: ((String) -> Unit)? = null

  // Stable timestamp keeps progress updates in one notification position.
  @Volatile private var startedAt = 0L

  private fun manager(context: Context) =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val notificationManager = manager(context)
    if (notificationManager.getNotificationChannel(CHANNEL) != null) return

    // Retire older app-created channels. Android keeps user preferences for the new channel separate.
    notificationManager.deleteNotificationChannel(OLD_CHANNEL)
    notificationManager.deleteNotificationChannel(PREVIOUS_CHANNEL)

    // Low importance means no heads-up pop-up, sound, vibration, or progress-animation noise.
    val channel = NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Quiet status for active and finished Yomi downloads"
      setSound(null, null)
      enableVibration(false)
      enableLights(false)
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PRIVATE
    }
    notificationManager.createNotificationChannel(channel)
  }

  /**
   * percent below zero means the server has not provided a known total size.
   * In that case the progress bar is omitted rather than showing a fake spinner.
   */
  fun build(
    context: Context,
    title: String,
    text: String,
    big: String,
    percent: Int,
    ongoing: Boolean,
    paused: Boolean = false
  ): Notification {
    ensureChannel(context)
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(
        if (paused) android.R.drawable.ic_media_pause
        else if (ongoing) android.R.drawable.stat_sys_download
        else android.R.drawable.stat_sys_download_done
      )
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(if (big.isEmpty()) text else big))
      .setOnlyAlertOnce(true)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setCategory(if (ongoing) NotificationCompat.CATEGORY_PROGRESS else NotificationCompat.CATEGORY_STATUS)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setPriority(NotificationCompat.PRIORITY_LOW)

    if (ongoing) {
      if (startedAt == 0L) startedAt = System.currentTimeMillis()
      builder.setWhen(startedAt).setShowWhen(false)
      if (percent >= 0) {
        builder.setProgress(100, percent.coerceIn(0, 100), false)
      }
    }

    if (ongoing) {
      val action = if (paused) "resume" else "pause"
      val receiver = Intent(context, DownloadActionReceiver::class.java)
        .setAction("expo.modules.yomistorage.DOWNLOAD_" + action.uppercase())
        .putExtra("action", action)
      builder.addAction(
        0,
        if (paused) "Resume" else "Pause",
        PendingIntent.getBroadcast(context, 1, receiver, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      )
    }

    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launch != null) {
      builder.setContentIntent(
        PendingIntent.getActivity(
          context,
          0,
          launch,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      )
    }
    return builder.build()
  }

  fun showProgress(context: Context, title: String, text: String, big: String, percent: Int, paused: Boolean) {
    manager(context).notify(
      ONGOING_ID,
      build(context, title, text, big, percent, true, paused)
    )
  }

  /** A notification tag keyed by the download URI prevents duplicate terminal notices. */
  fun showResult(context: Context, tag: String, title: String, text: String) {
    manager(context).notify(
      tag,
      RESULT_ID,
      build(context, title, text, text, 100, false)
    )
  }

  fun clearProgress(context: Context) {
    startedAt = 0L
    manager(context).cancel(ONGOING_ID)
  }
}
