package com.vleick.futbollive;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** Utilidades compartidas de los avisos: preferencias, red, alarmas y notificaciones. */
public final class Alerts {
    private Alerts() { }

    static final String BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/";
    static final String BASE_ST = "https://site.api.espn.com/apis/v2/sports/soccer/";
    static final String TV_URL = "https://raw.githubusercontent.com/Vleick/futbol-live/tv-data/tv.json";

    static final String CH_LIVE = "goles";
    static final String CH_PRE = "previa";
    static final String CH_STICKY = "marcador";

    static final String ACTION_CHECK = "com.vleick.futbollive.CHECK";
    static final String ACTION_START = "com.vleick.futbollive.START";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("alerts", Context.MODE_PRIVATE);
    }

    /** Configuración enviada desde la app web: {pre,live,sticky,post,teams:[{id,name,league,comps:[],fav}]} */
    static JSONObject config(Context c) {
        try { return new JSONObject(prefs(c).getString("config", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static List<JSONObject> teams(JSONObject cfg) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray a = cfg.optJSONArray("teams");
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) { JSONObject t = a.optJSONObject(i); if (t != null) out.add(t); }
        return out;
    }

    static Set<String> comps(JSONObject cfg) {
        Set<String> s = new LinkedHashSet<>();
        for (JSONObject t : teams(cfg)) {
            JSONArray cs = t.optJSONArray("comps");
            if (cs != null) for (int i = 0; i < cs.length(); i++) s.add(cs.optString(i));
            else s.add(t.optString("league"));
        }
        s.remove("");
        return s;
    }

    static JSONObject teamById(JSONObject cfg, String id) {
        for (JSONObject t : teams(cfg)) if (id.equals(t.optString("id"))) return t;
        return null;
    }

    static boolean anyEnabled(JSONObject cfg) {
        return !teams(cfg).isEmpty() && (cfg.optBoolean("pre", true) || cfg.optBoolean("live", true)
                || cfg.optBoolean("sticky", true) || cfg.optBoolean("post", true));
    }

    // ---------- red ----------
    static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(12000);
            c.setReadTimeout(15000);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("User-Agent", "FutbolLive/1.0 (Android)");
            int code = c.getResponseCode();
            if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }

    static JSONObject getJson(String url) throws Exception { return new JSONObject(get(url)); }

    static String ymd(long t) {
        SimpleDateFormat f = new SimpleDateFormat("yyyyMMdd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("America/New_York")); // ESPN usa el día de la costa este
        return f.format(new Date(t));
    }

    static long parseDate(String s) {
        if (s == null) return 0;
        String[] fmts = {"yyyy-MM-dd'T'HH:mm'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'", "yyyy-MM-dd'T'HH:mm:ssX"};
        for (String p : fmts) {
            try {
                SimpleDateFormat f = new SimpleDateFormat(p, Locale.US);
                f.setTimeZone(TimeZone.getTimeZone("UTC"));
                return f.parse(s).getTime();
            } catch (Exception ignored) { }
        }
        return 0;
    }

    static String hhmm(long t) {
        return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(t));
    }

    // ---------- alarmas ----------
    static PendingIntent alarmIntent(Context c, String action, int code) {
        Intent i = new Intent(c, AlertReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Alarma exacta (necesaria para poder arrancar el servicio en segundo plano). */
    static void exact(Context c, long at, PendingIntent pi) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        boolean canExact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (canExact && Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.set(AlarmManager.RTC_WAKEUP, at, pi);
    }

    /** Programa la próxima comprobación del calendario. */
    static void scheduleCheck(Context c, long delayMs) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(c, ACTION_CHECK, 1);
        long at = System.currentTimeMillis() + delayMs;
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.set(AlarmManager.RTC_WAKEUP, at, pi);
    }

    static void scheduleStart(Context c, long at) {
        long now = System.currentTimeMillis();
        SharedPreferences p = prefs(c);
        long prev = p.getLong("startAt", 0);
        // si ya hay un arranque programado antes, se respeta
        if (prev > now && prev <= at) return;
        p.edit().putLong("startAt", Math.max(at, now + 3000)).apply();
        exact(c, Math.max(at, now + 3000), alarmIntent(c, ACTION_START, 2));
    }

    // ---------- notificaciones ----------
    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel live = new NotificationChannel(CH_LIVE, "Goles y tarjetas", NotificationManager.IMPORTANCE_HIGH);
        live.setDescription("Goles, rojas, descanso y final de tus equipos");
        NotificationChannel pre = new NotificationChannel(CH_PRE, "Previa y alineaciones", NotificationManager.IMPORTANCE_DEFAULT);
        NotificationChannel sticky = new NotificationChannel(CH_STICKY, "Marcador en directo", NotificationManager.IMPORTANCE_LOW);
        sticky.setShowBadge(false);
        nm.createNotificationChannel(live);
        nm.createNotificationChannel(pre);
        nm.createNotificationChannel(sticky);
    }

    /** Abre la app; si hay partido, directamente en su ficha. */
    static PendingIntent openApp(Context c, String ev, String lg) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int code = 0;
        if (ev != null && lg != null && !ev.isEmpty()) {
            i.putExtra("ev", ev).putExtra("lg", lg).setData(android.net.Uri.parse("futbollive://partido/" + lg + "/" + ev));
            code = ev.hashCode();
        }
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Notification.Builder builder(Context c, String channel, String ev, String lg) {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_ball).setContentIntent(openApp(c, ev, lg)).setColor(0xFF3D7BFF);
        return b;
    }

    static void notify(Context c, int id, String channel, String title, String text, String ev, String lg) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b = builder(c, channel, ev, lg).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(CH_LIVE.equals(channel) ? Notification.PRIORITY_HIGH : Notification.PRIORITY_DEFAULT)
                .setDefaults(CH_STICKY.equals(channel) ? 0 : Notification.DEFAULT_ALL);
        try { nm.notify(id, b.build()); } catch (SecurityException ignored) { }
    }

    // ---------- canales de TV ----------
    private static JSONArray tvCache;
    private static long tvAt;

    static String tvFor(String home, String away, long kickoff) {
        try {
            if (tvCache == null || System.currentTimeMillis() - tvAt > 30 * 60000L) {
                tvCache = getJson(TV_URL).optJSONArray("matches");
                tvAt = System.currentTimeMillis();
            }
            if (tvCache == null) return null;
            Set<String> h = toks(home), a = toks(away);
            for (int i = 0; i < tvCache.length(); i++) {
                JSONObject m = tvCache.getJSONObject(i);
                if (Math.abs(parseDate(m.optString("t")) - kickoff) > 3 * 3600000L) continue;
                if (!overlap(h, toks(m.optString("h"))) || !overlap(a, toks(m.optString("a")))) continue;
                JSONArray ch = m.optJSONArray("ch");
                if (ch == null || ch.length() == 0) return null;
                List<String> names = new ArrayList<>();
                for (int k = 0; k < ch.length() && names.size() < 2; k++)
                    names.add(ch.getJSONObject(k).optString("n").replaceAll("\\s*\\([^)]*\\)", "").trim());
                return android.text.TextUtils.join(" / ", names);
            }
        } catch (Exception ignored) { }
        return null;
    }

    static Set<String> toks(String s) {
        Set<String> out = new HashSet<>();
        String n = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        for (String w : n.split("[^a-z0-9]+")) if (w.length() >= 4 && !w.equals("club") && !w.equals("real")) out.add(w);
        if (out.isEmpty()) for (String w : n.split("[^a-z0-9]+")) if (w.length() >= 2) out.add(w);
        return out;
    }

    static boolean overlap(Set<String> a, Set<String> b) {
        for (String x : a) for (String y : b) if (x.equals(y) || x.startsWith(y) || y.startsWith(x)) return true;
        return false;
    }
}
