package com.nova.carro;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** A vigia da zona azul: serviço com notificação fixa, que continua com a tela apagada e o app fechado. A cada 2 minutos lê o
 *  site numa página escondida, com o login que ELE fez na tela ZonaLogin (a NOVA não vê a senha). Só lê: não paga nem emite nada. */
public class Vigia extends Service {
    static final String SAI = "nova.zona.SAI", MAIS = "nova.zona.MAIS", ESTACIONEI = "nova.zona.ESTACIONEI";
    static volatile boolean lendo = false, viva = false;
    private final Handler h = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock acordado; private ConnectivityManager.NetworkCallback rede;
    private WebView web; private ZonaLeitor leitor; private List<String> fila = new ArrayList<>(); private String fixa = "";

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate(); viva = true; mostrar();
        try { acordado = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nova:zona"); acordado.setReferenceCounted(false); } catch (Exception ignored) {}
        if (Build.VERSION.SDK_INT >= 24) try {                                    // a internet voltou: confere na hora
            rede = new ConnectivityManager.NetworkCallback() { @Override public void onAvailable(Network n) { h.postDelayed(() -> { synchronized (Zona.TRAVA) { ZonaRegras.Estado e = Zona.ler(Vigia.this); if (e.v == null || !"net".equals(e.v.falha)) return; e.v.prox = System.currentTimeMillis(); Zona.gravar(Vigia.this, e); } }, 1500); } };
            ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(rede);
        } catch (Exception ignored) {}
        h.post(this::bater);
    }

    @Override public int onStartCommand(Intent i, int f, int id) {
        mostrar();                                                               // todo startForegroundService exige isto
        String a = i == null ? null : i.getAction();
        try {
            if (SAI.equals(a)) Zona.fazer(this, "sai", new JSONObject());
            else if (MAIS.equals(a)) Zona.fazer(this, "mais", new JSONObject());
            else if (ESTACIONEI.equals(a)) { org.json.JSONArray l = new org.json.JSONArray(); String p = i.getStringExtra("placa"); if (p != null && !p.isEmpty()) l.put(p); Zona.fazer(this, "estacionei", new JSONObject().put("placas", l)); }
        } catch (Exception e) { Log.w("NOVA", "zona", e); }
        h.removeCallbacks(batida); h.post(batida);
        return START_STICKY;
    }

    @Override public void onDestroy() {
        viva = false; lendo = false; h.removeCallbacksAndMessages(null); if (leitor != null) leitor.cancela(); fechaWeb();
        try { if (acordado != null && acordado.isHeld()) acordado.release(); } catch (Exception ignored) {}
        try { if (rede != null) ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(rede); } catch (Exception ignored) {}
        super.onDestroy();
    }

    /* ---------- o ritmo ---------- */
    private final Runnable batida = this::bater;
    private void bater() {
        h.removeCallbacks(batida); long agora = System.currentTimeMillis(); boolean ler = false; List<ZonaRegras.Ev> ev; ZonaRegras.Estado e;
        synchronized (Zona.TRAVA) {
            e = Zona.ler(this); if (e.v == null) { acabou(); return; }
            ev = ZonaRegras.tique(e, agora); if (!ev.isEmpty()) Zona.gravar(this, e);
            if (e.v != null && agora >= e.v.prox && !lendo) { ler = true; fila = new ArrayList<>(e.v.placas); }
        }
        avisar(e, ev); if (e.v == null) { acabou(); return; }
        try { if (acordado != null) acordado.acquire(5 * 60_000L); } catch (Exception ignored) {}
        marcar(); mostrar(); if (ler) { lendo = true; proximo(); }
        h.postDelayed(batida, 5000);
    }
    private void acabou() { desmarcar(this); if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true); stopSelf(); WidgetZona.atualizar(this); }

    /** reserva: se o sistema encerrar a vigia, o alarme a liga de novo */
    private void marcar() {
        try { AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE); long q = System.currentTimeMillis() + 4 * 60_000L;
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, q, alarme(this)); else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, q, alarme(this)); } catch (Exception ignored) {}
    }
    static PendingIntent alarme(Context c) { return PendingIntent.getBroadcast(c, 77, new Intent(c, Alarmes.class).setAction(Alarmes.VIGIA), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    static void desmarcar(Context c) { try { ((AlarmManager) c.getSystemService(ALARM_SERVICE)).cancel(alarme(c)); } catch (Exception ignored) {} }

    /* ---------- a leitura, um carro por vez ---------- */
    private void proximo() {
        long agora = System.currentTimeMillis();
        if (fila.isEmpty()) { ZonaRegras.Estado e; List<ZonaRegras.Ev> ev; synchronized (Zona.TRAVA) { e = Zona.ler(this); ev = ZonaRegras.rodadaOk(e, agora); if (e.v != null) { e.diag = ""; Zona.gravar(this, e); } } lendo = false; avisar(e, ev); Log.i("NOVA", "zona: conferida"); mostrar(); WidgetZona.atualizar(this); return; }
        if (semRede()) { falhou("net", "sem rede"); return; }
        final String placa = fila.remove(0);
        try { preparaWeb(); } catch (Exception x) { falhou("site", "o Android não abriu a página"); return; }
        leitor.ler(placa, Zona.PORTAL, new ZonaLeitor.Fim() {
            @Override public void ok(List<Map<String, String>> l) {
                ZonaRegras.Estado e; List<ZonaRegras.Ev> ev; synchronized (Zona.TRAVA) { e = Zona.ler(Vigia.this); ev = ZonaRegras.leitura(e, placa, l, System.currentTimeMillis()); if (e.v != null) Zona.gravar(Vigia.this, e); }
                avisar(e, ev); CookieManager.getInstance().flush(); if (e.v == null) { lendo = false; return; } h.post(Vigia.this::proximo);
            }
            @Override public void falha(String tipo, String d) { falhou(semRede() ? "net" : tipo, d); }
        });
    }
    private void falhou(String tipo, String d) {
        ZonaRegras.Estado e; List<ZonaRegras.Ev> ev; String onde = ""; try { if (web != null && web.getUrl() != null) onde = android.net.Uri.parse(web.getUrl()).getPath(); } catch (Exception ignored) {}
        synchronized (Zona.TRAVA) { e = Zona.ler(this); ev = ZonaRegras.falha(e, tipo, System.currentTimeMillis()); e.diag = ZonaRegras.hm(System.currentTimeMillis()) + ", " + tipo + ": " + d + (onde == null || onde.isEmpty() ? "" : " (" + onde + ")"); Zona.gravar(this, e); }
        lendo = false; Log.i("NOVA", "zona: falha " + tipo + ", " + d); avisar(e, ev); mostrar(); WidgetZona.atualizar(this);
    }
    private boolean semRede() { try { return Build.VERSION.SDK_INT >= 23 && ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).getActiveNetwork() == null; } catch (Exception e) { return false; } }

    private void preparaWeb() throws Exception {
        if (web != null) return;
        String modelo; try (InputStream in = getAssets().open("zona-leitura.js")) { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); modelo = o.toString("UTF-8"); }
        final WebView w = new WebView(this); web = w; ajustar(w);
        // a página nunca aparece: recebe um tamanho para se montar, e o Android não pode encerrá-la por estar escondida
        float dp = getResources().getDisplayMetrics().density; int lar = (int) (1280 * dp), alt = (int) (900 * dp);
        w.measure(View.MeasureSpec.makeMeasureSpec(lar, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(alt, View.MeasureSpec.EXACTLY)); w.layout(0, 0, lar, alt);
        if (Build.VERSION.SDK_INT >= 26) w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        final ZonaLeitor lt = new ZonaLeitor(new ZonaLeitor.Pagina() {
            @Override public void abrir(String url) { w.loadUrl(url); }
            @Override public void js(String cod, ZonaLeitor.Texto t) { w.evaluateJavascript(cod, v -> { String s = null; try { Object o = v == null ? null : new JSONTokener(v).nextValue(); if (o instanceof String) s = (String) o; } catch (Exception ignored) {} t.veio(s); }); }
            @Override public void depois(long ms, Runnable r) { h.postDelayed(r, ms); }
            @Override public String url() { return w.getUrl(); }
        }, modelo, Zona.DOMINIO); leitor = lt;
        w.setWebChromeClient(new WebChromeClient() {                              // ninguém está vendo: nenhuma pergunta da página pode travar a leitura
            @Override public boolean onJsAlert(WebView v, String u, String m, JsResult r) { r.cancel(); return true; }
            @Override public boolean onJsConfirm(WebView v, String u, String m, JsResult r) { r.cancel(); return true; }
            @Override public boolean onJsBeforeUnload(WebView v, String u, String m, JsResult r) { r.confirm(); return true; }
        });
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return r.isForMainFrame() && !ZonaLeitor.hostOk(r.getUrl().toString(), Zona.DOMINIO); }
            @Override public void onPageFinished(WebView v, String u) { h.postDelayed(lt::pronta, 50); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError x) { if (r.isForMainFrame()) { int c = x.getErrorCode(); if (c == -1 && String.valueOf(x.getDescription()).contains("ABORTED")) return; lt.erro(c == ERROR_HOST_LOOKUP || c == ERROR_CONNECT || c == ERROR_TIMEOUT || c == ERROR_IO ? "net" : "site", "erro " + c); } }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { h.post(() -> { boolean estava = lendo; lt.cancela(); fechaWeb(); if (estava) falhou("site", "o Android encerrou a página"); }); return true; }
        });
    }
    static void ajustar(WebView w) {
        WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
    }
    private void fechaWeb() { WebView w = web; web = null; leitor = null; if (w != null) try { w.stopLoading(); w.destroy(); } catch (Exception ignored) {} }

    /* ---------- o que ele vê e ouve ---------- */
    private void avisar(ZonaRegras.Estado e, List<ZonaRegras.Ev> l) {
        for (ZonaRegras.Ev x : l) {
            Log.i("NOVA", "zona: evento " + x.tipo); ZonaRegras.Aviso a = x.aviso; String n = a == null ? "" : ZonaRegras.nome(e, a.placa); long min = a == null ? 0 : Math.max(1, (a.lim - System.currentTimeMillis()) / 60_000L);
            switch (x.tipo) {
                case "LIGA": { String t = "Saiu um aviso da zona azul no " + n + (a.local.isEmpty() ? "" : ", em " + a.local) + ". Você tem até " + ZonaRegras.hm(a.lim) + ", " + (min == 1 ? "falta 1 minuto" : "faltam " + min + " minutos") + ".";
                    if (e.som) Avisos.chamar(this, t, "", "zona"); Avisos.zona(this, Avisos.ID_ZONA_AVISO, "Aviso no " + n, "Resolva até " + ZonaRegras.hm(a.lim) + ".", !e.som, null); break; }
                case "TARDE": case "PRAZO": if (a.viu && x.tipo.equals("PRAZO")) break; Avisos.encerrar(this); Avisos.zona(this, Avisos.ID_ZONA_AVISO, "Aviso no " + n + " às " + ZonaRegras.hm(a.t), "O prazo de 10 minutos já passou. Veja no site como regularizar.", true, null); break;
                case "RESOLVEU": Avisos.encerrarZona(this); Avisos.zona(this, Avisos.ID_ZONA_AVISO, "Aviso do " + n + " resolvido", "O site já mostra como cancelado ou regularizado.", true, null); break;
                case "FALHA": { String f = e.v == null ? "" : e.v.falha; Avisos.zona(this, Avisos.ID_ZONA_FALHA, "login".equals(f) ? "Entre de novo na zona azul" : "net".equals(f) ? "Sem internet" : "O site da zona azul não respondeu", "Não estou vendo os avisos." + ("login".equals(f) ? " O login do site caiu." : " Continuo tentando."), true, null); break; }
                case "VOLTOU": Avisos.tirar(this, Avisos.ID_ZONA_FALHA); break;
                case "PERGUNTA": Avisos.zona(this, Avisos.ID_ZONA_PERGUNTA, "Ainda está na vaga?", "A vigia de " + ZonaRegras.nomes(e, e.v.placas) + " acaba às " + ZonaRegras.hm(e.v.ate) + ".", true, new String[][]{{"Ainda estou", MAIS}, {"Já saí", SAI}}); break;
                case "ESTENDEU": Avisos.zona(this, Avisos.ID_ZONA_PERGUNTA, "Continuo vigiando", "Você não respondeu, então vigio até " + ZonaRegras.hm(e.v.ate) + ".", false, new String[][]{{"Já saí", SAI}}); break;
                case "TIQUETE": Avisos.zona(this, Avisos.ID_ZONA_TIQUETE, "O tíquete vence às " + ZonaRegras.hm(e.v.tiq), "Faltam 10 minutos.", true, null); break;
                case "FIM": Avisos.encerrarZona(this); Avisos.tirar(this, Avisos.ID_ZONA_FALHA); Avisos.zona(this, Avisos.ID_ZONA_PERGUNTA, "A vigia da zona azul acabou", "Se ainda estiver na vaga, toque em Estacionei de novo.", true, null); break;
                default: break;
            }
        }
    }
    private void mostrar() {
        String t = "Vigiando a zona azul", x = "Conferindo…"; synchronized (Zona.TRAVA) { ZonaRegras.Estado e = Zona.ler(this); if (e.v != null) { long u = ZonaRegras.ultima(e.v); String q = ZonaRegras.nomes(e, e.v.placas);
            if (!e.v.falha.isEmpty()) { t = "login".equals(e.v.falha) ? "Entre de novo na zona azul" : "Não estou vendo os avisos"; x = q + (u > 0 ? ". Última conferência às " + ZonaRegras.hm(u) : ""); } else x = q + " até " + ZonaRegras.hm(e.v.ate) + (u > 0 ? ". Conferi às " + ZonaRegras.hm(u) : ". Conferindo…"); } }
        android.app.Notification n = Avisos.vigiaFixa(this, t, x); boolean nova = !(t + x).equals(fixa);
        try { if (fixa.isEmpty() || nova) { if (Build.VERSION.SDK_INT >= 34) startForeground(Avisos.ID_ZONA_FIXA, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(Avisos.ID_ZONA_FIXA, n); fixa = t + x; } }
        catch (Exception e) { Log.w("NOVA", "zona: notificação fixa recusada", e); }
    }
}
