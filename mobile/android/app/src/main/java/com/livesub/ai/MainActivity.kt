package com.livesub.ai

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var apiUrl: EditText
    private lateinit var sourceLanguage: Spinner
    private lateinit var targetLanguage: Spinner
    private lateinit var status: TextView

    private val sourceOptions = listOf("Auto detect" to "auto") + LANGUAGES
    private val targetOptions = LANGUAGES

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildScreen()
    }

    private fun buildScreen() {
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(28), dp(24), dp(24))
            setBackgroundColor(0xFFF6F6FA.toInt())
        }

        content.addView(TextView(this).apply {
            text = "LiveSub"
            textSize = 30f
            setTextColor(0xFF20212B.toInt())
        })
        content.addView(TextView(this).apply {
            text = "Live translated subtitles over your other apps"
            textSize = 16f
            setTextColor(0xFF555665.toInt())
            setPadding(0, dp(4), 0, dp(20))
        })

        content.addView(label("Backend API URL"))
        apiUrl = EditText(this).apply {
            setSingleLine(true)
            hint = BuildConfig.DEFAULT_API_URL
            setText(getPreferences(MODE_PRIVATE).getString(API_URL_KEY, BuildConfig.DEFAULT_API_URL))
            inputType = android.text.InputType.TYPE_CLASS_TEXT or
                android.text.InputType.TYPE_TEXT_VARIATION_URI
        }
        content.addView(apiUrl, matchWidth())

        content.addView(label("Spoken language"))
        sourceLanguage = spinner(sourceOptions)
        content.addView(sourceLanguage, matchWidth())

        content.addView(label("Subtitle language"))
        targetLanguage = spinner(targetOptions)
        content.addView(targetLanguage, matchWidth())
        selectTargetLanguage()

        val start = Button(this).apply {
            text = "Start live subtitles"
            setOnClickListener { requestAccessAndStart() }
        }
        content.addView(start, matchWidth().apply { topMargin = dp(20) })

        content.addView(Button(this).apply {
            text = "Stop live subtitles"
            setOnClickListener { stopService(Intent(this@MainActivity, LiveSubtitleService::class.java)) }
        }, matchWidth())

        status = TextView(this).apply {
            text = "Microphone audio is sent in 5-second chunks to your configured backend. " +
                "Allow microphone and display-over-other-apps access to start."
            textSize = 14f
            setTextColor(0xFF555665.toInt())
            setPadding(0, dp(16), 0, 0)
        }
        content.addView(status, matchWidth())

        val scroll = ScrollView(this).apply { addView(content) }
        setContentView(scroll)
    }

    private fun requestAccessAndStart() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_AUDIO)
            return
        }
        startIfOverlayAllowed()
    }

    private fun startIfOverlayAllowed() {
        if (!Settings.canDrawOverlays(this)) {
            status.text = "Enable “Display over other apps”, then return and tap Start."
            startActivityForResult(
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")),
                REQUEST_OVERLAY
            )
            return
        }

        val baseUrl = apiUrl.text.toString().trim().trimEnd('/')
        val validUrl = if (BuildConfig.DEBUG) {
            baseUrl.startsWith("http://") || baseUrl.startsWith("https://")
        } else {
            baseUrl.startsWith("https://")
        }
        if (!validUrl) {
            status.text = if (BuildConfig.DEBUG) {
                "Enter a backend URL starting with http:// or https://."
            } else {
                "The release app requires a secure HTTPS backend URL."
            }
            return
        }
        getPreferences(MODE_PRIVATE).edit().putString(API_URL_KEY, baseUrl).apply()

        val serviceIntent = Intent(this, LiveSubtitleService::class.java).apply {
            action = LiveSubtitleService.ACTION_START
            putExtra(LiveSubtitleService.EXTRA_API_URL, baseUrl)
            putExtra(LiveSubtitleService.EXTRA_SOURCE_LANGUAGE, sourceOptions[sourceLanguage.selectedItemPosition].second)
            putExtra(LiveSubtitleService.EXTRA_TARGET_LANGUAGE, targetOptions[targetLanguage.selectedItemPosition].second)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(serviceIntent)
        else startService(serviceIntent)
        status.text = "Listening through the microphone. Keep the backend running."
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        if (requestCode == REQUEST_AUDIO && results.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            startIfOverlayAllowed()
        } else if (requestCode == REQUEST_AUDIO) {
            status.text = "Microphone permission is required for live subtitles."
        }
    }

    @Deprecated("Use the system settings screen to grant overlay access")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_OVERLAY && Settings.canDrawOverlays(this)) {
            status.text = "Overlay access enabled. Tap Start to begin."
        }
    }

    private fun spinner(options: List<Pair<String, String>>) = Spinner(this).apply {
        adapter = ArrayAdapter(
            this@MainActivity,
            android.R.layout.simple_spinner_item,
            options.map { it.first }
        ).also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        gravity = Gravity.CENTER_VERTICAL
    }

    private fun selectTargetLanguage() {
        val deviceLanguage = java.util.Locale.getDefault().language
        val index = targetOptions.indexOfFirst { it.second == deviceLanguage }
        targetLanguage.setSelection(if (index >= 0) index else targetOptions.indexOfFirst { it.second == "en" })
    }

    private fun label(text: String) = TextView(this).apply {
        this.text = text
        textSize = 14f
        setTextColor(0xFF373846.toInt())
        setPadding(0, dp(12), 0, dp(2))
    }

    private fun matchWidth() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val REQUEST_AUDIO = 10
        private const val REQUEST_OVERLAY = 11
        private const val API_URL_KEY = "api_url"
        private val LANGUAGES = listOf(
            "Kannada" to "kn",
            "Malayalam" to "ml",
            "Tamil" to "ta",
            "English" to "en",
            "Hindi" to "hi",
            "Spanish" to "es",
            "French" to "fr"
        )
    }
}
