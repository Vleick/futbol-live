package com.vleick.futbollive;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Servicio en primer plano que funciona solo mientras hay partido de tus equipos (desde 65 min antes
 * hasta el final). Consulta el marcador cada 40 s y avisa de previa, alineación, goles, rojas,
 * descanso y final, y mantiene una notificación fija con el marcador.
 */
public class MatchService extends Service {

    static final int STICKY_ID = 4242;
    private ScheduledExecutorService ex;
    private long started;
    private final Map<String, Long> lineupAt = new HashMap<>();

    @Override
    public void onCreate() {
        super.onCreate();
        Alerts.channels(this);
        started = System.currentTimeMillis();
        foreground(sticky("Fútbol Live", "Siguiendo tus partidos…", null));
        ex = Executors.newSingleThreadScheduledExecutor();
        ex.execute(this::loop);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        foreground(sticky("Fútbol Live", "Siguiendo tus partidos…", null));
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (ex != null) ex.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private void foreground(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(STICKY_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            else startForeground(STICKY_ID, n);
        } catch (Exception e) {
            stopSelf();
        }
    }

    private void loop() {
        long delay;
        try { delay = poll(); } catch (Exception e) { delay = 60000; }
        if (delay < 0 || System.currentTimeMillis() - started > 5 * 3600000L) {
            try { AlertReceiver.check(getApplicationContext()); } catch (Exception ignored) { }
            if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return;
        }
        try { ex.schedule(this::loop, delay, TimeUnit.MILLISECONDS); } catch (Exception ignored) { }
    }

    // ---------- lectura de datos ----------
    static JSONObject status(JSONObject ev) {
        JSONObject st = ev.optJSONObject("status");
        if (st == null) {
            JSONArray cs = ev.optJSONArray("competitions");
            if (cs != null && cs.length() > 0) st = cs.optJSONObject(0).optJSONObject("status");
        }
        return st == null ? new JSONObject() : st;
    }

    static String state(JSONObject ev) {
        JSONObject t = status(ev).optJSONObject("type");
        return t == null ? "" : t.optString("state");
    }

    static JSONObject comp0(JSONObject ev) {
        JSONArray cs = ev.optJSONArray("competitions");
        return cs != null && cs.length() > 0 ? cs.optJSONObject(0) : new JSONObject();
    }

    static JSONObject side(JSONObject ev, String homeAway) {
        JSONArray cs = comp0(ev).optJSONArray("competitors");
        if (cs != null) for (int i = 0; i < cs.length(); i++) {
            JSONObject c = cs.optJSONObject(i);
            if (homeAway.equals(c.optString("homeAway"))) return c;
        }
        return new JSONObject();
    }

    static String tname(JSONObject competitor) {
        JSONObject t = competitor.optJSONObject("team");
        if (t == null) return "";
        String s = t.optString("shortDisplayName");
        return s.isEmpty() ? t.optString("displayName") : s;
    }

    static String tid(JSONObject competitor) {
        JSONObject t = competitor.optJSONObject("team");
        return t == null ? "" : t.optString("id");
    }

    static String score(JSONObject competitor) {
        Object s = competitor.opt("score");
        if (s instanceof JSONObject) return ((JSONObject) s).optString("displayValue", "0");
        return s == null ? "0" : String.valueOf(s);
    }

    /** ESPN a veces añade el gol a la lista antes que al marcador: se usa el mayor de los dos. */
    static String liveScore(JSONObject ev, JSONObject competitor) {
        int s;
        try { s = Integer.parseInt(score(competitor).trim()); } catch (Exception e) { return score(competitor); }
        String id = tid(competitor);
        int goals = 0;
        JSONArray det = comp0(ev).optJSONArray("details");
        if (det != null) for (int i = 0; i < det.length(); i++) {
            JSONObject d = det.optJSONObject(i);
            if (d == null || !d.optBoolean("scoringPlay") || d.optBoolean("ownGoal") || d.optBoolean("shootout")) continue;
            JSONObject t = d.optJSONObject("team");
            if (t != null && id.equals(t.optString("id"))) goals++;
        }
        return String.valueOf(Math.max(s, goals));
    }

    private String line(JSONObject ev) {
        JSONObject h = side(ev, "home"), a = side(ev, "away");
        return tname(h) + " " + liveScore(ev, h) + "-" + liveScore(ev, a) + " " + tname(a);
    }

    // ---------- bucle principal ----------
    private long poll() throws Exception {
        Context c = getApplicationContext();
        JSONObject cfg = Alerts.config(c);
        if (!Alerts.anyEnabled(cfg)) return -1;
        boolean pre = cfg.optBoolean("pre", true), live = cfg.optBoolean("live", true),
                stickyOn = cfg.optBoolean("sticky", true), post = cfg.optBoolean("post", true);
        long now = System.currentTimeMillis();
        String day = Alerts.ymd(now);

        List<String> lines = new ArrayList<>();
        String firstEv = null, firstLg = null; boolean firstIsLive = false;
        boolean anyLive = false, keep = false;
        long nextKo = Long.MAX_VALUE;

        for (String comp : Alerts.comps(cfg)) {
            JSONObject sb;
            try { sb = Alerts.getJson(Alerts.BASE + comp + "/scoreboard?dates=" + day + "&_=" + (now / 10000)); } catch (Exception e) { keep = true; continue; }
            String compName = "";
            JSONArray lg = sb.optJSONArray("leagues");
            if (lg != null && lg.length() > 0) compName = lg.optJSONObject(0).optString("name");
            JSONArray evs = sb.optJSONArray("events");
            if (evs == null) continue;
            for (int i = 0; i < evs.length(); i++) {
                JSONObject ev = evs.optJSONObject(i);
                if (ev == null) continue;
                JSONObject h = side(ev, "home"), a = side(ev, "away");
                JSONObject th = Alerts.teamById(cfg, tid(h)), ta = Alerts.teamById(cfg, tid(a));
                if (th == null && ta == null) continue;
                boolean fav = (th != null && th.optBoolean("fav")) || (ta != null && ta.optBoolean("fav"));
                String st = state(ev);
                long ko = Alerts.parseDate(ev.optString("date"));
                String id = ev.optString("id");
                SharedPreferences sp = Alerts.prefs(c);
                JSONObject mem;
                try { mem = new JSONObject(sp.getString("ev_" + id, "{}")); } catch (Exception e) { mem = new JSONObject(); }
                boolean changed = false;
                int nid = Math.abs(id.hashCode() % 100000) * 10;

                if ("pre".equals(st)) {
                    if (ko - now > 70 * 60000L) continue;
                    keep = true;
                    nextKo = Math.min(nextKo, ko);
                    String vs = tname(h) + " – " + tname(a);
                    lines.add(vs + " · " + Alerts.hhmm(ko));
                    if (firstEv == null || (fav && !firstIsLive)) { firstEv = id; firstLg = comp; }
                    if (fav && pre && !mem.optBoolean("pre")) {
                        String tv = Alerts.tvFor(tname(h), tname(a), ko);
                        Alerts.notify(c, nid + 1, Alerts.CH_PRE, "⚽ Hoy juega: " + vs,
                                "A las " + Alerts.hhmm(ko) + (compName.isEmpty() ? "" : " · " + compName) + (tv != null ? "\n📺 " + tv : ""), id, comp);
                        mem.put("pre", true); changed = true;
                    }
                    if (pre && !mem.optBoolean("lineup")) {
                        Long last = lineupAt.get(id);
                        if (last == null || now - last > 3 * 60000L) {
                            lineupAt.put(id, now);
                            String lu = lineup(comp, id, cfg);
                            if (lu != null) {
                                Alerts.notify(c, nid + 2, Alerts.CH_PRE, "📋 " + lu.substring(0, lu.indexOf('\n')), lu.substring(lu.indexOf('\n') + 1), id, comp);
                                mem.put("lineup", true); changed = true;
                            }
                        }
                    }
                    if (!mem.optBoolean("init")) { mem.put("init", true); changed = true; }
                } else if ("in".equals(st)) {
                    keep = true; anyLive = true;
                    JSONObject stt = status(ev);
                    String clock = stt.optString("displayClock", "");
                    JSONObject type = stt.optJSONObject("type");
                    String tname = type == null ? "" : type.optString("name");
                    boolean half = "STATUS_HALFTIME".equals(tname);
                    lines.add("🔴 " + line(ev) + " · " + (half ? "Descanso" : clock));
                    if (!firstIsLive || fav) { firstEv = id; firstLg = comp; firstIsLive = true; }
                    JSONArray seen = mem.optJSONArray("seen");
                    if (seen == null) seen = new JSONArray();
                    boolean firstLook = !mem.optBoolean("init");
                    JSONArray det = comp0(ev).optJSONArray("details");
                    if (det != null) for (int k = 0; k < det.length(); k++) {
                        JSONObject d = det.optJSONObject(k);
                        if (d == null) continue;
                        String key = detailKey(d);
                        if (contains(seen, key)) continue;
                        seen.put(key); changed = true;
                        if (firstLook || !live) continue;
                        String txt = d.optJSONObject("type") != null ? d.optJSONObject("type").optString("text").toLowerCase(Locale.ROOT) : "";
                        String who = athletes(d);
                        String min = d.optJSONObject("clock") != null ? d.optJSONObject("clock").optString("displayValue") : "";
                        String teamId = d.optJSONObject("team") != null ? d.optJSONObject("team").optString("id") : "";
                        String teamName = teamId.equals(tid(h)) ? tname(h) : teamId.equals(tid(a)) ? tname(a) : "";
                        boolean goal = d.optBoolean("scoringPlay") || txt.contains("goal");
                        boolean red = d.optBoolean("redCard") || txt.contains("red card");
                        if (goal) {
                            String extra = d.optBoolean("ownGoal") || txt.contains("own") ? " (p.p.)" : (d.optBoolean("penaltyKick") || txt.contains("penalty")) ? " (pen.)" : "";
                            Alerts.notify(c, nid + 3 + (k % 5), Alerts.CH_LIVE, "⚽ ¡GOL" + (teamName.isEmpty() ? "" : " del " + teamName) + "!",
                                    (who.isEmpty() ? "" : who + extra + " " + min + "\n") + line(ev), id, comp);
                        } else if (red && fav) {
                            Alerts.notify(c, nid + 8, Alerts.CH_LIVE, "🟥 Roja" + (teamName.isEmpty() ? "" : " (" + teamName + ")"),
                                    (who.isEmpty() ? "" : who + " " + min + "\n") + line(ev), id, comp);
                        }
                    }
                    mem.put("seen", seen);
                    if (!mem.optBoolean("init")) { mem.put("init", true); changed = true; }
                    if (half && !mem.optBoolean("ht")) {
                        if (fav && live && !firstLook) Alerts.notify(c, nid + 9, Alerts.CH_LIVE, "⏸️ Descanso", line(ev), id, comp);
                        mem.put("ht", true); changed = true;
                    }
                } else if ("post".equals(st)) {
                    JSONObject type = status(ev).optJSONObject("type");
                    boolean completed = type != null && type.optBoolean("completed");
                    if (mem.optBoolean("init") && !mem.optBoolean("ft") && completed) {
                        String body = line(ev);
                        if (fav && post) {
                            String pos = position(comp, cfg, h, a);
                            if (pos != null) body += "\n" + pos;
                        }
                        if ((fav && (live || post)) || (!fav && (live || post))) {
                            Alerts.notify(c, nid + 9, Alerts.CH_LIVE, "🏁 Final" + (compName.isEmpty() ? "" : " · " + compName), body, id, comp);
                        }
                        mem.put("ft", true); changed = true;
                    }
                }
                if (changed) sp.edit().putString("ev_" + id, mem.toString()).apply();
            }
        }

        if (!keep) return -1;
        stickyEv = firstEv; stickyLg = firstLg;
        String title = anyLive ? "🔴 En directo" : "Hoy juegan tus equipos";
        if (stickyOn && !lines.isEmpty()) foreground(sticky(title, lines.get(0), lines));
        else foreground(sticky("Fútbol Live", "Avisos de partido activos", null));
        if (anyLive) return 20000;
        long untilKo = nextKo - System.currentTimeMillis();
        return Math.max(30000, Math.min(120000, untilKo));
    }

    private String stickyEv, stickyLg;

    private Notification sticky(String title, String text, List<String> lines) {
        Notification.Builder b = Alerts.builder(this, Alerts.CH_STICKY, stickyEv, stickyLg)
                .setContentTitle(title).setContentText(text).setOngoing(true).setOnlyAlertOnce(true)
                .setShowWhen(false);
        if (lines != null && lines.size() > 1) {
            Notification.InboxStyle s = new Notification.InboxStyle();
            for (String l : lines) s.addLine(l);
            b.setStyle(s);
        }
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        return b.build();
    }

    static String detailKey(JSONObject d) {
        String t = d.optJSONObject("type") != null ? d.optJSONObject("type").optString("text") : "";
        String clk = d.optJSONObject("clock") != null ? d.optJSONObject("clock").optString("displayValue") : "";
        String team = d.optJSONObject("team") != null ? d.optJSONObject("team").optString("id") : "";
        return t + "|" + clk + "|" + team + "|" + athletes(d);
    }

    static String athletes(JSONObject d) {
        JSONArray a = d.optJSONArray("athletesInvolved");
        if (a == null || a.length() == 0) return "";
        JSONObject p = a.optJSONObject(0);
        if (p == null) return "";
        String n = p.optString("displayName");
        return n.isEmpty() ? p.optString("shortName") : n;
    }

    static boolean contains(JSONArray arr, String s) {
        for (int i = 0; i < arr.length(); i++) if (s.equals(arr.optString(i))) return true;
        return false;
    }

    /**
     * Alineaciones de los dos equipos de un partido en el que juega alguno de los que sigues:
     * "título\ntexto", o null si aún no están publicadas las dos.
     */
    private String lineup(String comp, String eventId, JSONObject cfg) {
        try {
            JSONObject s = Alerts.getJson(Alerts.BASE + comp + "/summary?event=" + eventId);
            JSONArray ro = s.optJSONArray("rosters");
            if (ro == null) return null;
            List<String> names = new ArrayList<>(), blocks = new ArrayList<>();
            boolean followed = false;
            for (int i = 0; i < ro.length(); i++) {
                JSONObject r = ro.optJSONObject(i);
                JSONObject team = r == null ? null : r.optJSONObject("team");
                if (team == null) continue;
                if (Alerts.teamById(cfg, team.optString("id")) != null) followed = true;
                JSONArray pl = r.optJSONArray("roster");
                if (pl == null) return null;
                List<String> xi = new ArrayList<>();
                for (int k = 0; k < pl.length(); k++) {
                    JSONObject p = pl.optJSONObject(k);
                    if (p == null || !p.optBoolean("starter")) continue;
                    JSONObject at = p.optJSONObject("athlete");
                    if (at == null) continue;
                    String n = at.optString("shortName");
                    xi.add(n.isEmpty() ? at.optString("displayName") : n);
                }
                if (xi.size() < 11) return null;   // todavía no publicada
                String f = r.optString("formation", "");
                String name = team.optString("shortDisplayName", team.optString("displayName"));
                int at0 = "home".equals(r.optString("homeAway")) ? 0 : names.size();   // local primero
                names.add(at0, name);
                blocks.add(at0, (f.isEmpty() ? name : name + " (" + f + ")") + ":\n" + android.text.TextUtils.join(", ", xi));
            }
            if (!followed || names.size() < 2) return null;   // se espera a tener las dos
            return "Alineaciones: " + android.text.TextUtils.join(" – ", names) + "\n" + android.text.TextUtils.join("\n\n", blocks);
        } catch (Exception ignored) { }
        return null;
    }

    /** "Real Madrid queda 1º con 40 puntos" usando la clasificación de esa competición. */
    private String position(String comp, JSONObject cfg, JSONObject h, JSONObject a) {
        try {
            JSONObject st = Alerts.getJson(Alerts.BASE_ST + comp + "/standings");
            JSONArray ch = st.optJSONArray("children");
            if (ch == null || ch.length() != 1) return null;
            JSONArray en = ch.optJSONObject(0).optJSONObject("standings").optJSONArray("entries");
            for (JSONObject side : new JSONObject[]{h, a}) {
                JSONObject t = Alerts.teamById(cfg, tid(side));
                if (t == null || !t.optBoolean("fav")) continue;
                for (int i = 0; i < en.length(); i++) {
                    JSONObject e = en.optJSONObject(i);
                    if (!tid(e).equals(tid(side))) continue;
                    String rank = "", pts = "";
                    JSONArray stats = e.optJSONArray("stats");
                    if (stats != null) for (int k = 0; k < stats.length(); k++) {
                        JSONObject x = stats.optJSONObject(k);
                        if ("rank".equals(x.optString("name"))) rank = x.optString("displayValue");
                        if ("points".equals(x.optString("name"))) pts = x.optString("displayValue");
                    }
                    if (rank.isEmpty()) rank = String.valueOf(i + 1);
                    return "📊 " + tname(side) + " queda " + rank + "º con " + pts + " puntos";
                }
            }
        } catch (Exception ignored) { }
        return null;
    }
}
