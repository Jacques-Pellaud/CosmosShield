package com.cosmos.shield

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Color
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.provider.MediaStore
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.URLConnection
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts

class MainActivity : ComponentActivity() {
    companion object {
        const val EXTRA_GATE = "gate_pkg"
        const val EXTRA_OPEN = "open"
        const val EXTRA_WIDGET_STOP = "widget_stop"
        private const val REQ_FILE = 8
        private const val REQ_COVER = 9
        private const val REQ_EXPORT = 10
        private const val REQ_IMPORT = 11
        private const val HOST = "appassets.androidplatform.net"
    }

    private lateinit var web: WebView
    private lateinit var bridge: NativeBridge
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingCameraFile: File? = null
    private var pendingCameraMediaStore = false
    private var pendingExportText: String? = null

    private val coverLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { r -> handleResult(REQ_COVER, r.resultCode, r.data) }
    private val fileLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { r -> handleResult(REQ_FILE, r.resultCode, r.data) }
    private val exportLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { r -> handleResult(REQ_EXPORT, r.resultCode, r.data) }
    private val importLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { r -> handleResult(REQ_IMPORT, r.resultCode, r.data) }
    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        Reminders.scheduleAll(this)
        if (::web.isInitialized) {
            web.evaluateJavascript("window.__onNativeResume && window.__onNativeResume()", null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        bridge = NativeBridge(this)

        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        web = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            overScrollMode = View.OVER_SCROLL_NEVER
            isLongClickable = false
            setOnLongClickListener { true }
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true       // localStorage : sauvegarde des données de l'app
                allowFileAccess = false
                allowContentAccess = false
                // Pas de textZoom forcé : taille de police système respectée (phase 4).
                setSupportZoom(true)
                builtInZoomControls = false
            }
            webViewClient = AssetClient()
            webChromeClient = DialogChromeClient()
            addJavascriptInterface(bridge, "AndroidBridge")
        }
        // Edge-to-edge (imposé dès targetSdk 35) : le padding des insets
        // va sur un conteneur plein écran, pas sur la WebView. Le header
        // (sticky) et la nav (fixed) se positionnent par rapport au
        // viewport de la WebView : si le padding est sur la WebView, ils
        // passent sous les barres système (bug 1.1). Dans un conteneur
        // paddé, le viewport entier est entre les barres, donc header,
        // nav, modales et toast sont tous au bon endroit.
        val root = android.widget.FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(
                web,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener { v, insets ->
                val bars = insets.getInsets(android.view.WindowInsets.Type.systemBars())
                // Clavier : en edge-to-edge adjustResize ne redimensionne
                // plus, on remonte le bas du conteneur au-dessus de l'IME.
                val ime = insets.getInsets(android.view.WindowInsets.Type.ime())
                v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
                insets
            }
        }
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(function(){return window.__onBack ? window.__onBack() : false})()") { r ->
                    if (r != "true") moveTaskToBack(true)
                }
            }
        })

        readIntent(intent)
        web.loadUrl("https://$HOST/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readIntent(intent)
    }

    private fun readIntent(i: Intent?) {
        if (i == null) return
        i.getStringExtra(EXTRA_GATE)?.let { bridge.pendingGate = it; i.removeExtra(EXTRA_GATE) }
        i.getStringExtra(EXTRA_OPEN)?.let { bridge.pendingOpen = it; i.removeExtra(EXTRA_OPEN) }
        // Bouton « Arrêter » du widget Lecture : on fige la session en
        // attente d'attribution, la page ouvre la modale de choix du livre.
        if (i.getBooleanExtra(EXTRA_WIDGET_STOP, false)) {
            i.removeExtra(EXTRA_WIDGET_STOP)
            Prefs.stopWidgetReading(this)
            ReadingWidget.refreshAll(this)
            bridge.pendingOpen = ReadingWidget.OPEN_PENDING
        }
    }

    override fun onResume() {
        super.onResume()
        Reminders.scheduleAll(this)
        ShieldService.sync(this)
        web.evaluateJavascript("window.__onNativeResume && window.__onNativeResume()", null)
    }


    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private fun handleResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_COVER) {
            val picked = data?.data
            val cameraFile = pendingCameraFile
            val uri: Uri? = when {
                resultCode != RESULT_OK -> null
                picked != null -> picked
                pendingCameraMediaStore -> pendingCameraUri
                cameraFile != null && cameraFile.exists() && cameraFile.length() > 0 -> pendingCameraUri
                else -> null
            }
            if (pendingCameraMediaStore && uri != null && Build.VERSION.SDK_INT >= 29) {
                try {
                    contentResolver.update(
                        uri,
                        ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) },
                        null, null
                    )
                } catch (e: Exception) { /* la lecture reste possible */ }
            }
            pendingCameraUri = null
            pendingCameraFile = null
            pendingCameraMediaStore = false
            val thumbnail = data?.extras?.get("data") as? Bitmap
            if (uri != null) {
                processCover(uri, thumbnail)
            } else if (thumbnail != null) {
                processCover(null, thumbnail)
            } else {
                val detail = if (resultCode == RESULT_OK) {
                    "appareil photo sans image"
                } else {
                    "retour sans photo (code $resultCode)"
                }
                web.evaluateJavascript(
                    "window.__onCoverError && window.__onCoverError('$detail')", null
                )
            }
            return
        }
        if (requestCode == REQ_EXPORT) {
            val text = pendingExportText
            pendingExportText = null
            var ok = false
            if (resultCode == RESULT_OK && data?.data != null && text != null) {
                ok = try {
                    contentResolver.openOutputStream(data.data!!)?.use {
                        it.write(text.toByteArray(Charsets.UTF_8))
                    }
                    true
                } catch (e: Exception) { false }
            }
            web.evaluateJavascript(
                "window.__onExportDone && window.__onExportDone($ok)", null
            )
            return
        }
        if (requestCode == REQ_IMPORT) {
            var text: String? = null
            if (resultCode == RESULT_OK && data?.data != null) {
                text = try {
                    contentResolver.openInputStream(data.data!!)?.use { input ->
                        val bytes = input.readBytes()
                        if (bytes.size > 20 * 1024 * 1024) null
                        else String(bytes, Charsets.UTF_8)
                    }
                } catch (e: Exception) { null }
            }
            if (text != null) {
                val quoted = org.json.JSONObject.quote(text)
                web.evaluateJavascript(
                    "window.__onImportFile && window.__onImportFile($quoted)", null
                )
            } else {
                web.evaluateJavascript(
                    "window.__onImportFile && window.__onImportFile(null)", null
                )
            }
            return
        }
        if (requestCode != REQ_FILE) return
        val callback = fileChooserCallback
        fileChooserCallback = null
        val picked = data?.data
        val cameraFile = pendingCameraFile
        val result: Array<Uri>? = when {
            resultCode != RESULT_OK -> null
            picked != null -> arrayOf(picked)
            cameraFile != null && cameraFile.exists() && cameraFile.length() > 0 ->
                pendingCameraUri?.let { arrayOf(it) }
            else -> null
        }
        pendingCameraUri = null
        pendingCameraFile = null
        callback?.onReceiveValue(result)
    }

    /**
     * Couverture appelée par le pont natif (thread UI), sans sélecteur
     * intermédiaire : Android ne transmet pas le droit d'écriture
     * EXTRA_OUTPUT à travers createChooser, l'app photo annule alors
     * (code 0) dès la prise. Lancement direct, source au choix.
     */
    fun pickCoverImage(fromCamera: Boolean) {
        val intent = if (fromCamera) {
            cameraIntent()
        } else {
            Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "image/*"
                addCategory(Intent.CATEGORY_OPENABLE)
            }
        }
        if (intent == null) {
            web.evaluateJavascript(
                "window.__onCoverError && window.__onCoverError('aucun appareil photo trouvé')", null
            )
            return
        }
        try {
            coverLauncher.launch(intent)
        } catch (e: Exception) {
            pendingCameraUri = null
            pendingCameraFile = null
            pendingCameraMediaStore = false
            web.evaluateJavascript("window.__onCoverError && window.__onCoverError()", null)
        }
    }

    /**
     * Lit la photo, corrige l'orientation EXIF, recadre au format
     * couverture 2:3, réduit à 360x540 JPEG et renvoie une data URL
     * à la page. Fait côté natif car la WebView ne lit pas les URI
     * content:// du sélecteur (allowContentAccess désactivé).
     */
    private fun processCover(uri: Uri?, thumbnail: Bitmap? = null) {
        Thread {
            var errorDetail: String? = null
            val dataUrl = try {
                var bmp: Bitmap? = null
                var orientation = ExifInterface.ORIENTATION_NORMAL
                if (uri != null) {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    contentResolver.openInputStream(uri)?.use {
                        BitmapFactory.decodeStream(it, null, bounds)
                    }
                    var sample = 1
                    while (bounds.outWidth / (sample * 2) >= 720 && bounds.outHeight / (sample * 2) >= 1080) sample *= 2
                    val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                    bmp = contentResolver.openInputStream(uri)?.use {
                        BitmapFactory.decodeStream(it, null, opts)
                    }
                    if (bmp != null) {
                        orientation = contentResolver.openInputStream(uri)?.use {
                            ExifInterface(it).getAttributeInt(
                                ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL
                            )
                        } ?: ExifInterface.ORIENTATION_NORMAL
                    }
                }
                // Secours : miniature renvoyée par l'app photo quand le
                // fichier de destination n'a pas été écrit.
                if (bmp == null) bmp = thumbnail
                if (bmp == null) throw IllegalStateException("image illisible ou absente")
                val degrees = when (orientation) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
                if (degrees != 0f) {
                    val matrix = Matrix().apply { postRotate(degrees) }
                    bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, matrix, true)
                }
                // Recadrage centré 2:3
                val ratio = 2f / 3f
                val cropW: Int
                val cropH: Int
                if (bmp.width.toFloat() / bmp.height > ratio) {
                    cropH = bmp.height
                    cropW = (cropH * ratio).toInt()
                } else {
                    cropW = bmp.width
                    cropH = (cropW / ratio).toInt()
                }
                val cropped = Bitmap.createBitmap(
                    bmp, (bmp.width - cropW) / 2, (bmp.height - cropH) / 2, cropW, cropH
                )
                val scaled = Bitmap.createScaledBitmap(cropped, 360, 540, true)
                val out = ByteArrayOutputStream()
                scaled.compress(Bitmap.CompressFormat.JPEG, 82, out)
                "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            } catch (e: Exception) {
                errorDetail = e.javaClass.simpleName + " " + (e.message ?: "")
                null
            }
            runOnUiThread {
                if (dataUrl != null) {
                    web.evaluateJavascript(
                        "window.__onCoverPicked && window.__onCoverPicked('$dataUrl')", null
                    )
                } else {
                    val detail = (errorDetail ?: "inconnue").replace("'", " ").replace("\n", " ")
                    web.evaluateJavascript(
                        "window.__onCoverError && window.__onCoverError('$detail')", null
                    )
                }
            }
        }.start()
    }

    /**
     * Intent appareil photo pleine taille, sans permission CAMERA :
     * l'app photo système écrit dans notre cache via CoverFileProvider.
     * Retourne null si aucune app photo n'est disponible.
     */
    private fun cameraIntent(): Intent? {
        // Voie fiable : l'app photo écrit dans la galerie système
        // (Pictures/CosmosShield), aucune permission requise dès Android 10.
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "cover_" + System.currentTimeMillis() + ".jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/CosmosShield")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val mediaUri = try {
                contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            } catch (e: Exception) { null }
            if (mediaUri != null) {
                val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                    putExtra(MediaStore.EXTRA_OUTPUT, mediaUri)
                    clipData = ClipData.newRawUri("", mediaUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                }
                val cameraApps = packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
                if (cameraApps.isNotEmpty()) {
                    for (info in cameraApps) {
                        grantUriPermission(
                            info.activityInfo.packageName, mediaUri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        )
                    }
                    pendingCameraUri = mediaUri
                    pendingCameraFile = null
                    pendingCameraMediaStore = true
                    return intent
                }
                contentResolver.delete(mediaUri, null, null)
            }
        }
        pendingCameraMediaStore = false
        val dir = File(cacheDir, "covers").apply { mkdirs() }
        val file = File(dir, "cover_" + System.currentTimeMillis() + ".jpg")
        val uri = Uri.Builder()
            .scheme("content")
            .authority(packageName + ".fileprovider")
            .appendPath("covers")
            .appendPath(file.name)
            .build()
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            clipData = ClipData.newRawUri("", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
        val activities = packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
        if (activities.isEmpty()) return null
        // Le sélecteur ne propage pas toujours les droits : on les accorde
        // explicitement à chaque app photo candidate.
        for (info in activities) {
            grantUriPermission(
                info.activityInfo.packageName, uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        }
        pendingCameraUri = uri
        pendingCameraFile = file
        return intent
    }

    /** Export par fichier via le sélecteur système (CreateDocument). */
    fun exportToFile(name: String, text: String) {
        pendingExportText = text
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_TITLE, name)
        }
        try {
            exportLauncher.launch(intent)
        } catch (e: Exception) {
            pendingExportText = null
            web.evaluateJavascript("window.__onExportDone && window.__onExportDone(false)", null)
        }
    }

    /** Import par fichier via le sélecteur système (OpenDocument). */
    fun importFromFile() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain"))
        }
        try {
            importLauncher.launch(intent)
        } catch (e: Exception) {
            web.evaluateJavascript("window.__onImportFile && window.__onImportFile(null)", null)
        }
    }

    /** Appelé par le pont (thread UI). */
    fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !Prefs.notifAsked(this)
        ) {
            Prefs.setNotifAsked(this)
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            )
        }
    }


    /** Sert les fichiers de assets/www sous https://appassets.androidplatform.net/ (origine stable → localStorage persistant). */
    private inner class AssetClient : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.host != HOST) return empty(403, "Forbidden")   // aucun accès réseau externe
            var path = (url.path ?: "/").removePrefix("/")
            if (path.isEmpty()) path = "index.html"
            // Couvertures en fichiers internes : /covers/<bookId>.jpg
            if (path.startsWith("covers/")) {
                val id = path.removePrefix("covers/").removeSuffix(".jpg")
                val file = Covers.fileFor(this@MainActivity, id)
                return if (file != null && file.exists() && file.length() > 0) {
                    WebResourceResponse(
                        "image/jpeg", null, 200, "OK",
                        mapOf("Cache-Control" to "no-cache"),
                        file.inputStream()
                    )
                } else {
                    empty(404, "Not Found")
                }
            }
            return try {
                val stream = assets.open("www/$path")
                val mime = mimeOf(path)
                WebResourceResponse(mime, if (mime.startsWith("text/") || mime.endsWith("javascript")) "utf-8" else null, stream)
            } catch (e: IOException) {
                empty(404, "Not Found")
            }
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.url.host != HOST

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            super.onPageStarted(view, url, favicon)
        }

        private fun empty(code: Int, reason: String) =
            WebResourceResponse("text/plain", "utf-8", code, reason, emptyMap(), ByteArrayInputStream(ByteArray(0)))

        private fun mimeOf(path: String): String = when {
            path.endsWith(".html") -> "text/html"
            path.endsWith(".css") -> "text/css"
            path.endsWith(".js") -> "application/javascript"
            path.endsWith(".woff2") -> "font/woff2"
            path.endsWith(".json") -> "application/json"
            path.endsWith(".svg") -> "image/svg+xml"
            path.endsWith(".png") -> "image/png"
            else -> URLConnection.guessContentTypeFromName(path) ?: "application/octet-stream"
        }
    }

    /** Sans cela, alert() et confirm() sont ignorés par la WebView. */
    private inner class DialogChromeClient : WebChromeClient() {
        /** Photo de couverture : appareil photo ou galerie, au choix. */
        override fun onShowFileChooser(
            view: WebView,
            callback: ValueCallback<Array<Uri>>,
            params: FileChooserParams
        ): Boolean {
            fileChooserCallback?.onReceiveValue(null)
            fileChooserCallback = callback
            val gallery = Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "image/*"
                addCategory(Intent.CATEGORY_OPENABLE)
            }
            val chooser = Intent.createChooser(gallery, "Photo de couverture")
            cameraIntent()?.let { chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(it)) }
            return try {
                fileLauncher.launch(chooser)
                true
            } catch (e: Exception) {
                fileChooserCallback = null
                pendingCameraUri = null
                pendingCameraFile = null
                false
            }
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setOnCancelListener { result.confirm() }
                .show()
            return true
        }

        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }
    }
}
