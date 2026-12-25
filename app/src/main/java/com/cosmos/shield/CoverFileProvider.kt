package com.cosmos.shield

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException

/**
 * Sert les photos de couverture prises par l'appareil photo système.
 *
 * L'app n'a aucune dépendance AndroidX, donc pas de FileProvider : ce
 * fournisseur minimal expose uniquement des fichiers du cache interne
 * (cacheDir/covers), le temps que la WebView lise la photo et la réduise
 * en miniature stockée localement. Il n'est pas exporté ; l'accès est
 * accordé au cas par cas à l'application appareil photo choisie.
 */
class CoverFileProvider : ContentProvider() {

    override fun onCreate(): Boolean = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val name = uri.lastPathSegment ?: throw FileNotFoundException("Nom manquant")
        // Aucun chemin arbitraire : un simple nom de fichier dans covers/.
        if (name.contains('/') || name.contains('\\') || name.contains("..")) {
            throw FileNotFoundException("Nom refusé")
        }
        val dir = File(context!!.cacheDir, "covers").apply { mkdirs() }
        val file = File(dir, name)
        return if (mode.contains('w')) {
            ParcelFileDescriptor.open(
                file,
                ParcelFileDescriptor.MODE_READ_WRITE or
                    ParcelFileDescriptor.MODE_CREATE or
                    ParcelFileDescriptor.MODE_TRUNCATE
            )
        } else {
            if (!file.exists()) throw FileNotFoundException(name)
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        }
    }

    override fun getType(uri: Uri): String = "image/jpeg"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?,
                       selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?,
                        selectionArgs: Array<out String>?): Int = 0
}
