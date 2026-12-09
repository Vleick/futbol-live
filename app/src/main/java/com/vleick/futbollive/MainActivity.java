package com.vleick.futbollive;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private WebView webView;
    private boolean pageReady = false;
    private String pendingEv, pendingLg;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#0b0f17"));
        w.setNavigationBarColor(Color.parseColor("#0b0f17"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0b0f17"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setTextZoom(100);

        webView.addJavascriptInterface(new HttpBridge(), "NativeHttp");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                openPendingMatch();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        setContentView(webView);
        Alerts.channels(this);
        new Thread(() -> { try { AlertReceiver.check(getApplicationContext()); } catch (Exception ignored) { } }).start();
        readMatchIntent(getIntent());
        webView.loadUrl("file:///android_asset/www/index.html");
    }

    /** Peticiones HTTP hechas en nativo (evita problemas de CORS en el WebView). */
    private class HttpBridge {
        @JavascriptInterface
        public boolean alertsSupported() { return true; }

        /** Hora (ms) del próximo arranque programado del directo, o 0. */
        @JavascriptInterface
        public double nextAlertAt() {
            long t = Alerts.prefs(MainActivity.this).getLong("startAt", 0);
            return t > System.currentTimeMillis() - 3 * 3600000L ? t : 0;
        }

        @JavascriptInterface
        public void setAlertConfig(String json) {
            Alerts.prefs(MainActivity.this).edit().putString("config", json).apply();
            new Thread(() -> { try { AlertReceiver.check(getApplicationContext()); } catch (Exception ignored) { } }).start();
        }

        @JavascriptInterface
        public void requestNotifPermission() {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 7));
            }
        }

        @JavascriptInterface
        public boolean notifAllowed() {
            if (Build.VERSION.SDK_INT >= 33) return checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    == android.content.pm.PackageManager.PERMISSION_GRANTED;
            return true;
        }

        @JavascriptInterface
        public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
            catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public void get(final String url, final int id) {
            pool.execute(() -> {
                int code = 0;
                String body = "";
                HttpURLConnection c = null;
                try {
                    if (!url.startsWith("https://")) throw new Exception("solo https");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(12000);
                    c.setReadTimeout(15000);
                    c.setRequestProperty("Accept", "application/json");
                    c.setRequestProperty("User-Agent", "FutbolLive/1.0 (Android)");
                    code = c.getResponseCode();
                    InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        in.close();
                        body = out.toString("UTF-8");
                    }
                } catch (Exception e) {
                    code = 0;
                    body = "";
                } finally {
                    if (c != null) c.disconnect();
                }
                final String js = "window.__httpCb(" + id + "," + code + "," + JSONObject.quote(body) + ")";
                webView.post(() -> webView.evaluateJavascript(js, null));
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readMatchIntent(intent);
        openPendingMatch();
    }

    private void readMatchIntent(Intent i) {
        if (i == null) return;
        String ev = i.getStringExtra("ev"), lg = i.getStringExtra("lg");
        if (ev != null && lg != null) { pendingEv = ev; pendingLg = lg; }
        i.removeExtra("ev"); i.removeExtra("lg");
    }

    private void openPendingMatch() {
        if (!pageReady || pendingEv == null) return;
        String js = "window.openFromNotif && window.openFromNotif(" + JSONObject.quote(pendingEv) + "," + JSONObject.quote(pendingLg) + ")";
        pendingEv = null; pendingLg = null;
        webView.evaluateJavascript(js, null);
    }

    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("window.onBack && window.onBack()", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        pool.shutdownNow();
        webView.destroy();
        super.onDestroy();
    }
}
