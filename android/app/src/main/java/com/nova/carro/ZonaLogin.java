package com.nova.carro;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

/** O site da zona azul aberto dentro da NOVA, para ELE entrar na conta. A NOVA não lê, não digita e não guarda a senha:
 *  só pergunta à página se a pesquisa por placa apareceu (sinal de que o login deu certo). A conta fica aberta neste celular. */
public class ZonaLogin extends Activity {
    private static final String JS = "(function(){var v=function(e){return !!e&&e.offsetParent!==null},n=function(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')};if([].some.call(document.querySelectorAll('input[type=password]'),v))return 0;"
            + "if(/selecione\\W+pracas de estacionamento/.test(n(document.body?document.body.innerText:'').replace(/\\s+/g,' ')))return 0;"
            + "var c=[].some.call(document.querySelectorAll('input'),function(i){return v(i)&&/placa/i.test((i.name||'')+' '+(i.id||'')+' '+(i.placeholder||''))}),b=[].some.call(document.querySelectorAll('button,input[type=submit],input[type=button],a'),function(x){return v(x)&&/pesquisar/i.test(x.innerText||x.value||'')});return c&&b?2:1})()";
    private WebView web; private boolean avisou = false, entrou = false;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); final boolean ver = getIntent().getBooleanExtra("ver", false); float dp = getResources().getDisplayMetrics().density;
        LinearLayout raiz = new LinearLayout(this); raiz.setOrientation(LinearLayout.VERTICAL); raiz.setBackgroundColor(Color.BLACK);
        LinearLayout barra = new LinearLayout(this); barra.setGravity(Gravity.CENTER_VERTICAL); barra.setPadding((int) (18 * dp), (int) (6 * dp), (int) (8 * dp), (int) (6 * dp));
        TextView t = new TextView(this); t.setText(ver ? "Site da zona azul" : "Entre na sua conta. A NOVA não vê a senha."); t.setTextColor(Color.WHITE); t.setTextSize(16); barra.addView(t, new LinearLayout.LayoutParams(0, -2, 1f));
        Button ok = new Button(this); ok.setText(ver ? "Fechar" : "Já entrei"); ok.setAllCaps(false); ok.setTextColor(Color.BLACK); ok.setTextSize(16); ok.setBackgroundColor(Color.WHITE); ok.setStateListAnimator(null); barra.addView(ok, new LinearLayout.LayoutParams(-2, (int) (46 * dp)));
        raiz.addView(barra); web = new WebView(this); Vigia.ajustar(web); web.getSettings().setBuiltInZoomControls(true); web.getSettings().setDisplayZoomControls(false); raiz.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(raiz);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame() || ZonaLeitor.hostOk(r.getUrl().toString(), Zona.DOMINIO)) return false;
                try { if ("https".equals(r.getUrl().getScheme())) startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {} return true;   // outro site: no navegador
            }
            @Override public void onPageFinished(WebView v, String u) { v.evaluateJavascript(JS, r -> { if ("2".equals(r) && !entrou) { entrou = true; CookieManager.getInstance().flush(); if (!ver) { Zona.fazer(ZonaLogin.this, "entrou", new JSONObject()); Toast.makeText(ZonaLogin.this, "Pronto, você entrou.", Toast.LENGTH_LONG).show(); finish(); } } }); }
        });
        ok.setOnClickListener(v -> { if (ver || entrou) { finish(); return; } CookieManager.getInstance().flush();
            web.evaluateJavascript(JS, r -> { if ("0".equals(r) || avisou) { if (avisou) { finish(); return; } avisou = true; Toast.makeText(this, "Ainda parece que falta entrar. Se já entrou, toque de novo em Já entrei.", Toast.LENGTH_LONG).show(); } else { avisou = true; web.loadUrl(Zona.PORTAL); } }); });
        web.loadUrl(Zona.PORTAL);
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onDestroy() { try { web.destroy(); } catch (Exception ignored) {} super.onDestroy(); }
}
