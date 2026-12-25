package com.cosmos.shield

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Widget « Cosmos Lecture » : un seul gros bouton.
 * Tap « Lire » démarre une session générique (sans livre) sans ouvrir
 * l'app ; tap « Arrêter » ouvre l'app sur la modale d'attribution
 * (choix du livre lu). État persisté dans Prefs : survit à la
 * fermeture de l'app et au redémarrage.
 */
class ReadingWidget : AppWidgetProvider() {

    override fun onUpdate(c: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { updateOne(c, mgr, it) }
    }

    override fun onReceive(c: Context, intent: Intent) {
        super.onReceive(c, intent)
        if (intent.action == ACTION_START) {
            // Ne jamais démarrer en parallèle : session générique déjà en
            // cours, session en attente d'attribution, ou session de livre
            // active dans l'app (résumé poussé par la page).
            if (Prefs.widgetReadingStartedAt(c) == 0L &&
                Prefs.widgetPendingStart(c) == 0L &&
                appActiveTitle(c).isEmpty()
            ) {
                Prefs.startWidgetReading(c)
            }
            refreshAll(c)
        }
    }

    companion object {
        const val ACTION_START = "com.cosmos.shield.WIDGET_READING_START"
        const val OPEN_READING = "reading"
        const val OPEN_PENDING = "widget-reading-pending"

        fun refreshAll(c: Context) {
            val mgr = AppWidgetManager.getInstance(c)
            val ids = mgr.getAppWidgetIds(ComponentName(c, ReadingWidget::class.java))
            ids.forEach { updateOne(c, mgr, it) }
        }

        /** Titre du livre en session active dans l'app, "" si aucune. */
        private fun appActiveTitle(c: Context): String {
            return try {
                val json = Prefs.widgetSummary(c)
                if (json.isEmpty()) "" else JSONObject(json).optString("activeTitle", "")
            } catch (e: Exception) { "" }
        }

        private fun appActivePaused(c: Context): Boolean {
            return try {
                val json = Prefs.widgetSummary(c)
                json.isNotEmpty() && JSONObject(json).optBoolean("activePaused", false)
            } catch (e: Exception) { false }
        }

        private fun hhmm(ms: Long): String =
            SimpleDateFormat("HH:mm", Locale.FRANCE).format(Date(ms))

        private fun openAppIntent(c: Context, open: String, stop: Boolean): Intent =
            Intent(c, MainActivity::class.java)
                .addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
                .putExtra(MainActivity.EXTRA_OPEN, open)
                .putExtra(MainActivity.EXTRA_WIDGET_STOP, stop)
                // Data unique : l'identité d'un PendingIntent ignore les extras.
                .setData(Uri.parse("cosmos://widget/" + open + "/" + stop))

        private fun updateOne(c: Context, mgr: AppWidgetManager, id: Int) {
            val views = RemoteViews(c.packageName, R.layout.widget_reading)
            val startedAt = Prefs.widgetReadingStartedAt(c)
            val pendingStart = Prefs.widgetPendingStart(c)
            val pendingEnd = Prefs.widgetPendingEnd(c)
            val activeTitle = appActiveTitle(c)

            val status: String
            val sub: String
            val button: String
            val buttonBg: Int
            val pendingIntent: PendingIntent

            when {
                pendingStart > 0L -> {
                    val mins = maxOf(1, Math.round((pendingEnd - pendingStart) / 60000.0).toInt())
                    status = "Session à attribuer"
                    sub = "$mins min • choisis le livre lu"
                    button = "Attribuer"
                    buttonBg = R.drawable.widget_button_bg
                    pendingIntent = PendingIntent.getActivity(
                        c, 11, openAppIntent(c, OPEN_PENDING, false),
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                    )
                }
                startedAt > 0L -> {
                    status = "📖 Lecture en cours"
                    sub = "depuis ${hhmm(startedAt)}"
                    button = "Arrêter"
                    buttonBg = R.drawable.widget_button_stop_bg
                    pendingIntent = PendingIntent.getActivity(
                        c, 12, openAppIntent(c, OPEN_PENDING, true),
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                    )
                }
                activeTitle.isNotEmpty() -> {
                    status = "📖 Lecture en cours"
                    sub = activeTitle + if (appActivePaused(c)) " • en pause" else ""
                    button = "Ouvrir"
                    buttonBg = R.drawable.widget_button_bg
                    pendingIntent = PendingIntent.getActivity(
                        c, 13, openAppIntent(c, OPEN_READING, false),
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                    )
                }
                else -> {
                    status = "Prêt à lire ?"
                    sub = "Un tap, téléphone posé"
                    button = "📖 Lire"
                    buttonBg = R.drawable.widget_button_bg
                    val start = Intent(c, ReadingWidget::class.java)
                        .setAction(ACTION_START)
                        .setData(Uri.parse("cosmos://widget/start"))
                    pendingIntent = PendingIntent.getBroadcast(
                        c, 14, start,
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                    )
                }
            }

            views.setTextViewText(R.id.reading_widget_status, status)
            views.setTextViewText(R.id.reading_widget_sub, sub)
            views.setTextViewText(R.id.reading_widget_button, button)
            views.setInt(R.id.reading_widget_button, "setBackgroundResource", buttonBg)
            views.setOnClickPendingIntent(R.id.reading_widget_button, pendingIntent)
            mgr.updateAppWidget(id, views)
        }
    }
}
