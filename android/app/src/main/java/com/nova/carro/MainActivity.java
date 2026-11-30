package com.nova.carro;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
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

        tts = new TextToSpeech(this, st -> {
            if (st != TextToSpeech.SUCCESS) return;
            int r = tts.setLanguage(new Locale("pt", "BR"));
            ttsPronto = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { js("__novaFala", "inicio", null); }
                @Override public void onDone(String id) { js("__novaFala", "fim", null); }
                @Override public void onError(String id) { js("__novaFala", "erro", null); }
            });
        });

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
        @JavascriptInterface public String versao() { return "0.1.0"; }
        @JavascriptInterface public boolean temChave(String p) { return cofre.tem(nome(p)); }
        @JavascriptInterface public void salvarChave(String p, String v) { try { if (v != null && v.trim().length() > 10) cofre.salvar(nome(p), v.trim()); } catch (Exception ignored) {} }
        @JavascriptInterface public void apagarChave(String p) { cofre.apagar(nome(p)); }
        @JavascriptInterface public void ouvir() { runOnUiThread(MainActivity.this::ouvirAgora); }
        @JavascriptInterface public void pararOuvir() { runOnUiThread(() -> { if (rec != null) rec.stopListening(); }); }
        @JavascriptInterface public void calar() { if (tts != null) tts.stop(); }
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

    private static String nome(String p) { return "gemini".equals(p) ? "gemini" : "groq"; }

    private void js2(String id, int status, String txt) {
        final String code = "window.__novaResp&&window.__novaResp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(txt == null ? "" : txt) + ")";
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }
}
