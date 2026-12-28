package com.nova.carro;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Zona azul no celular: as regras da vigia, sem nada do Android (por isso são testadas em test/zona-celular.test.js).
 *  Quem lê o site é o ZonaLeitor; quem guarda, toca e mostra são Zona e Vigia. Não paga nem emite nada. */
final class ZonaRegras {
    static final long MIN = 60_000L, HORA = 60 * MIN, INTERVALO = 2 * MIN, RAPIDO = 30_000L, PRAZO = 10 * MIN, LIGAR_DE_NOVO = 2 * MIN;
    static final int EXTRAS = 2, MAX_CARROS = 4;

    static final class Carro { String placa, apelido; Carro(String p, String a) { placa = p; apelido = a == null ? "" : a; } String nome() { return apelido.isEmpty() ? placa : apelido; } }
    static final class Aviso { String id = "", placa = "", data = "", local = "", motivo = "", fim = ""; long t, lim, liga; boolean viu; }   // fim: "" aberto | ok | eu | tarde
    static final class Vigia {
        List<String> placas = new ArrayList<>(); LinkedHashSet<String> lidas = new LinkedHashSet<>(); LinkedHashMap<String, Long> ult = new LinkedHashMap<>();
        long desde, ate, prox, tiq, falhaDesde; int extras, falhas, antigos; boolean perg, tiqAv, avisouFalha; String falha = "";   // falha: "" | net | login | site
    }
    static final class Estado {
        List<Carro> carros = new ArrayList<>(); Vigia v; List<Aviso> avisos = new ArrayList<>(); LinkedHashSet<String> vistos = new LinkedHashSet<>();
        List<String[]> hist = new ArrayList<>(); int horas = 4; boolean som = true, entrou = false; String diag = "";
    }
    /** o que aconteceu, para o Vigia tocar ou mostrar */
    static final class Ev { final String tipo; final Aviso aviso; Ev(String t, Aviso a) { tipo = t; aviso = a; } }

    static String so(String p) { return p == null ? "" : p.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", ""); }
    static String placaOk(String p) { String s = so(p); return s.matches("[A-Z]{3}\\d[A-Z0-9]\\d{2}") ? s.substring(0, 3) + "-" + s.substring(3) : null; }
    static String norm(String s) { return s == null ? "" : java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim(); }
    static boolean resolvido(String sit) { return Pattern.compile("regulariz|cancelad|pago|quitad").matcher(norm(sit)).find(); }
    static String hm(long t) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(t); return String.format(Locale.ROOT, "%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)); }
    /** "29/11/2026 14:32" (com espaço ou quebra de linha no meio) no horário do aparelho; 0 se não der para ler */
    static long quando(String s) {
        Matcher m = Pattern.compile("(\\d{2})/(\\d{2})/(\\d{4})\\D+(\\d{1,2}):(\\d{2})").matcher(s == null ? "" : s); if (!m.find()) return 0;
        Calendar c = Calendar.getInstance(); c.clear(); c.set(Integer.parseInt(m.group(3)), Integer.parseInt(m.group(2)) - 1, Integer.parseInt(m.group(1)), Integer.parseInt(m.group(4)), Integer.parseInt(m.group(5))); return c.getTimeInMillis();
    }
    static Carro carro(Estado e, String placa) { for (Carro c : e.carros) if (so(c.placa).equals(so(placa))) return c; return null; }
    static String nome(Estado e, String placa) { Carro c = carro(e, placa); return c == null ? placa : c.nome(); }
    static String nomes(Estado e, List<String> l) { StringBuilder b = new StringBuilder(); for (int i = 0; i < l.size(); i++) b.append(i == 0 ? "" : i == l.size() - 1 ? " e " : ", ").append(nome(e, l.get(i))); return b.toString(); }
    /** a conferência mais antiga entre os carros vigiados: é ela que diz até quando dá para confiar */
    static long ultima(Vigia v) { long m = Long.MAX_VALUE; for (String p : v.placas) { Long u = v.ult.get(p); if (u == null) return 0; m = Math.min(m, u); } return m == Long.MAX_VALUE ? 0 : m; }

    static String incluir(Estado e, String placa, String apelido) {
        String p = placaOk(placa); if (p == null) return "Placa inválida. Exemplo: ABC1D23.";
        Carro c = carro(e, p); String a = apelido == null ? "" : apelido.trim(); if (a.length() > 30) a = a.substring(0, 30);
        if (c != null) { if (!a.isEmpty()) c.apelido = a; return ""; }
        if (e.carros.size() >= MAX_CARROS) return "Cabem até " + MAX_CARROS + " carros."; e.carros.add(new Carro(p, a)); return "";
    }
    static void tirar(Estado e, String placa, long agora) { Carro c = carro(e, placa); if (c == null) return; sair(e, c.placa, agora); e.carros.remove(c); }

    /** liga a vigia (ou junta outro carro à que já está ligada). Devolve quantos carros entraram. */
    static int estacionar(Estado e, List<String> placas, double horas, long agora) {
        List<String> l = new ArrayList<>(); for (String p : placas) { Carro c = carro(e, p); if (c != null && !l.contains(c.placa)) l.add(c.placa); } if (l.isEmpty()) return 0;
        double h = Math.max(.25, Math.min(12, horas > 0 ? horas : e.horas));
        if (e.v == null) { e.v = new Vigia(); e.v.desde = agora; e.avisos.clear(); }
        int n = 0; for (String p : l) if (!e.v.placas.contains(p)) { e.v.placas.add(p); n++; }
        e.v.ate = Math.max(e.v.ate, agora + (long) (h * HORA)); e.v.perg = false; e.v.extras = 0; e.v.prox = agora; return n;
    }
    /** placa vazia = todos */
    static boolean sair(Estado e, String placa, long agora) {
        Vigia v = e.v; if (v == null) return false; Carro c = placa == null || placa.isEmpty() ? null : carro(e, placa);
        if (placa != null && !placa.isEmpty()) { if (c == null || !v.placas.contains(c.placa)) return false; if (v.placas.size() > 1) { anotar(e, nome(e, c.placa), v.desde, agora); v.placas.remove(c.placa); v.lidas.remove(c.placa); v.ult.remove(c.placa); for (int i = e.avisos.size() - 1; i >= 0; i--) if (so(e.avisos.get(i).placa).equals(so(c.placa))) e.avisos.remove(i); return true; } }
        anotar(e, nomes(e, v.placas), v.desde, agora); e.v = null; e.avisos.clear(); return true;
    }
    private static void anotar(Estado e, String n, long de, long ate) { e.hist.add(0, new String[]{n, String.valueOf(de), String.valueOf(ate)}); while (e.hist.size() > 12) e.hist.remove(e.hist.size() - 1); }
    static void mais(Estado e, long agora) { Vigia v = e.v; if (v == null) return; v.ate = Math.max(v.ate, agora) + (v.perg || v.extras > 0 ? Math.max(1, e.horas) : 1) * HORA; v.ate = Math.min(v.ate, agora + 12 * HORA); v.perg = false; v.extras = 0; }
    static void tiquete(Estado e, double horas, long agora) { Vigia v = e.v; if (v == null) return; v.tiq = horas > 0 ? agora + (long) (Math.min(12, horas) * HORA) : 0; v.tiqAv = false; }

    /** o site respondeu com a tabela desta placa */
    static List<Ev> leitura(Estado e, String placa, List<Map<String, String>> linhas, long agora) {
        List<Ev> ev = new ArrayList<>(); Vigia v = e.v; Carro c = carro(e, placa); if (v == null || c == null || !v.placas.contains(c.placa)) return ev;
        boolean primeira = !v.lidas.contains(c.placa);
        for (Map<String, String> l : linhas) {
            String id = val(l, "aviso"), pl = so(val(l, "placa")), sit = val(l, "situacao"); if (id.isEmpty() || (!pl.isEmpty() && !pl.equals(so(c.placa)))) continue;
            Aviso a = null; for (Aviso x : e.avisos) if (x.id.equals(id)) a = x;
            if (a != null && resolvido(sit) && !"ok".equals(a.fim)) { boolean aberto = a.fim.isEmpty(); a.fim = "ok"; if (aberto) ev.add(new Ev("RESOLVEU", a)); }
            if (e.vistos.contains(id)) continue; e.vistos.add(id); if (resolvido(sit)) continue;
            a = new Aviso(); a.id = id; a.placa = c.placa; a.data = val(l, "data"); a.local = val(l, "local"); a.motivo = val(l, "motivo");
            long t = quando(a.data); a.t = t > 0 ? Math.min(t, agora) : agora; a.lim = a.t + PRAZO;
            if (agora < a.lim) { a.liga = agora; e.avisos.add(0, a); ev.add(new Ev("LIGA", a)); }
            else if (primeira) v.antigos++;                                          // aviso de outro dia: conta, mas não toca
            else { a.fim = "tarde"; e.avisos.add(0, a); ev.add(new Ev("TARDE", a)); }
        }
        while (e.vistos.size() > 2000) e.vistos.remove(e.vistos.iterator().next()); while (e.avisos.size() > 8) e.avisos.remove(e.avisos.size() - 1);
        v.lidas.add(c.placa); v.ult.put(c.placa, agora); e.entrou = true;
        return ev;
    }
    private static String val(Map<String, String> l, String k) { String s = l.get(k); return s == null ? "" : s.replaceAll("\\s+", " ").trim(); }

    /** a rodada (todos os carros) terminou sem erro */
    static List<Ev> rodadaOk(Estado e, long agora) { List<Ev> ev = new ArrayList<>(); Vigia v = e.v; if (v == null) return ev; if (v.avisouFalha) ev.add(new Ev("VOLTOU", null)); v.falha = ""; v.falhas = 0; v.falhaDesde = 0; v.avisouFalha = false; v.prox = v.lidas.containsAll(v.placas) ? agora + INTERVALO : agora; return ev; }
    /** login: avisa já. Internet: na 2ª vez seguida (uns 30 s). Site fora do ar: na 3ª. */
    static List<Ev> falha(Estado e, String tipo, long agora) {
        List<Ev> ev = new ArrayList<>(); if ("login".equals(tipo)) e.entrou = false; Vigia v = e.v; if (v == null) return ev;
        if (!tipo.equals(v.falha)) { boolean pior = "login".equals(tipo); if (v.falha.isEmpty()) v.falhaDesde = agora; v.falha = tipo; v.falhas = 0; if (pior) v.avisouFalha = false; } v.falhas++;
        if (!v.avisouFalha && v.falhas >= ("login".equals(tipo) ? 1 : "net".equals(tipo) ? 2 : 3)) { v.avisouFalha = true; ev.add(new Ev("FALHA", null)); }
        v.prox = agora + (v.falhas <= 3 && !"login".equals(tipo) ? RAPIDO : INTERVALO); return ev;
    }

    /** a cada poucos segundos: prazos, perguntas e fim. A conferência em si é decidida por prox. */
    static List<Ev> tique(Estado e, long agora) {
        List<Ev> ev = new ArrayList<>(); Vigia v = e.v; if (v == null) return ev;
        for (Aviso a : e.avisos) { if (!a.fim.isEmpty()) continue;
            if (agora >= a.lim) { a.fim = "tarde"; ev.add(new Ev("PRAZO", a)); }
            else if (!a.viu && agora - a.liga >= LIGAR_DE_NOVO) { a.liga = agora; ev.add(new Ev("LIGA", a)); } }
        if (v.tiq > 0 && !v.tiqAv && agora >= v.tiq - PRAZO) { v.tiqAv = true; if (agora < v.tiq) ev.add(new Ev("TIQUETE", null)); }
        if (agora >= v.ate) {
            if (v.extras < EXTRAS && agora - v.ate < HORA) { v.extras++; v.ate += HORA; v.perg = false; ev.add(new Ev("ESTENDEU", null)); }
            else { sair(e, "", Math.min(agora, v.ate)); ev.add(new Ev("FIM", null)); }
        } else if (!v.perg && agora >= v.ate - PRAZO) { v.perg = true; ev.add(new Ev("PERGUNTA", null)); }
        return ev;
    }
    private ZonaRegras() {}
}
