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
    private static final Pattern CAMINHO_GEMINI = Pattern.compile("^models/[A-Za-z0-9.\\-]+:generateContent$");

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        cofre = new Cofre(this);
        web = new WebView(this);
        setContentView(web);
        telaCheia();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        web.setBackgroundColor(0xFF050403);
        web.setWebViewClient(new WebViewClient() {
            // links externos não abrem dentro do app
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith("file:///android_asset/"); }
        });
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

        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
    }

    private void telaCheia() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) telaCheia(); }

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
        @JavascriptInterface public String versao() { return "0.2.0"; }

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
        @JavascriptInterface public String tocar(String busca) {
            if (!instalado("com.spotify.music")) return "sem_spotify";
            try {
                Intent i;
                if (busca == null || busca.trim().isEmpty()) i = getPackageManager().getLaunchIntentForPackage("com.spotify.music");
                else {
                    // o mesmo pedido que os assistentes de voz usam: o Spotify procura e já começa a tocar
                    i = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).setPackage("com.spotify.music");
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
        super.onRequestPermissionsResult(cod, perms, res);
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        js("__novaPermissao", cod == 2 ? "contatos" : cod == 3 ? "ligar" : "microfone", ok ? "sim" : "nao");
    }

    private static String nome(String p) { return "gemini".equals(p) ? "gemini" : "groq"; }

    private void js2(String id, int status, String txt) {
        final String code = "window.__novaResp&&window.__novaResp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(txt == null ? "" : txt) + ")";
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }
}
