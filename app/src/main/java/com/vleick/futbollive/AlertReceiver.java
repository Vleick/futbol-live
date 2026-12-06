package com.vleick.futbollive;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * CHECK: mira el calendario de hoy y mañana de los equipos seguidos y programa el arranque del
 *        servicio de directo (65 min antes del partido).
 * START: arranca el servicio de directo (desde una alarma exacta, que Android permite).
 * BOOT:  vuelve a programar todo tras reiniciar el móvil o actualizar la app.
 */
public class AlertReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context ctx, Intent intent) {
        final Context c = ctx.getApplicationContext();
        String action = intent.getAction();
        if (Alerts.ACTION_START.equals(action)) {
            Alerts.prefs(c).edit().remove("startAt").apply();
            startService(c);
            return;
        }
        final PendingResult pr = goAsync();
        new Thread(() -> {
            try { check(c); } catch (Exception ignored) { } finally { pr.finish(); }
        }).start();
    }

    static void startService(Context c) {
        Intent s = new Intent(c, MatchService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(s); else c.startService(s);
        } catch (Exception ignored) {
            // Android no deja arrancarlo ahora: se reintenta con una alarma exacta
            Alerts.scheduleStart(c, System.currentTimeMillis() + 60000);
        }
    }

    /** Se puede llamar desde cualquier hilo que no sea el principal. */
    static void check(Context c) {
        JSONObject cfg = Alerts.config(c);
        if (!Alerts.anyEnabled(cfg)) return;
        Alerts.scheduleCheck(c, 3 * 3600000L);
        long now = System.currentTimeMillis();
        boolean wantsPre = cfg.optBoolean("pre", true) || cfg.optBoolean("sticky", true);
        long best = Long.MAX_VALUE;
        String[] days = {Alerts.ymd(now), Alerts.ymd(now + 86400000L)};
        for (String comp : Alerts.comps(cfg)) {
            for (String day : days) {
                JSONObject sb;
                try { sb = Alerts.getJson(Alerts.BASE + comp + "/scoreboard?dates=" + day); } catch (Exception e) { continue; }
                JSONArray evs = sb.optJSONArray("events");
                if (evs == null) continue;
                for (int i = 0; i < evs.length(); i++) {
                    JSONObject ev = evs.optJSONObject(i);
                    if (ev == null || !involves(cfg, ev)) continue;
                    String state = MatchService.state(ev);
                    long ko = Alerts.parseDate(ev.optString("date"));
                    if ("in".equals(state)) { best = now; continue; }
                    if (!"pre".equals(state) || ko < now - 3 * 3600000L) continue;
                    long at = ko - (wantsPre ? 65 : 3) * 60000L;
                    if (at < best) best = at;
                }
            }
        }
        if (best == Long.MAX_VALUE) return;
        if (best - now < 3 * 3600000L + 600000L) Alerts.scheduleStart(c, best);
        else Alerts.scheduleCheck(c, Math.min(3 * 3600000L, best - now - 3600000L));
    }

    static boolean involves(JSONObject cfg, JSONObject ev) {
        JSONArray comps = ev.optJSONArray("competitions");
        if (comps == null || comps.length() == 0) return false;
        JSONArray cs = comps.optJSONObject(0).optJSONArray("competitors");
        if (cs == null) return false;
        for (int k = 0; k < cs.length(); k++) {
            JSONObject t = cs.optJSONObject(k).optJSONObject("team");
            if (t != null && Alerts.teamById(cfg, t.optString("id")) != null) return true;
        }
        return false;
    }
}
