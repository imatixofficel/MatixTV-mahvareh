package ir.matix.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var loader: WebViewAssetLoader
    private val host = "appassets.androidplatform.net"
    private val media = Regex("""\.(m3u8|ts|m4s|mp4|aac|m4a|mpd|key|cmfv|cmfa|vtt|webvtt)$""", RegexOption.IGNORE_CASE)

    inner class Native {
        @JavascriptInterface fun exit() { runOnUiThread { finishAffinity() } }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        loader = WebViewAssetLoader.Builder()
            .setDomain(host)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0E0E11"))
        web.layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(web)
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        s.allowFileAccess = false
        s.userAgentString = s.userAgentString + " MatiXTV/1.0 SMART-TV"
        web.addJavascriptInterface(Native(), "MatixNative")
        web.webChromeClient = object : WebChromeClient() {
            override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (u.host == host) return loader.shouldInterceptRequest(u)
                val path = u.path ?: ""
                if (!media.containsMatchIn(path)) return null
                return if (request.method == "OPTIONS") cors(204, "No Content", "text/plain", null, HashMap())
                else if (request.method == "GET") fetchWithCors(request) else null
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.url.host != host
        }
        web.isFocusable = true
        web.requestFocus()
        web.loadUrl("https://$host/assets/www/index.html")
        hideBars()
    }

    // Adds CORS headers to media requests so hls.js can read streams that forget them.
    // It does not touch DRM, tokens or access rules: a stream the server refuses still fails.
    private fun fetchWithCors(r: WebResourceRequest): WebResourceResponse? = try {
        val c = URL(r.url.toString()).openConnection() as HttpURLConnection
        c.connectTimeout = 10000; c.readTimeout = 20000; c.instanceFollowRedirects = true
        r.requestHeaders.forEach { (k, v) -> if (k.equals("Range", true) || k.equals("User-Agent", true)) c.setRequestProperty(k, v) }
        val code = c.responseCode
        if (code in 300..399) null else {
            val ct = c.contentType ?: "application/octet-stream"
            val h = HashMap<String, String>()
            c.getHeaderField("Content-Range")?.let { h["Content-Range"] = it }
            c.getHeaderField("Accept-Ranges")?.let { h["Accept-Ranges"] = it }
            val stream = (if (code >= 400) c.errorStream else c.inputStream) ?: ByteArrayInputStream(ByteArray(0))
            cors(code, c.responseMessage?.takeIf { it.isNotBlank() } ?: "OK", ct.substringBefore(';').trim(),
                Regex("charset=([^;]+)").find(ct)?.groupValues?.get(1), h, stream)
        }
    } catch (e: Exception) { null }

    private fun cors(code: Int, msg: String, mime: String, enc: String?, h: HashMap<String, String>,
                     stream: java.io.InputStream? = null): WebResourceResponse {
        h["Access-Control-Allow-Origin"] = "*"
        h["Access-Control-Allow-Headers"] = "*"
        h["Access-Control-Expose-Headers"] = "*"
        return WebResourceResponse(mime, enc, code, msg, h, stream ?: ByteArrayInputStream(ByteArray(0)))
    }

    private fun js(code: String) = web.evaluateJavascript(code, null)

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_BACK -> { js("window.__matixBack&&window.__matixBack()"); return true }
            KeyEvent.KEYCODE_CHANNEL_UP -> { js("window.__matixZap&&window.__matixZap(1)"); return true }
            KeyEvent.KEYCODE_CHANNEL_DOWN -> { js("window.__matixZap&&window.__matixZap(-1)"); return true }
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun hideBars() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) hideBars() }
    override fun onPause() { super.onPause(); web.onPause(); web.pauseTimers() }
    override fun onResume() { super.onResume(); web.resumeTimers(); web.onResume() }
    override fun onDestroy() { web.destroy(); super.onDestroy() }
}
