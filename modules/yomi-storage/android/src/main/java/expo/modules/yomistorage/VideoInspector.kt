package expo.modules.yomistorage

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import java.io.File

/**
 * Reads container, stream, codec and metadata tags from a local video file
 * using Android's header demuxers without decoding frames.
 */
object VideoInspector {
  private fun resolveFilePath(uriString: String): String? {
    if (!uriString.startsWith("file://")) return null
    val raw = uriString.removePrefix("file://")
    if (File(raw).exists()) return raw
    val decoded = Uri.parse(uriString).path
    if (decoded != null && File(decoded).exists()) return decoded
    return null
  }

  private fun intVal(format: MediaFormat, key: String): Int? {
    if (!format.containsKey(key)) return null
    return try {
      format.getInteger(key)
    } catch (_: Exception) {
      try {
        format.getFloat(key).toInt()
      } catch (_: Exception) {
        null
      }
    }
  }

  private fun doubleVal(format: MediaFormat, key: String): Double? {
    if (!format.containsKey(key)) return null
    return try {
      format.getFloat(key).toDouble()
    } catch (_: Exception) {
      try {
        format.getInteger(key).toDouble()
      } catch (_: Exception) {
        null
      }
    }
  }

  private fun longVal(format: MediaFormat, key: String): Long? {
    if (!format.containsKey(key)) return null
    return try {
      format.getLong(key)
    } catch (_: Exception) {
      try {
        format.getInteger(key).toLong()
      } catch (_: Exception) {
        null
      }
    }
  }

  private fun strVal(format: MediaFormat, key: String): String? {
    if (!format.containsKey(key)) return null
    return try {
      format.getString(key)
    } catch (_: Exception) {
      null
    }
  }

  private fun estimateFrameRate(extractor: MediaExtractor, trackIndex: Int): Double? {
    return try {
      extractor.selectTrack(trackIndex)
      val timestamps = ArrayList<Long>(30)
      var count = 0
      while (count < 30) {
        val ts = extractor.sampleTime
        if (ts < 0L) break
        timestamps.add(ts)
        count++
        if (!extractor.advance()) break
      }
      extractor.unselectTrack(trackIndex)
      if (timestamps.size < 10) return null
      timestamps.sort()
      val spanUs = timestamps.last() - timestamps.first()
      if (spanUs <= 0L) return null
      val fps = ((timestamps.size - 1) * 1_000_000.0) / spanUs.toDouble()
      if (fps in 1.0..240.0) fps else null
    } catch (_: Exception) {
      null
    }
  }

  fun inspect(context: Context, uriString: String): Map<String, Any?> {
    val filePath = resolveFilePath(uriString)
    val uri = Uri.parse(uriString)

    var containerMime: String? = null
    var durationMs: Double? = null
    var overallBitrate: Double? = null
    var width: Int? = null
    var height: Int? = null
    var rotation: Int? = null
    var captureFrameRate: Double? = null
    var title: String? = null
    var artist: String? = null
    var album: String? = null
    var genre: String? = null
    var date: String? = null
    var writer: String? = null
    var trackCountMeta: Int? = null
    var bitsPerSample: Int? = null
    var metaColorStandard: Int? = null
    var metaColorTransfer: Int? = null
    var metaColorRange: Int? = null

    val retriever = MediaMetadataRetriever()
    try {
      if (filePath != null) retriever.setDataSource(filePath)
      else retriever.setDataSource(context, uri)

      containerMime = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
      durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()
      overallBitrate = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toDoubleOrNull()
      width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
      height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
      rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()
      captureFrameRate = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CAPTURE_FRAMERATE)?.toDoubleOrNull()
      title = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)
      artist = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)
      album = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)
      genre = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE)
      date = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DATE)
      writer = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_WRITER)
      trackCountMeta = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_NUM_TRACKS)?.toIntOrNull()
      if (Build.VERSION.SDK_INT >= 30) {
        metaColorStandard = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COLOR_STANDARD)?.toIntOrNull()
        metaColorTransfer = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COLOR_TRANSFER)?.toIntOrNull()
        metaColorRange = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COLOR_RANGE)?.toIntOrNull()
      }
      if (Build.VERSION.SDK_INT >= 33) {
        // METADATA_KEY_BITS_PER_SAMPLE = 42
        bitsPerSample = retriever.extractMetadata(42)?.toIntOrNull()
      }
    } catch (_: Exception) {
      // Container metadata is optional when the extractor succeeds (or vice versa).
    } finally {
      try { retriever.release() } catch (_: Exception) {}
    }

    val tracks = mutableListOf<MutableMap<String, Any?>>()
    val missingFpsVideoIndices = mutableListOf<Pair<Int, Int>>()

    val extractor = MediaExtractor()
    try {
      if (filePath != null) extractor.setDataSource(filePath)
      else extractor.setDataSource(context, uri, null)

      val count = extractor.trackCount
      for (i in 0 until count) {
        val format = extractor.getTrackFormat(i)
        val mime = strVal(format, MediaFormat.KEY_MIME) ?: ""
        val track = mutableMapOf<String, Any?>(
          "index" to i,
          "mime" to mime,
          "trackId" to intVal(format, "track-id"),
          "durationUs" to longVal(format, MediaFormat.KEY_DURATION)?.toDouble(),
          "bitrate" to intVal(format, MediaFormat.KEY_BIT_RATE),
          "language" to strVal(format, MediaFormat.KEY_LANGUAGE),
          "isDefault" to (intVal(format, MediaFormat.KEY_IS_DEFAULT) == 1),
          "isForced" to (intVal(format, MediaFormat.KEY_IS_FORCED_SUBTITLE) == 1),
          "isAutoselect" to (intVal(format, MediaFormat.KEY_IS_AUTOSELECT) == 1),
        )
        if (mime.startsWith("video/")) {
          val fps = doubleVal(format, MediaFormat.KEY_FRAME_RATE)
          track["width"] = intVal(format, MediaFormat.KEY_WIDTH)
          track["height"] = intVal(format, MediaFormat.KEY_HEIGHT)
          track["displayWidth"] = intVal(format, "display-width")
          track["displayHeight"] = intVal(format, "display-height")
          track["frameRate"] = fps
          track["rotation"] = intVal(format, MediaFormat.KEY_ROTATION)
          track["profile"] = intVal(format, MediaFormat.KEY_PROFILE)
          track["level"] = intVal(format, MediaFormat.KEY_LEVEL)
          track["colorStandard"] = intVal(format, MediaFormat.KEY_COLOR_STANDARD)
          track["colorTransfer"] = intVal(format, MediaFormat.KEY_COLOR_TRANSFER)
          track["colorRange"] = intVal(format, MediaFormat.KEY_COLOR_RANGE)
          track["hasHdrStaticInfo"] = format.containsKey("hdr-static-info")
          if (fps == null || fps <= 0.0) {
            missingFpsVideoIndices.add(i to tracks.size)
          }
        } else if (mime.startsWith("audio/")) {
          track["channels"] = intVal(format, MediaFormat.KEY_CHANNEL_COUNT)
          track["sampleRate"] = intVal(format, MediaFormat.KEY_SAMPLE_RATE)
          track["profile"] = intVal(format, MediaFormat.KEY_PROFILE)
          track["aacProfile"] = intVal(format, "aac-profile")
          track["pcmEncoding"] = intVal(format, MediaFormat.KEY_PCM_ENCODING)
        }
        tracks.add(track)
      }

      // Only sample packet timestamps for the first video track missing a header frame rate.
      if (missingFpsVideoIndices.isNotEmpty()) {
        val (trackIndex, listPos) = missingFpsVideoIndices.first()
        val estimated = estimateFrameRate(extractor, trackIndex)
        if (estimated != null) {
          tracks[listPos]["frameRate"] = estimated
        }
      }
    } catch (_: Exception) {
      // Unsupported containers fall back to expo-video inspection in JS.
    } finally {
      try { extractor.release() } catch (_: Exception) {}
    }

    return mapOf(
      "containerMime" to containerMime,
      "durationMs" to durationMs,
      "overallBitrate" to overallBitrate,
      "width" to width,
      "height" to height,
      "rotation" to rotation,
      "captureFrameRate" to captureFrameRate,
      "bitsPerSample" to bitsPerSample,
      "colorStandard" to metaColorStandard,
      "colorTransfer" to metaColorTransfer,
      "colorRange" to metaColorRange,
      "trackCount" to (if (tracks.isNotEmpty()) tracks.size else trackCountMeta),
      "title" to title,
      "artist" to artist,
      "album" to album,
      "genre" to genre,
      "date" to date,
      "writer" to writer,
      "tracks" to tracks,
    )
  }
}
