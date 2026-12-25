package com.cosmos.shield

import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Tuile Quick Settings (phase 5) : pause du bouclier 1 h / réactivation.
 *  État actif = bouclier en marche, inactif = en pause (échéance en sous-titre). */
class ShieldTileService : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        refresh()
    }

    override fun onClick() {
        super.onClick()
        if (Prefs.shieldPaused(this)) {
            Prefs.setShieldPauseUntil(this, 0)
        } else {
            Prefs.setShieldPauseUntil(this, System.currentTimeMillis() + 3600_000)
        }
        refresh()
    }

    private fun refresh() {
        val tile = qsTile ?: return
        val paused = Prefs.shieldPaused(this)
        tile.state = if (paused) Tile.STATE_INACTIVE else Tile.STATE_ACTIVE
        tile.label = "Bouclier"
        if (Build.VERSION.SDK_INT >= 29) {
            tile.subtitle = if (paused) {
                val until = Prefs.shieldPauseUntil(this)
                val fmt = java.text.SimpleDateFormat("HH:mm", java.util.Locale.FRANCE)
                "Pause → " + fmt.format(java.util.Date(until))
            } else "Actif"
        }
        tile.icon = Icon.createWithResource(this, R.drawable.ic_stat_cosmos)
        tile.updateTile()
    }
}
