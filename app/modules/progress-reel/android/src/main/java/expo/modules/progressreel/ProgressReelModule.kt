package expo.modules.progressreel

import android.graphics.*
import android.media.*
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.math.min

private const val WIDTH = 720
private const val HEIGHT = 1280
private const val RATE = 4

class ProgressReelModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ProgressReel")
    AsyncFunction("encode") { uris: List<String>, dates: List<String>, duration: Int ->
      require(uris.isNotEmpty() && uris.size == dates.size && duration in listOf(500, 1000))
      val context = requireNotNull(appContext.reactContext)
      val root = File(appContext.persistentFilesDirectory, "progress-photos").canonicalPath + File.separator
      val files = uris.map { uri ->
        val file = File(requireNotNull(Uri.parse(uri).path)).canonicalFile
        require(file.path.startsWith(root) && file.isFile)
        file
      }
      require(files.all { it.parent == files.first().parent })
      val output = File.createTempFile("calipartner-", ".mp4", context.cacheDir)
      try {
        encode(files, dates, duration * RATE / 1000, output)
        Uri.fromFile(output).toString()
      } catch (error: Throwable) {
        output.delete()
        throw error
      }
    }
  }

  private fun render(file: File, label: String, pixels: IntArray) {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, options)
    while (maxOf(options.outWidth, options.outHeight) / options.inSampleSize.coerceAtLeast(1) > 2560) {
      options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
    }
    options.inJustDecodeBounds = false
    val photo = requireNotNull(BitmapFactory.decodeFile(file.path, options))
    val exif = ExifInterface(file.path)
    val rotation = when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
      3, 4 -> 180f
      5, 6 -> 90f
      7, 8 -> 270f
      else -> 0f
    }
    val swapped = rotation == 90f || rotation == 270f
    val srcWidth = if (swapped) photo.height else photo.width
    val srcHeight = if (swapped) photo.width else photo.height
    require(srcWidth > 0 && srcHeight > 0)
    val scale = min(WIDTH.toFloat() / srcWidth, HEIGHT.toFloat() / srcHeight)
    val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.BLACK)
    canvas.save()
    canvas.translate(WIDTH / 2f, HEIGHT / 2f)
    canvas.rotate(rotation)
    val flipped = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) in listOf(2, 4, 5, 7)
    canvas.scale(if (flipped) -scale else scale, scale)
    canvas.drawBitmap(photo, -photo.width / 2f, -photo.height / 2f, Paint(Paint.FILTER_BITMAP_FLAG))
    canvas.restore()
    photo.recycle()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = 42f
      textAlign = Paint.Align.CENTER
      typeface = Typeface.DEFAULT_BOLD
      color = Color.argb(195, 0, 0, 0)
    }
    val half = paint.measureText(label) / 2f + 24f
    val x = WIDTH / 2f
    val y = HEIGHT / 2f
    canvas.drawRoundRect(x - half, y - 40f, x + half, y + 40f, 20f, 20f, paint)
    paint.color = Color.WHITE
    canvas.drawText(label, x, y - (paint.ascent() + paint.descent()) / 2f, paint)
    bitmap.getPixels(pixels, 0, WIDTH, 0, 0, WIDTH, HEIGHT)
    bitmap.recycle()
  }

  // Flexible YUV can be planar or interleaved. Honor the encoder's actual strides.
  private fun fill(image: Image, pixels: IntArray) {
    val planes = image.planes
    for (i in 0..2) {
      val plane = planes[i]
      val bytes = plane.buffer
      val step = if (i == 0) 1 else 2
      val stride = plane.pixelStride
      val row = plane.rowStride
      for (y in 0 until HEIGHT step step) {
        var pos = bytes.position() + y / step * row
        for (x in 0 until WIDTH step step) {
          val p = pixels[y * WIDTH + x]
          val r = (p shr 16) and 255
          val g = (p shr 8) and 255
          val b = p and 255
          val value = when (i) {
            0 -> ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
            1 -> ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
            else -> ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
          }
          bytes.put(pos, value.toByte())
          pos += stride
        }
      }
    }
  }

  private fun encode(files: List<File>, labels: List<String>, frames: Int, output: File) {
    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, WIDTH, HEIGHT).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      setInteger(MediaFormat.KEY_BIT_RATE, 3500000)
      setInteger(MediaFormat.KEY_FRAME_RATE, RATE)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    var muxer: MediaMuxer? = null
    var codec: MediaCodec? = null
    var muxerStarted = false
    try {
      muxer = MediaMuxer(output.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      val info = MediaCodec.BufferInfo()
      val pixels = IntArray(WIDTH * HEIGHT)
      var track = -1
      var n = 0
      val total = files.size * frames
      var stalls = 0
      while (true) {
        check(++stalls < 1500)
        val input = if (n <= total) codec.dequeueInputBuffer(10000L) else -1
        if (input >= 0) {
          stalls = 0
          val eos = n == total
          var inputSize = 0
          if (!eos) {
            if (n % frames == 0) render(files[n / frames], labels[n / frames], pixels)
            val inputImage = requireNotNull(codec.getInputImage(input))
            fill(inputImage, pixels)
            inputSize = minOf(
              WIDTH * HEIGHT * 3 / 2,
              codec.getInputBuffer(input)?.capacity() ?: (WIDTH * HEIGHT * 3 / 2)
            )
          }
          codec.queueInputBuffer(input, 0, inputSize,
            n * 1000000L / RATE, if (eos) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
          n++
        }
        val index = codec.dequeueOutputBuffer(info, 10000L)
        if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          if (track == -1) {
            track = muxer.addTrack(codec.outputFormat)
            muxer.start()
            muxerStarted = true
          }
        } else if (index >= 0) {
          stalls = 0
          if (track >= 0 && info.size > 0 && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
            muxer.writeSampleData(track, requireNotNull(codec.getOutputBuffer(index)), info)
          }
          codec.releaseOutputBuffer(index, false)
          if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
        }
      }
      if (muxerStarted) muxer.stop()
    } finally {
      try { codec?.stop() } catch (_: Throwable) {}
      try { codec?.release() } catch (_: Throwable) {}
      try { muxer?.release() } catch (_: Throwable) {}
    }
  }
}
