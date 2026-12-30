package com.nova.carro;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.app.SearchManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioManager;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.view.KeyEvent;
import org.json.JSONArray;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.content.SharedPreferences;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.app.NotificationManager;
import android.app.AlarmManager;
import android.content.ComponentName;
import android.content.pm.ActivityInfo;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Pattern;

public class MainActivity extends Activity {
    private WebView web;
    private Cofre cofre;
    private TextToSpeech tts;
    private boolean ttsPronto = false;
    private SpeechRecognizer rec;
    private long ultimoNivel = 0;
    private int falaSeq = 0;

    // só estes destinos, e só estes caminhos: a tela não consegue mandar a chave para outro lugar
    private static final Pattern CAMINHO_GROQ = Pattern.compile("^(chat/completions|models)$");
    private static final Pattern CAMINHO_GEMINI = Pattern.compile("^(models/[A-Za-z0-9.\\-]+:generateContent|models\\?pageSize=\\d+)$");
    private boolean paginaPronta = false;
    private String[] alertaPendente = null;   // {texto, url, origem} até a tela carregar
    private boolean modoCarro = false;
    private String acaoPendente = null;     // "ouvir" | "agenda": veio do widget, do bloco rápido ou do assistente
    private byte[] chaveSinc = null; private String codSinc = null;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        cofre = new Cofre(this);
        Avisos.canais(this);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        web.setBackgroundColor(0xFF000000);
        web.setWebViewClient(new WebViewClient() {
            // links externos não abrem dentro do app
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith("file:///android_asset/"); }
            @Override public void onPageFinished(WebView v, String url) { paginaPronta = true; entregarAlerta(); entregarAcao(); }
        });
        // microfone para o modo Live (só se o Android já deu a permissão de microfone ao app)
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                runOnUiThread(() -> {
                    boolean mic = Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
                    boolean soAudio = true;
                    for (String x : r.getResources()) if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x)) soAudio = false;
                    if (mic && soAudio) r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else r.deny();
                });
            }
        });
        lerAlerta(getIntent()); lerAcao(getIntent());
        web.addJavascriptInterface(new Ponte(), "NovaNative");
        web.loadUrl("file:///android_asset/www/index.html");

        // usa o motor de voz do Google quando existe (tem as vozes pt-BR mais naturais); senão, o padrão do aparelho
        TextToSpeech.OnInitListener ini = st -> {
            if (st != TextToSpeech.SUCCESS) return;
            int r = tts.setLanguage(new Locale("pt", "BR"));
            ttsPronto = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            aplicarVoz();
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { js("__novaFala", "inicio", null); }
                @Override public void onDone(String id) { js("__novaFala", "fim", null); }
                @Override public void onError(String id) { js("__novaFala", "erro", null); }
            });
        };
        tts = instaladoPkg("com.google.android.tts") ? new TextToSpeech(this, ini, "com.google.android.tts") : new TextToSpeech(this, ini);

        ArrayList<String> pedir = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) pedir.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) pedir.add("android.permission.POST_NOTIFICATIONS");
        if (!pedir.isEmpty()) requestPermissions(pedir.toArray(new String[0]), 1); else pedirInicioAutomatico();
    }
    @Override protected void onStart() { super.onStart(); Fixa.abriu(this); }
    /** Xiaomi, Redmi e Poco encerram o app ao limpar as abas se o "Início automático" não estiver liberado: pede uma vez só */
    private void pedirInicioAutomatico() {
        android.content.SharedPreferences p = getSharedPreferences("fixa", MODE_PRIVATE); if (!Build.MANUFACTURER.toLowerCase(Locale.ROOT).matches("xiaomi|redmi|poco") || p.getBoolean("pediuInicio", false) || !Fixa.quer(this)) return;
        p.edit().putBoolean("pediuInicio", true).apply();
        new android.app.AlertDialog.Builder(this).setTitle("Manter a NOVA ligada").setMessage("Para a notificação da NOVA continuar quando você fechar as abas, ligue o Início automático da NOVA na próxima tela. É uma vez só.").setPositiveButton("Abrir", (d, w) -> inicioAutomatico()).setNegativeButton("Agora não", null).show();
    }
    private void inicioAutomatico() {
        try { startActivity(new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {} }
    }

    /* ---------- aviso atendido (chamada da NOVA) ---------- */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); lerAlerta(i); lerAcao(i); }
    private void lerAcao(Intent i) {
        if (i == null) return;
        String a = i.getStringExtra("nova_acao");
        if (a == null && Intent.ACTION_ASSIST.equals(i.getAction())) a = "ouvir";
        if (a == null || !(a.equals("ouvir") || a.equals("agenda") || a.equals("zona"))) return;
        i.removeExtra("nova_acao"); acaoPendente = a; entregarAcao();
    }
    private void entregarAcao() {
        if (!paginaPronta || acaoPendente == null) return;
        final String code = "window.__novaAcao&&window.__novaAcao(" + JSONObject.quote(acaoPendente) + ")"; acaoPendente = null;
        web.postDelayed(() -> web.evaluateJavascript(code, null), 450);
    }
    private void lerAlerta(Intent i) {
        if (i == null || i.getStringExtra("alerta_texto") == null) return;
        alertaPendente = new String[]{i.getStringExtra("alerta_texto"), i.getStringExtra("alerta_url"), i.getStringExtra("alerta_origem")};
        i.removeExtra("alerta_texto");
        Avisos.encerrar(this);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(Avisos.ID_PERDIDA);
        entregarAlerta();
    }
    private void entregarAlerta() {
        if (!paginaPronta || alertaPendente == null) return;
        final String[] a = alertaPendente; alertaPendente = null;
        final String code = "window.__novaAlerta&&window.__novaAlerta(" + JSONObject.quote(a[0]) + "," + JSONObject.quote(a[1] == null ? "" : a[1]) + "," + JSONObject.quote(a[2] == null ? "" : a[2]) + ")";
        web.postDelayed(() -> web.evaluateJavascript(code, null), 600);
    }

    private void telaCheia() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    // voltar: primeiro fecha o configurar da tela; depois funciona como sempre
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.__novaVoltar?window.__novaVoltar():false", v -> { if (!"true".equals(v)) MainActivity.super.onBackPressed(); });
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f && modoCarro) telaCheia(); }
    private void sairTelaCheia() { web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE); }

    @Override
    protected void onDestroy() {
        if (rec != null) rec.destroy();
        if (tts != null) tts.shutdown();
        super.onDestroy();
    }

    /** chama uma função da tela com 2 argumentos de texto (escapados) */
    private void js(String fn, String a, String b2) {
        final String code = "window." + fn + "&&window." + fn + "(" + JSONObject.quote(a == null ? "" : a) + "," + JSONObject.quote(b2 == null ? "" : b2) + ")";
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    private void ouvirAgora() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { js("__novaVoz", "erro", "5"); return; }
        if (rec == null) {
            rec = SpeechRecognizer.createSpeechRecognizer(this);
            rec.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle p) { js("__novaVoz", "pronto", null); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) { long n = System.currentTimeMillis(); if (n - ultimoNivel > 80) { ultimoNivel = n; js("__novaVoz", "nivel", String.valueOf(v)); } }
                @Override public void onBufferReceived(byte[] buf) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int e) { js("__novaVoz", "erro", String.valueOf(e)); }
                @Override public void onResults(Bundle r) { js("__novaVoz", "ouviu", primeiro(r)); }
                @Override public void onPartialResults(Bundle r) { js("__novaVoz", "parcial", primeiro(r)); }
                @Override public void onEvent(int t, Bundle p) {}
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        rec.startListening(i);
    }

    private static String primeiro(Bundle r) {
        ArrayList<String> l = r == null ? null : r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return l == null || l.isEmpty() ? "" : l.get(0);
    }

    private static String lerTudo(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        in.close();
        return o.toString("UTF-8");
    }

    /** o que a tela pode pedir ao Android */
    private class Ponte {
        @JavascriptInterface public String versao() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }

        /* ---------- avisos pelo Firebase (NovaPush/Push) ---------- */
        @JavascriptInterface public void pushConfigurar(String appId, String apiKey, String projectId, String senderId) {
            if (appId == null || apiKey == null || projectId == null) return;
            Push.configurar(MainActivity.this, appId, apiKey, projectId, senderId == null ? "" : senderId);
        }
        @JavascriptInterface public String pushToken() { return Push.token(MainActivity.this); }
        @JavascriptInterface public String pushEstado() {
            return Push.configurado(MainActivity.this) ? (Push.token(MainActivity.this).isEmpty() ? "registrando" + (Push.erro(MainActivity.this).isEmpty() ? "" : ": " + Push.erro(MainActivity.this)) : "ok") : "não configurado";
        }

        /* ---------- sincronia com a NOVA do PC (Sincronia.java) ---------- */
        @JavascriptInterface public boolean sincSalvarCodigo(String codigo) {
            if (!Sincronia.codigoValido(codigo)) return false;
            try { cofre.salvar("sinc", Sincronia.normCodigo(codigo)); chaveSinc = null; return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public boolean sincTem() { return cofre.tem("sinc"); }
        @JavascriptInterface public void sincApagar() { cofre.apagar("sinc"); chaveSinc = null; codSinc = null; }
        // o pedido (JSON com as mudanças do celular) vai cifrado; a resposta volta decifrada para a tela por __novaResp
        @JavascriptInterface public void sincronizar(String id, String endereco, String pedido) {
            new Thread(() -> {
                int st = 0; String txt;
                try {
                    String cod = cofre.ler("sinc");
                    if (cod == null) throw new Exception("sem código de pareamento");
                    synchronized (MainActivity.this) { if (chaveSinc == null || !cod.equals(codSinc)) { chaveSinc = Sincronia.derivar(cod); codSinc = cod; } }
                    String[] r = Sincronia.enviar(endereco, chaveSinc, pedido, 20000);
                    st = Integer.parseInt(r[0]); txt = r[1];
                } catch (java.net.SocketTimeoutException e) { txt = "o PC não respondeu"; }
                catch (java.net.ConnectException e) { txt = "não achei o PC nesse endereço"; }
                catch (Exception e) { txt = String.valueOf(e.getMessage()); }
                js2(id, st, txt);
            }).start();
        }
        /* ---------- zona azul (Zona/Vigia): o estado e os pedidos da tela ---------- */
        @JavascriptInterface public String zona() { return Zona.tela(MainActivity.this); }
        @JavascriptInterface public String zonaFazer(String acao, String dados) { try { return Zona.fazer(MainActivity.this, acao, new JSONObject(dados == null || dados.isEmpty() ? "{}" : dados)); } catch (Exception e) { return "Não consegui: " + e.getMessage(); } }
        @JavascriptInterface public void zonaSite(boolean ver) { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, ZonaLogin.class).putExtra("ver", ver))); }
        @JavascriptInterface public boolean zonaApp() { Intent i = Zona.appOficial(MainActivity.this); if (i == null) return false; try { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e) { return false; } }
        /* ---------- widget ---------- */
        @JavascriptInterface public boolean fixa() { return Fixa.quer(MainActivity.this); }
        @JavascriptInterface public void fixaLigar(boolean on) { runOnUiThread(() -> Fixa.ajustar(MainActivity.this, on)); }
        @JavascriptInterface public void fixaAgenda(String json) { runOnUiThread(() -> Fixa.agenda(MainActivity.this, json)); }
        @JavascriptInterface public void widgetTexto(String t) {
            getSharedPreferences("widget", MODE_PRIVATE).edit().putString("texto", t == null ? "" : t.length() > 120 ? t.substring(0, 120) : t).apply();
            try { Widget.atualizar(MainActivity.this); } catch (Exception ignored) {}
        }

        /* ---------- modo carro: deitado, tela cheia e sempre acesa ---------- */
        @JavascriptInterface public void modoCarro(boolean on) {
            runOnUiThread(() -> {
                modoCarro = on;
                setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                if (on) { getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); telaCheia(); }
                else { getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); sairTelaCheia(); }
            });
        }
        @JavascriptInterface public void telaAcesa(boolean on) {
            runOnUiThread(() -> { if (on || modoCarro) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        }

        /* ---------- Live: token temporário (uso único, 30 min) criado aqui com a chave do cofre ---------- */
        @JavascriptInterface public void liveToken(String id) {
            new Thread(() -> {
                int st = 0; String txt;
                String k = cofre.ler("gemini");
                try {
                    if (k == null) throw new Exception("sem chave");
                    java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
                    f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                    long agora = System.currentTimeMillis();
                    JSONObject corpo = new JSONObject();
                    corpo.put("uses", 1); corpo.put("expireTime", f.format(new java.util.Date(agora + 30 * 60000L))); corpo.put("newSessionExpireTime", f.format(new java.util.Date(agora + 2 * 60000L)));
                    HttpURLConnection c = (HttpURLConnection) new URL("https://generativelanguage.googleapis.com/v1beta/auth_tokens").openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setRequestMethod("POST"); c.setDoOutput(true);
                    c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("x-goog-api-key", k);
                    try (OutputStream o = c.getOutputStream()) { o.write(corpo.toString().getBytes(StandardCharsets.UTF_8)); }
                    st = c.getResponseCode();
                    String r = lerTudo(st >= 400 ? c.getErrorStream() : c.getInputStream());
                    txt = st == 200 ? new JSONObject(r).optString("name", "") : r;
                } catch (Exception e) { txt = String.valueOf(e.getMessage()); }
                if (k != null && txt != null) txt = txt.replace(k, "***");
                js2(id, st, txt);
            }).start();
        }
        // último recurso, igual ao PC: se o Google recusar o token temporário, a chave vai só para a memória da tela (nunca é salva lá)
        @JavascriptInterface public String liveChave() { String k = cofre.ler("gemini"); return k == null ? "" : k; }

        /* ---------- lembretes ---------- */
        @JavascriptInterface public void agendar(String id, String quando, String texto) {
            try { Alarmes.agendar(MainActivity.this, Integer.parseInt(id), Long.parseLong(quando), texto); } catch (Exception ignored) {}
        }
        @JavascriptInterface public void cancelarLembrete(String id) { try { Alarmes.cancelar(MainActivity.this, Integer.parseInt(id)); } catch (Exception ignored) {} }

        /* ---------- alertas (chamada) ---------- */
        @JavascriptInterface public void alertasCfg(boolean telegram, String bot, boolean lembreteChamada) {
            getSharedPreferences("alertas", MODE_PRIVATE).edit().putBoolean("telegram", telegram).putString("bot", bot == null ? "" : bot.trim()).putBoolean("lembreteChamada", lembreteChamada).apply();
        }
        @JavascriptInterface public String alertasStatus() {
            JSONObject o = new JSONObject();
            try {
                String lst = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
                o.put("acessoNotificacoes", lst != null && lst.contains(new ComponentName(MainActivity.this, AlertaListener.class).flattenToString()));
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                o.put("notificacoes", Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled());
                o.put("telaCheia", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
                AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
                o.put("alarmesExatos", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                o.put("bateria", Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(getPackageName()));
            } catch (Exception ignored) {}
            return o.toString();
        }
        @JavascriptInterface public void abrirAjuste(String qual) {
            runOnUiThread(() -> {
                try {
                    Uri pkg = Uri.parse("package:" + getPackageName());
                    Intent i;
                    if ("inicio_automatico".equals(qual)) { inicioAutomatico(); return; }
                    if ("acesso_notificacoes".equals(qual)) i = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
                    else if ("tela_cheia".equals(qual) && Build.VERSION.SDK_INT >= 34) i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg);
                    else if ("alarmes".equals(qual) && Build.VERSION.SDK_INT >= 31) i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
                    else if ("bateria".equals(qual) && Build.VERSION.SDK_INT >= 23) i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                    else if ("notificacoes".equals(qual) && Build.VERSION.SDK_INT >= 33) { requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 4); return; }
                    else i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                    startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
                }
            });
        }
        // teste de verdade: agenda uma chamada para daqui a 10 s (dá tempo de bloquear o celular)
        @JavascriptInterface public void testarChamada() { Alarmes.agendar(MainActivity.this, 999001, System.currentTimeMillis() + 10000, "Isto é um teste da chamada da NOVA. Se você está me ouvindo, está tudo funcionando."); }
        @JavascriptInterface public boolean abrirLink(String url) {
            if (url == null || !url.startsWith("https://")) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e) { return false; }
        }

        /* ---------- GPS ---------- */
        @JavascriptInterface public String navegar(String destino, String preferido) {
            String d = destino == null ? "" : destino.trim();
            boolean temWaze = instalado("com.waze"), temMaps = instalado("com.google.android.apps.maps");
            String app = "maps".equals(preferido) ? (temMaps ? "maps" : temWaze ? "waze" : "") : (temWaze ? "waze" : temMaps ? "maps" : "");
            try {
                Intent i;
                if (app.equals("waze")) i = d.isEmpty() ? getPackageManager().getLaunchIntentForPackage("com.waze")
                        : new Intent(Intent.ACTION_VIEW, Uri.parse("https://waze.com/ul?navigate=yes&q=" + Uri.encode(d))).setPackage("com.waze");
                else if (app.equals("maps")) i = d.isEmpty() ? getPackageManager().getLaunchIntentForPackage("com.google.android.apps.maps")
                        : new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + Uri.encode(d))).setPackage("com.google.android.apps.maps");
                else { if (d.isEmpty()) return "nenhum"; i = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(d))); app = "outro"; }
                if (i == null) return "nenhum";
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return app;
            } catch (Exception e) { return "erro"; }
        }

        /* ---------- música ---------- */
        @JavascriptInterface public String tocar(String busca) { return tocarEm(busca, "spotify"); }
        @JavascriptInterface public String tocarEm(String busca, String app) {
            String pkgM = "ytmusic".equals(app) ? "com.google.android.apps.youtube.music" : "com.spotify.music";
            if (!instalado(pkgM)) return "ytmusic".equals(app) ? "sem_app" : "sem_spotify";
            try {
                Intent i;
                if (busca == null || busca.trim().isEmpty()) i = getPackageManager().getLaunchIntentForPackage(pkgM);
                else {
                    // o mesmo pedido que os assistentes de voz usam: o app procura e já começa a tocar
                    i = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).setPackage(pkgM);
                    i.putExtra(SearchManager.QUERY, busca.trim());
                    i.putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
                }
                if (i == null) return "erro";
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return "ok";
            } catch (Exception e) { return "erro"; }
        }
        @JavascriptInterface public void midia(String acao) {
            int k = "pausar".equals(acao) ? KeyEvent.KEYCODE_MEDIA_PAUSE : "continuar".equals(acao) ? KeyEvent.KEYCODE_MEDIA_PLAY
                    : "proxima".equals(acao) ? KeyEvent.KEYCODE_MEDIA_NEXT : "anterior".equals(acao) ? KeyEvent.KEYCODE_MEDIA_PREVIOUS : 0;
            if (k == 0) return;
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, k));
            am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, k));
        }

        /* ---------- ligação ---------- */
        @JavascriptInterface public String contatos(String nome) {
            if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, 2); return "permissao";
            }
            JSONArray out = new JSONArray();
            String[] col = {ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER};
            try (Cursor c = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, col, null, null, null)) {
                while (c != null && c.moveToNext() && out.length() < 3000) {
                    JSONObject o = new JSONObject(); o.put("nome", c.getString(0)); o.put("numero", c.getString(1)); out.put(o);
                }
            } catch (Exception e) { return "erro"; }
            return out.toString();
        }
        @JavascriptInterface public String ligar(String numero) {
            if (numero == null || !numero.matches("[0-9+()\\-\\s*#]{3,25}")) return "erro";
            if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, 3); return "permissao";
            }
            try { startActivity(new Intent(Intent.ACTION_CALL, Uri.parse("tel:" + Uri.encode(numero))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return "ok"; }
            catch (Exception e) { return "erro"; }
        }
        @JavascriptInterface public boolean temChave(String p) { return cofre.tem(nome(p)); }
        @JavascriptInterface public void salvarChave(String p, String v) { try { if (v != null && v.trim().length() > 10) cofre.salvar(nome(p), v.trim()); } catch (Exception ignored) {} }
        @JavascriptInterface public void apagarChave(String p) { cofre.apagar(nome(p)); }
        @JavascriptInterface public void ouvir() { runOnUiThread(MainActivity.this::ouvirAgora); }
        @JavascriptInterface public void pararOuvir() { runOnUiThread(() -> { if (rec != null) rec.stopListening(); }); }
        @JavascriptInterface public void calar() { if (tts != null) tts.stop(); }

        /* ---------- escolha da voz ---------- */
        @JavascriptInterface public String vozes() {
            JSONArray out = new JSONArray();
            if (!ttsPronto) return out.toString();
            String atual = tts.getVoice() == null ? "" : tts.getVoice().getName();
            try { for (Voice v : vozesPt()) { JSONObject o = new JSONObject();
                o.put("nome", v.getName()); o.put("online", v.isNetworkConnectionRequired()); o.put("qualidade", v.getQuality()); o.put("atual", v.getName().equals(atual)); out.put(o); } } catch (Exception ignored) {}
            return out.toString();
        }
        @JavascriptInterface public String motor() { return tts == null ? "" : String.valueOf(tts.getDefaultEngine()) + (instalado("com.google.android.tts") ? " (Google instalado)" : " (sem o motor do Google)"); }
        @JavascriptInterface public void ajustarVoz(String nome, float tom, float velocidade) {
            SharedPreferences.Editor e = prefsVoz().edit();
            if (nome != null && !nome.isEmpty()) e.putString("nome", nome);
            e.putFloat("tom", Math.max(0.6f, Math.min(1.6f, tom))); e.putFloat("velocidade", Math.max(0.6f, Math.min(1.8f, velocidade))); e.apply();
            runOnUiThread(MainActivity.this::aplicarVoz);
        }
        @JavascriptInterface public String ajustes() {
            SharedPreferences p = prefsVoz();
            return "{\"tom\":" + p.getFloat("tom", 1.0f) + ",\"velocidade\":" + p.getFloat("velocidade", 1.05f) + "}";
        }
        @JavascriptInterface public void falar(String t) {
            if (!ttsPronto || t == null) { js("__novaFala", "erro", null); return; }
            Bundle p = new Bundle();
            tts.speak(t, TextToSpeech.QUEUE_FLUSH, p, "f" + (++falaSeq));
        }

        @JavascriptInterface public void ia(String id, String provedor, String caminho, String corpo) {
            new Thread(() -> {
                int status = 0; String txt;
                String chave = null;
                try {
                    String url;
                    if ("groq".equals(provedor) && CAMINHO_GROQ.matcher(caminho).matches()) url = "https://api.groq.com/openai/v1/" + caminho;
                    else if ("gemini".equals(provedor) && CAMINHO_GEMINI.matcher(caminho).matches()) url = "https://generativelanguage.googleapis.com/v1beta/" + caminho;
                    else throw new Exception("destino não permitido");
                    chave = cofre.ler(nome(provedor));
                    if (chave == null) throw new Exception("sem chave");
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(40000);
                    c.setRequestProperty("Content-Type", "application/json");
                    if ("groq".equals(provedor)) c.setRequestProperty("Authorization", "Bearer " + chave);
                    else c.setRequestProperty("x-goog-api-key", chave);
                    if (corpo != null && !corpo.isEmpty()) {
                        c.setRequestMethod("POST"); c.setDoOutput(true);
                        try (OutputStream o = c.getOutputStream()) { o.write(corpo.getBytes(StandardCharsets.UTF_8)); }
                    }
                    status = c.getResponseCode();
                    txt = lerTudo(status >= 400 ? c.getErrorStream() : c.getInputStream());
                    c.disconnect();
                } catch (Exception e) { txt = String.valueOf(e.getMessage()); }
                if (chave != null && txt != null) txt = txt.replace(chave, "***");   // a chave nunca volta para a tela
                js2(id, status, txt);
            }).start();
        }
    }

    private SharedPreferences prefsVoz() { return getSharedPreferences("voz", MODE_PRIVATE); }

    private ArrayList<Voice> vozesPt() {
        ArrayList<Voice> l = new ArrayList<>();
        try { for (Voice v : tts.getVoices()) { Locale lo = v.getLocale(); if (lo != null && "pt".equals(lo.getLanguage()) && "BR".equalsIgnoreCase(lo.getCountry())) l.add(v); } } catch (Exception ignored) {}
        // melhores primeiro: online (mais natural) e de maior qualidade
        l.sort((a, b) -> { int ra = a.isNetworkConnectionRequired() ? 1 : 0, rb = b.isNetworkConnectionRequired() ? 1 : 0;
            if (ra != rb) return rb - ra; if (a.getQuality() != b.getQuality()) return b.getQuality() - a.getQuality(); return a.getName().compareTo(b.getName()); });
        return l;
    }

    private void aplicarVoz() {
        if (!ttsPronto) return;
        SharedPreferences p = prefsVoz();
        String nome = p.getString("nome", null);
        ArrayList<Voice> l = vozesPt();
        Voice escolhida = null;
        for (Voice v : l) if (v.getName().equals(nome)) escolhida = v;
        if (escolhida == null && !l.isEmpty()) escolhida = l.get(0);
        if (escolhida != null) tts.setVoice(escolhida);
        tts.setPitch(p.getFloat("tom", 1.0f));
        tts.setSpeechRate(p.getFloat("velocidade", 1.05f));
    }

    private boolean instaladoPkg(String pkg) { return instalado(pkg); }

    private boolean instalado(String pkg) {
        try { getPackageManager().getPackageInfo(pkg, 0); return true; } catch (Exception e) { return false; }
    }

    @Override
    public void onRequestPermissionsResult(int cod, String[] perms, int[] res) {
        super.onRequestPermissionsResult(cod, perms, res); Fixa.permitiu(this); if (cod == 1) pedirInicioAutomatico();
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        js("__novaPermissao", cod == 2 ? "contatos" : cod == 3 ? "ligar" : cod == 4 ? "notificacoes" : "microfone", ok ? "sim" : "nao");
    }

    private static String nome(String p) { return "gemini".equals(p) ? "gemini" : "groq"; }

    private void js2(String id, int status, String txt) {
        final String code = "window.__novaResp&&window.__novaResp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(txt == null ? "" : txt) + ")";
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }
}
