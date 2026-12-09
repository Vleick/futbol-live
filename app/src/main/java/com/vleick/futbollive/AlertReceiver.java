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

    /**
     * Se puede llamar desde cualquier hilo que no sea el principal.
     * Con red: descarga los próximos partidos de los equipos seguidos (hasta 2 semanas) y los guarda.
     * Sin red (el móvil en reposo no deja conectarse): usa los guardados. Así la alarma exacta del
     * próximo partido queda puesta con días de antelación y no depende de tener red en ese momento.
     */
    static void check(Context c) {
        JSONObject cfg = Alerts.config(c);
        if (!Alerts.anyEnabled(cfg)) return;
        Alerts.scheduleCheck(c, 3 * 3600000L);
        long now = System.currentTimeMillis();
        boolean wantsPre = cfg.optBoolean("pre", true) || cfg.optBoolean("sticky", true);
        java.util.TreeSet<Long> kos = new java.util.TreeSet<>();
        boolean live = false, online = false;

        // partidos de hoy (para saber si hay alguno en juego ahora mismo)
        for (String comp : Alerts.comps(cfg)) {
            JSONObject sb;
            try { sb = Alerts.getJson(Alerts.BASE + comp + "/scoreboard?dates=" + Alerts.ymd(now)); online = true; } catch (Exception e) { continue; }
            JSONArray evs = sb.optJSONArray("events");
            if (evs == null) continue;
            for (int i = 0; i < evs.length(); i++) {
                JSONObject ev = evs.optJSONObject(i);
                if (ev == null || !involves(cfg, ev)) continue;
                String st = MatchService.state(ev);
                if ("in".equals(st)) live = true;
                else if ("pre".equals(st)) kos.add(Alerts.parseDate(ev.optString("date")));
            }
        }
        // próximos partidos de cada equipo seguido
        if (online) {
            for (JSONObject t : Alerts.teams(cfg)) {
                JSONArray cs = t.optJSONArray("comps");
                if (cs == null) continue;
                for (int k = 0; k < cs.length(); k++) {
                    JSONObject sch;
                    try { sch = Alerts.getJson(Alerts.BASE + cs.optString(k) + "/teams/" + t.optString("id") + "/schedule?fixture=true"); } catch (Exception e) { continue; }
                    JSONArray evs = sch.optJSONArray("events");
                    if (evs == null) continue;
                    for (int i = 0; i < evs.length(); i++) {
                        JSONObject ev = evs.optJSONObject(i);
                        if (ev == null) continue;
                        String st = MatchService.state(ev);
                        if (!st.isEmpty() && !"pre".equals(st)) continue;
                        long ko = Alerts.parseDate(ev.optString("date"));
                        if (ko > now && ko < now + 14 * 86400000L) kos.add(ko);
                    }
                }
            }
            JSONArray save = new JSONArray();
            for (Long k : kos) save.put(k);
            Alerts.prefs(c).edit().putString("kos", save.toString()).putLong("kosAt", now).apply();
        } else {
            try {
                JSONArray saved = new JSONArray(Alerts.prefs(c).getString("kos", "[]"));
                for (int i = 0; i < saved.length(); i++) kos.add(saved.optLong(i));
            } catch (Exception ignored) { }
        }

        if (live) { Alerts.scheduleStart(c, now); return; }
        long lead = (wantsPre ? 65 : 3) * 60000L;
        // con red sabemos el estado real: solo partidos por empezar; sin red, también los que
        // podrían estar jugándose (el servicio lo comprobará y se parará si no)
        long since = online ? now - 10 * 60000L : now - 150 * 60000L;
        for (Long ko : kos) {
            if (ko < since) continue;
            Alerts.scheduleStart(c, ko - lead);           // si ya ha pasado la hora, arranca ahora
            return;
        }
        Alerts.prefs(c).edit().remove("startAt").apply();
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
