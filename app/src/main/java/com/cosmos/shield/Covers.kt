package com.cosmos.shield

import android.content.Context
import android.util.Base64
import java.io.File

/**
 * Couvertures de livres en fichiers internes (phase 2).
 * Avant : base64 dans le JSON localStorage (état lourd, risque de quota).
 * Maintenant : filesDir/covers/<bookId>.jpg, servies à la WebView par
 * MainActivity sous https://appassets.androidplatform.net/covers/<id>.jpg.
 * L'état ne garde que le chemin relatif « covers/<id>.jpg ».
 */
object Covers {
    private val ID_RE = Regex("[A-Za-z0-9_-]{1,64}")
    private const val MAX_BYTES = 3 * 1024 * 1024

    fun dir(c: Context): File = File(c.filesDir, "covers").apply { mkdirs() }

    fun fileFor(c: Context, id: String): File? =
        if (ID_RE.matches(id)) File(dir(c), "$id.jpg") else null

    /** Enregistre une data URL JPEG. Retourne true seulement si le fichier est relu non vide. */
    fun save(c: Context, id: String, dataUrl: String): Boolean {
        val file = fileFor(c, id) ?: return false
        val b64 = dataUrl.substringAfter("base64,", "")
        if (b64.isEmpty() || b64.length > MAX_BYTES * 4 / 3 + 1024) return false
        return try {
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            if (bytes.isEmpty() || bytes.size > MAX_BYTES) return false
            // Écriture atomique-ish : temporaire puis renommage.
            val tmp = File(dir(c), "$id.jpg.tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(file)) {
                tmp.copyTo(file, overwrite = true)
                tmp.delete()
            }
            file.exists() && file.length() == bytes.size.toLong()
        } catch (e: Exception) {
            false
        }
    }

    fun has(c: Context, id: String): Boolean =
        fileFor(c, id)?.let { it.exists() && it.length() > 0 } ?: false

    /** Relit la couverture en data URL (export uniquement). */
    fun readDataUrl(c: Context, id: String): String {
        val file = fileFor(c, id) ?: return ""
        if (!file.exists() || file.length() == 0L || file.length() > MAX_BYTES) return ""
        return try {
            "data:image/jpeg;base64," + Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
        } catch (e: Exception) {
            ""
        }
    }

    fun delete(c: Context, id: String): Boolean =
        fileFor(c, id)?.let { !it.exists() || it.delete() } ?: false

    fun clear(c: Context) {
        dir(c).listFiles()?.forEach { it.delete() }
    }

    fun listIds(c: Context): List<String> =
        dir(c).listFiles()
            ?.filter { it.name.endsWith(".jpg") }
            ?.map { it.name.removeSuffix(".jpg") }
            ?: emptyList()
}
