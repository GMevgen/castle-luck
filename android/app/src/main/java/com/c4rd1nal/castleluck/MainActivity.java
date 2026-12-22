package com.c4rd1nal.castleluck;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Тонкая обёртка: WebView с офлайн-копией игры (assets/www) и мостом AndroidBridge (сохранение, вибрация, выход, ссылки). */
public class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("castle_luck", 0);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(13, 9, 6));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                openExternal(u.toString());
                return true;
            }
        });
        setContentView(web);
        if (b != null) web.restoreState(b); else web.loadUrl("file:///android_asset/www/index.html");
    }

    private void openExternal(String url) {
        try {
            Uri u = Uri.parse(url);
            if (!"https".equals(u.getScheme())) return;
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (Exception e) { /* нет браузера */ }
    }

    public class Bridge {
        @JavascriptInterface public String load() { return prefs.getString("save", ""); }
        @JavascriptInterface public void save(String json) {
            if (json != null && json.length() < 2000000) prefs.edit().putString("save", json).apply();
        }
        @JavascriptInterface public void vibrate(int ms) {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            ms = Math.max(5, Math.min(400, ms));
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(ms);
        }
        @JavascriptInterface public void exit() { runOnUiThread(new Runnable() { public void run() { finish(); } }); }
        /** Версия установленного APK (для проверки обновлений). */
        @JavascriptInterface public String appVersion() { return BuildConfig.VERSION_NAME; }
        /** Открыть https-ссылку во внешнем браузере (скачивание обновления). */
        @JavascriptInterface public void openUrl(final String url) { runOnUiThread(new Runnable() { public void run() { openExternal(url); } }); }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.CLGame&&CLGame.back())?1:0", new android.webkit.ValueCallback<String>() {
            public void onReceiveValue(String v) {
                if ("1".equals(v)) return;
                new AlertDialog.Builder(MainActivity.this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                    .setTitle("Замок удачи")
                    .setMessage("Выйти из игры? Прогресс сохранён, энергия продолжит восстанавливаться.")
                    .setPositiveButton("Выйти", new android.content.DialogInterface.OnClickListener() { public void onClick(android.content.DialogInterface d, int i) { finish(); } })
                    .setNegativeButton("Остаться", null).show();
            }
        });
    }

    @Override protected void onPause() { web.evaluateJavascript("window.CLGame&&CLGame.saveNow()", null); web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }
}
