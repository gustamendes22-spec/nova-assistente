package vigia.zona;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.Locale;

/** A única tela: a da zona azul. Não tem conta própria, não fala com servidor nenhum além do site da zona azul. */
public class MainActivity extends Activity {
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); Avisos.canais(this); web = new WebView(this); setContentView(web); web.setBackgroundColor(0xFF000000);
        web.getSettings().setJavaScriptEnabled(true); web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() { @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith("file:///android_asset/"); } });
        web.addJavascriptInterface(new Ponte(), "NovaNative"); web.loadUrl("file:///android_asset/www/index.html");
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1); else xiaomi();
        viu(getIntent());
    }
    @Override protected void onStart() { super.onStart(); Fixa.abriu(this); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); viu(i); }
    /** veio do toque de um aviso: para de tocar */
    private void viu(Intent i) { if (i == null || i.getStringExtra("alerta_texto") == null) return; i.removeExtra("alerta_texto"); Avisos.encerrar(this); Avisos.tirar(this, Avisos.ID_PERDIDA); }
    @Override public void onRequestPermissionsResult(int cod, String[] p, int[] r) { super.onRequestPermissionsResult(cod, p, r); Fixa.permitiu(this); if (cod == 1) xiaomi(); }
    @Override public void onBackPressed() { web.evaluateJavascript("window.__novaVoltar?window.__novaVoltar():false", v -> { if (!"true".equals(v)) MainActivity.super.onBackPressed(); }); }
    @Override protected void onDestroy() { try { web.destroy(); } catch (Exception ignored) {} super.onDestroy(); }

    /** Xiaomi, Redmi e Poco encerram o app ao limpar as abas se o "Início automático" não estiver liberado: pede uma vez só */
    private void xiaomi() {
        SharedPreferences p = getSharedPreferences("fixa", MODE_PRIVATE); if (!Build.MANUFACTURER.toLowerCase(Locale.ROOT).matches("xiaomi|redmi|poco") || p.getBoolean("pediuInicio", false)) return; p.edit().putBoolean("pediuInicio", true).apply();
        new android.app.AlertDialog.Builder(this).setTitle("Manter o app ligado").setMessage("Para a vigia continuar quando você fechar as abas, ligue o Início automático do Vigia da Vaga na próxima tela. É uma vez só.").setPositiveButton("Abrir", (d, w) -> inicioAutomatico()).setNegativeButton("Agora não", null).show();
    }
    private void inicioAutomatico() { try { startActivity(new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { detalhes(); } }
    private void detalhes() { try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {} }

    private class Ponte {
        @JavascriptInterface public String zona() { return Zona.tela(MainActivity.this); }
        @JavascriptInterface public String zonaFazer(String acao, String dados) { try { return Zona.fazer(MainActivity.this, acao, new JSONObject(dados == null || dados.isEmpty() ? "{}" : dados)); } catch (Exception e) { return "Não consegui: " + e.getMessage(); } }
        @JavascriptInterface public void zonaSite(boolean ver) { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, ZonaLogin.class).putExtra("ver", ver))); }
        @JavascriptInterface public boolean zonaApp() { Intent i = Zona.appOficial(MainActivity.this); if (i == null) return false; try { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e) { return false; } }
        @JavascriptInterface public String alertasStatus() {
            JSONObject o = new JSONObject(); try { NotificationManager nm = getSystemService(NotificationManager.class); o.put("notificacoes", nm.areNotificationsEnabled()); o.put("telaCheia", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
                o.put("alarmesExatos", Build.VERSION.SDK_INT < 31 || getSystemService(AlarmManager.class).canScheduleExactAlarms()); o.put("bateria", getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())); } catch (Exception ignored) {} return o.toString();
        }
        @JavascriptInterface public void abrirAjuste(String q) {
            runOnUiThread(() -> { Uri pkg = Uri.parse("package:" + getPackageName()); try {
                if ("app".equals(q)) { inicioAutomatico(); return; }
                if ("notificacoes".equals(q) && Build.VERSION.SDK_INT >= 33 && shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS")) { requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 4); return; }
                Intent i = "notificacoes".equals(q) && Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()) : "tela_cheia".equals(q) && Build.VERSION.SDK_INT >= 34 ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) : "alarmes".equals(q) && Build.VERSION.SDK_INT >= 31 ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) : "bateria".equals(q) ? new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                startActivity(i); } catch (Exception e) { detalhes(); } });
        }
    }
}
