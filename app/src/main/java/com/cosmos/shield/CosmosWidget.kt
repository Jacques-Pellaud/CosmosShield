package com.cosmos.shield

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject

/** Widget écran d'accueil (phase 5) : lecture du jour, série, habitudes.
 *  Alimenté par le résumé JSON poussé par la page à chaque saveState. */
class CosmosWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { updateOne(c, mgr, it) }
    }

    companion object {
        fun refreshAll(c: Context) {
            val mgr = AppWidgetManager.getInstance(c)
            val ids = mgr.getAppWidgetIds(ComponentName(c, CosmosWidget::class.java))
            ids.forEach { updateOne(c, mgr, it) }
        }

        private fun updateOne(c: Context, mgr: AppWidgetManager, id: Int) {
            val views = RemoteViews(c.packageName, R.layout.widget_cosmos)
            var reading = "Lecture : —"
            var habits = "Habitudes : —"
            try {
                val json = Prefs.widgetSummary(c)
                if (json.isNotEmpty()) {
                    val o = JSONObject(json)
                    reading = "📖 ${o.optInt("todayMin")} / ${o.optInt("goalMin", 15)} min" +
                        "  •  🔥 ${o.optInt("streak")} j"
                    habits = "✅ Habitudes ${o.optInt("habitsDone")} / ${o.optInt("habitsTotal")}"
                }
            } catch (e: Exception) { /* résumé illisible : valeurs par défaut */ }
            views.setTextViewText(R.id.widget_reading, reading)
            views.setTextViewText(R.id.widget_habits, habits)
            val open = Intent(c, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            views.setOnClickPendingIntent(
                R.id.widget_root,
                PendingIntent.getActivity(
                    c, 0, open,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                )
            )
            mgr.updateAppWidget(id, views)
        }
    }
}
