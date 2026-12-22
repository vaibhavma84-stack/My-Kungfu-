package com.mykungfu.photo3d

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/**
 * A shell around the page in assets. It serves the page from a made-up https
 * address (fetch and modules do not work from file://), opens the camera and
 * the picture chooser, and writes the finished model out.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var pending: ValueCallback<Array<Uri>>? = null
    private var shot: File? = null

    private val picker =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val taken = shot
            shot = null
            val uri = when {
                result.resultCode != Activity.RESULT_OK -> null
                taken != null -> if (taken.length() > 0) share(taken) else null
                else -> result.data?.data
            }
            pending?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
            pending = null
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.allowFileAccess = false
        web.addJavascriptInterface(Bridge(), "Photo3D")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                asset(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                request.url.host != HOST

            // Usually the phone running out of memory. Unhandled, it closes the app.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                toast("The phone ran out of memory. Close some apps and try again.")
                recreate()
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                pending?.onReceiveValue(null)
                pending = callback
                try {
                    picker.launch(if (params.isCaptureEnabled) cameraIntent() else galleryIntent())
                } catch (e: ActivityNotFoundException) {
                    shot = null
                    pending = null
                    callback.onReceiveValue(null)
                    toast("There is no app on this phone to do that.")
                }
                return true
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("!!(window.onBack && window.onBack())") { used ->
                    if (used != "true") finish()
                }
            }
        })

        web.loadUrl("https://$HOST/index.html")
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    /** Every request is answered here: from assets, or with a refusal. */
    private fun asset(url: Uri): WebResourceResponse? {
        if (url.scheme == "blob" || url.scheme == "data") return null
        val name = url.lastPathSegment ?: "index.html"
        val mime = when (name.substringAfterLast('.')) {
            "html" -> "text/html"
            "js" -> "text/javascript"
            "css" -> "text/css"
            "wasm" -> "application/wasm"
            else -> "application/octet-stream"
        }
        try {
            if (url.host == HOST) {
                val text = mime.startsWith("text/")
                return WebResourceResponse(mime, if (text) "utf-8" else null, assets.open(name))
            }
        } catch (e: IOException) {
            // falls through to the refusal
        }
        return WebResourceResponse(
            "text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0))
        )
    }

    private fun share(file: File): Uri = FileProvider.getUriForFile(this, "$packageName.files", file)

    private fun cameraIntent(): Intent {
        val file = File(emptied("camera"), "photo-${System.currentTimeMillis()}.jpg")
        shot = file
        val uri = share(file)
        return Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            clipData = ClipData.newRawUri(null, uri)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    private fun galleryIntent() = Intent(Intent.ACTION_GET_CONTENT).apply {
        type = "image/*"
        addCategory(Intent.CATEGORY_OPENABLE)
    }

    private fun emptied(name: String) = File(cacheDir, name).apply {
        deleteRecursively()
        mkdirs()
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    /** The page hands a file over in base64 pieces: begin, piece..., finish. */
    inner class Bridge {
        private var file: File? = null

        @JavascriptInterface
        fun begin(name: String): Boolean = try {
            file = File(emptied("out"), File(name).name).apply { createNewFile() }
            true
        } catch (e: IOException) {
            false
        }

        @JavascriptInterface
        fun piece(base64: String): Boolean = try {
            FileOutputStream(file!!, true).use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
            true
        } catch (e: IOException) {
            false
        }

        /** Returns what went wrong, or nothing. */
        @JavascriptInterface
        fun finish(mime: String, share: Boolean): String = try {
            val done = file!!
            if (share) send(done, mime) else save(done)
            ""
        } catch (e: Exception) {
            e.message ?: "unknown error"
        }
    }

    private fun send(file: File, mime: String) {
        val uri = share(file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri(null, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        runOnUiThread { startActivity(Intent.createChooser(intent, null)) }
    }

    private fun save(file: File) {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, file.name)
            // Not the real type: Android renames files whose type and ending it
            // does not know as a pair, and it does not know .stl.
            put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("Downloads is not available")
        try {
            val out = contentResolver.openOutputStream(uri) ?: throw IOException("Downloads is not available")
            out.use { o -> file.inputStream().use { it.copyTo(o) } }
        } catch (e: IOException) {
            contentResolver.delete(uri, null, null)
            throw e
        }
        contentResolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
    }

    companion object {
        /** Reserved by Google for exactly this, so it can never be a real site. */
        private const val HOST = "appassets.androidplatform.net"
    }
}
