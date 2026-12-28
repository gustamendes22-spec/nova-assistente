package com.nova.carro;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Lê os avisos de uma placa no site da zona azul, nos mesmos passos do PC (src/zonaportal.js → lerPortal1):
 *  abre a tela de regularização, preenche a placa, clica em Pesquisar e só aceita a tabela que mudou depois do clique.
 *  Sem Android aqui dentro: a página de verdade (WebView) entra pela interface, e o teste usa um navegador no lugar. */
final class ZonaLeitor {
    interface Texto { void veio(String s); }
    interface Pagina { void abrir(String url); void js(String codigo, Texto t); void depois(long ms, Runnable r); String url(); }
    interface Fim { void ok(List<Map<String, String>> linhas); void falha(String tipo, String detalhe); }   // tipo: login | net | site

    private final Pagina pg; private final String modelo, dominio; private Fim fim; private String placa = ""; private int fase = 0, vez = 0, volta = 0; private boolean menuUsado, estranha;
    ZonaLeitor(Pagina p, String modelo, String dominio) { pg = p; this.modelo = modelo; this.dominio = dominio; }

    static boolean hostOk(String u, String dominio) { try { java.net.URI x = new java.net.URI(u.replaceAll("[\\s|\\[\\]{}^`\"<>\\\\]", "_")); String h = x.getHost(); return h != null && ("https".equals(x.getScheme()) || dominio.matches("[\\d.]+")) && (h.equalsIgnoreCase(dominio) || h.toLowerCase().endsWith("." + dominio)); } catch (Exception e) { return false; } }
    boolean ocupado() { return fim != null; }

    void ler(String placa, String url, Fim f) {
        if (fim != null) return; if (ZonaRegras.placaOk(placa) == null || !hostOk(url, dominio)) { f.falha("site", "endereço ou placa inesperados"); return; }
        this.placa = placa; fim = f; fase = 1; vez = 0; menuUsado = false; estranha = false; final int v = ++volta;
        pg.depois(45_000, () -> { if (v == volta && fase == 1) acaba("site", "a página não abriu em 45 s"); });
        pg.abrir(url);
    }
    /** a página (ou a seguinte, num desvio) terminou de carregar */
    void pronta() { if (fase == 1) { fase = 2; vez = 0; passo(800); } }
    void erro(String tipo, String detalhe) { if (fase == 1 || fase == 2) acaba(tipo, detalhe); }
    void cancela() { fim = null; fase = 0; volta++; }

    private void passo(long ms) { final int v = volta; pg.depois(ms, () -> { if (v != volta || fim == null) return; 
        final boolean[] veio = {false}; Texto t = s -> { if (veio[0]) return; veio[0] = true; if (v == volta && fim != null) { if (fase == 2) procurar(s); else if (fase == 3) resultado(s); } };
        pg.js(codigo(fase == 2), t); pg.depois(5000, () -> t.veio(null)); }); }                      // a página pode sumir no meio da navegação e nunca responder
    private String codigo(boolean pesquisar) { return modelo.replace("__PLACA__", "'" + placa + "'").replace("__PESQUISAR__", String.valueOf(pesquisar)); }

    /** resposta do script: "chave=valor" separados por \u0002, depois as linhas da tabela (\u0003) com as células (\u0004) */
    static final class R { Map<String, String> f = new LinkedHashMap<>(); List<Map<String, String>> linhas = new ArrayList<>(); boolean e(String k) { return "1".equals(f.get(k)); } }
    static final String[] COL = {"aviso", "data", "placa", "local", "motivo", "situacao"};
    static R partir(String s) {
        if (s == null || !s.startsWith("nz")) return null; R r = new R(); String[] b = s.split("\u0003", -1);
        for (String x : b[0].split("\u0002")) { int i = x.indexOf('='); if (i > 0) r.f.put(x.substring(0, i), x.substring(i + 1)); }
        for (int i = 1; i < b.length; i++) { String[] c = b[i].split("\u0004", -1); Map<String, String> l = new LinkedHashMap<>(); for (int k = 0; k < COL.length; k++) l.put(COL[k], k < c.length ? c[k] : ""); r.linhas.add(l); }
        return r;
    }

    private void procurar(String s) {
        R r = partir(s); vez++;
        if (r == null) { if (vez >= 8) acaba("site", "a página não respondeu"); else passo(1000); return; }
        if (r.e("pw") || r.e("semPraca")) { acaba("login", r.e("pw") ? "pediu a senha" : "sem cidade"); return; }
        if (r.e("clicou")) { fase = 3; vez = 0; passo(1000); return; }
        if (!r.linhas.isEmpty() || r.e("semResultado")) { deu(r.linhas); return; }
        String menu = r.f.get("menu");
        if (vez >= 8 && !r.e("campo") && !r.e("botao") && !menuUsado && menu != null && hostOk(menu, dominio)) {       // o site lembra a última tela: entra pelo menu, como ele faria
            menuUsado = true; fase = 1; final int v = ++volta; pg.depois(45_000, () -> { if (v == volta && fase == 1) acaba("site", "a página não abriu em 45 s"); }); pg.abrir(menu); return; }
        if (vez < 8) { passo(1000); return; }
        String u = String.valueOf(pg.url()).toLowerCase();
        if (!r.e("campo") && !r.e("botao") && (u.matches(".*(login|entrar|acesso|autentic).*") || !u.contains("regulariza"))) acaba("login", "o site abriu outra tela");
        else acaba("site", "não achei a pesquisa da placa");
    }
    private void resultado(String s) {
        R r = partir(s); vez++; if (r != null) {
            if (r.e("pw")) { acaba("login", "pediu a senha"); return; }
            boolean nossa = false, outra = false; for (Map<String, String> l : r.linhas) { String p = ZonaRegras.so(l.get("placa")); if (p.isEmpty()) continue; if (p.equals(ZonaRegras.so(placa))) nossa = true; else outra = true; }
            boolean deOutra = outra && !nossa, tem = !r.linhas.isEmpty() || r.e("semResultado"); estranha = deOutra;
            if (!r.e("mesma") && !deOutra) { if (tem) { deu(r.linhas); return; } if (r.e("semPraca")) { acaba("login", "sem cidade"); return; } }
            if (vez >= 15 && r.e("mesma") && tem && !outra) { deu(r.linhas); return; }                 // respondeu igual (ex.: "nenhum registro" nos dois carros)
        }
        if (vez >= 15) acaba("site", estranha ? "a tabela era de outra placa" : "a pesquisa não respondeu a tempo"); else passo(1000);
    }
    private void deu(List<Map<String, String>> l) { Fim f = fim; cancela(); f.ok(l); }
    private void acaba(String tipo, String d) { Fim f = fim; cancela(); if (f != null) f.falha(tipo, d); }
}
