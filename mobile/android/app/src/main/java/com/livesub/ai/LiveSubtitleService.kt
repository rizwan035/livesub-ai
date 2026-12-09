package com.livesub.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

class LiveSubtitleService : Service() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var overlay: View? = null
    private var sourceText: TextView? = null
    private var translationText: TextView? = null
    private var recorder: AudioRecord? = null
    private var captureThread: Thread? = null
    private var translationThread: Thread? = null
    private val audioQueue = ArrayBlockingQueue<ByteArray>(MAX_PENDING_CHUNKS)
    @Volatile private var activeConnection: HttpURLConnection? = null
    @Volatile private var running = false
    private var apiUrl = ""
    private var sourceLanguage = "auto"
    private var targetLanguage = "en"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (running) return START_NOT_STICKY
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
            !Settings.canDrawOverlays(this)
        ) {
            stopSelf()
            return START_NOT_STICKY
        }

        apiUrl = intent?.getStringExtra(EXTRA_API_URL).orEmpty().trimEnd('/')
        sourceLanguage = intent?.getStringExtra(EXTRA_SOURCE_LANGUAGE) ?: "auto"
        targetLanguage = intent?.getStringExtra(EXTRA_TARGET_LANGUAGE) ?: "en"
        if (apiUrl.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        startForegroundCompat()
        showOverlay("Listening…", "Translated subtitles will appear here.")
        running = true
        translationThread = Thread({ translateQueuedAudio() }, "LiveSub-translation").apply { start() }
        captureThread = Thread({ captureAudio() }, "LiveSub-microphone").apply { start() }
        return START_NOT_STICKY
    }

    private fun startForegroundCompat() {
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Live subtitles", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            Notification.Builder(this)
        }
        val notification = builder.setContentTitle("LiveSub is listening")
            .setContentText("Live microphone captions are active")
            .setSmallIcon(R.drawable.ic_stat_subtitles)
            .setContentIntent(openApp)
            .setOngoing(true)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun showOverlay(source: String, translated: String) {
        mainHandler.post {
            if (!Settings.canDrawOverlays(this)) return@post
            if (overlay == null) createOverlay()
            sourceText?.text = source
            translationText?.text = translated
        }
    }

    private fun createOverlay() {
        val manager = getSystemService(WINDOW_SERVICE) as WindowManager
        windowManager = manager

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(10), dp(12), dp(12))
            background = GradientDrawable().apply {
                setColor(0xE8171923.toInt())
                cornerRadius = dp(14).toFloat()
                setStroke(dp(1), 0x665F61FF)
            }
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "LIVESUB  •  LIVE"
            textSize = 11f
            setTextColor(0xFFB7B8FF.toInt())
            setPadding(0, 0, dp(8), 0)
        }
        header.addView(title, LinearLayout.LayoutParams(0, dp(36), 1f))
        header.addView(Button(this).apply {
            text = "×"
            minWidth = dp(44)
            setOnClickListener { stopSelf() }
        }, LinearLayout.LayoutParams(dp(48), dp(40)))
        card.addView(header)

        sourceText = TextView(this).apply {
            textSize = 13f
            setTextColor(0xFFCFD0DA.toInt())
        }
        translationText = TextView(this).apply {
            textSize = 20f
            setTextColor(Color.WHITE)
            setPadding(0, dp(4), 0, 0)
        }
        card.addView(sourceText)
        card.addView(translationText)

        val width = min(resources.displayMetrics.widthPixels - dp(32), dp(720)).coerceAtLeast(dp(280))
        val params = WindowManager.LayoutParams(
            width,
            WindowManager.LayoutParams.WRAP_CONTENT,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            },
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = dp(72)
        }

        var startX = 0f
        var startY = 0f
        var initialX = 0
        var initialY = 0
        title.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = event.rawX
                    startY = event.rawY
                    initialX = params.x
                    initialY = params.y
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - startX).toInt()
                    params.y = initialY - (event.rawY - startY).toInt()
                    manager.updateViewLayout(card, params)
                    true
                }
                else -> false
            }
        }
        overlay = card
        manager.addView(card, params)
    }

    private fun captureAudio() {
        var audioRecord: AudioRecord? = null
        try {
            val chunkBytes = SAMPLE_RATE * BYTES_PER_SAMPLE * CHUNK_SECONDS
            val minimumBuffer = AudioRecord.getMinBufferSize(
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            if (minimumBuffer <= 0) throw IOException("The microphone does not support 16 kHz audio.")
            audioRecord = AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                max(minimumBuffer, chunkBytes)
            )
            if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
                throw IOException("Could not initialize the microphone.")
            }
            recorder = audioRecord
            audioRecord.startRecording()

            val pcm = ByteArray(chunkBytes)
            while (running) {
                var count = 0
                while (count < pcm.size && running) {
                    val read = audioRecord.read(pcm, count, pcm.size - count, AudioRecord.READ_BLOCKING)
                    if (read < 0) throw IOException("Microphone read failed ($read).")
                    count += read
                }
                if (!running || count != pcm.size) break
                if (!audioQueue.offer(pcm.copyOf())) {
                    showOverlay(
                        "Live subtitles paused",
                        "Translation is falling behind. Check the backend/model performance, then restart."
                    )
                    running = false
                    stopSelf()
                    break
                }
            }
        } catch (error: Exception) {
            if (running) showOverlay("Live subtitles stopped", error.message ?: "Microphone error.")
            running = false
            stopSelf()
        } finally {
            audioRecord?.let {
                if (it.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                    try {
                        it.stop()
                    } catch (_: IllegalStateException) {
                    }
                }
                it.release()
            }
            if (recorder === audioRecord) recorder = null
        }
    }

    private fun translateQueuedAudio() {
        while (running) {
            val pcm = try {
                audioQueue.poll(1, TimeUnit.SECONDS)
            } catch (_: InterruptedException) {
                return
            } ?: continue
            if (!running) return
            try {
                val result = translateChunk(toWav(pcm))
                val original = result.optString("source_text")
                val translated = result.optString("translated_text")
                val detected = result.optString("source_language").ifBlank { sourceLanguage }
                showOverlay(
                    if (original.isBlank()) "Listening…" else "${detected.uppercase()}: $original",
                    translated.ifBlank { "…" }
                )
            } catch (error: Exception) {
                if (running) {
                    showOverlay("Translation unavailable", error.message ?: "Check the backend connection.")
                }
            }
        }
    }

    private fun translateChunk(wav: ByteArray): JSONObject {
        val boundary = "LiveSub${UUID.randomUUID().toString().replace("-", "")}"
        val connection = (URL("$apiUrl/api/live/translate").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8_000
            readTimeout = 120_000
            doOutput = true
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        }
        activeConnection = connection

        try {
            DataOutputStream(connection.outputStream).use { output ->
                writeField(output, boundary, "source_language", sourceLanguage)
                writeField(output, boundary, "target_language", targetLanguage)
                output.writeBytes("--$boundary\r\n")
                output.writeBytes("Content-Disposition: form-data; name=\"audio\"; filename=\"live.wav\"\r\n")
                output.writeBytes("Content-Type: audio/wav\r\n\r\n")
                output.write(wav)
                output.writeBytes("\r\n--$boundary--\r\n")
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (status !in 200..299) {
                val detail = try {
                    JSONObject(body).optString("detail").ifBlank { body }
                } catch (_: Exception) {
                    body
                }
                throw IOException("HTTP $status: ${detail.ifBlank { "Backend request failed." }}")
            }
            return JSONObject(body)
        } finally {
            connection.disconnect()
            if (activeConnection === connection) activeConnection = null
        }
    }

    private fun writeField(output: DataOutputStream, boundary: String, name: String, value: String) {
        output.writeBytes("--$boundary\r\n")
        output.writeBytes("Content-Disposition: form-data; name=\"$name\"\r\n\r\n")
        output.writeBytes("$value\r\n")
    }

    private fun toWav(pcm: ByteArray): ByteArray {
        val output = ByteArrayOutputStream(pcm.size + WAV_HEADER_BYTES)
        output.write("RIFF".toByteArray(Charsets.US_ASCII))
        writeIntLe(output, pcm.size + 36)
        output.write("WAVEfmt ".toByteArray(Charsets.US_ASCII))
        writeIntLe(output, 16)
        writeShortLe(output, 1)
        writeShortLe(output, 1)
        writeIntLe(output, SAMPLE_RATE)
        writeIntLe(output, SAMPLE_RATE * BYTES_PER_SAMPLE)
        writeShortLe(output, BYTES_PER_SAMPLE)
        writeShortLe(output, BITS_PER_SAMPLE)
        output.write("data".toByteArray(Charsets.US_ASCII))
        writeIntLe(output, pcm.size)
        output.write(pcm)
        return output.toByteArray()
    }

    private fun writeIntLe(output: ByteArrayOutputStream, value: Int) {
        output.write(value and 0xFF)
        output.write(value shr 8 and 0xFF)
        output.write(value shr 16 and 0xFF)
        output.write(value shr 24 and 0xFF)
    }

    private fun writeShortLe(output: ByteArrayOutputStream, value: Int) {
        output.write(value and 0xFF)
        output.write(value shr 8 and 0xFF)
    }

    override fun onDestroy() {
        running = false
        audioQueue.clear()
        captureThread?.interrupt()
        translationThread?.interrupt()
        activeConnection?.disconnect()
        recorder?.let {
            if (it.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                try {
                    it.stop()
                } catch (_: IllegalStateException) {
                }
            }
        }
        windowManager?.let { manager ->
            overlay?.let {
                try {
                    manager.removeView(it)
                } catch (_: IllegalArgumentException) {
                }
            }
        }
        overlay = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        const val ACTION_START = "com.livesub.ai.START"
        const val ACTION_STOP = "com.livesub.ai.STOP"
        const val EXTRA_API_URL = "api_url"
        const val EXTRA_SOURCE_LANGUAGE = "source_language"
        const val EXTRA_TARGET_LANGUAGE = "target_language"

        private const val CHANNEL_ID = "livesub-live-captions"
        private const val NOTIFICATION_ID = 101
        private const val SAMPLE_RATE = 16_000
        private const val BYTES_PER_SAMPLE = 2
        private const val BITS_PER_SAMPLE = BYTES_PER_SAMPLE * 8
        private const val CHUNK_SECONDS = 5
        private const val WAV_HEADER_BYTES = 44
        private const val MAX_PENDING_CHUNKS = 12
    }
}
