package com.nova.carro;

import java.util.*;

/** Regras da vigia da zona azul no celular (ZonaRegras) e os passos da leitura (ZonaLeitor), sem Android. Rodado por test/zona-celular.test.js. */
public class ZonaTeste {
    static int n = 0; static void ok(boolean b, String m) { n++; if (!b) { System.err.println("FALHOU: " + m); System.exit(1); } }
    static void igual(Object a, Object b, String m) { ok(Objects.equals(a, b), m + " (veio " + a + ", era " + b + ")"); }
    static final long M = 60_000L, H = 60 * M; static final long T0 = ZonaRegras.quando("28/12/2026 09:46");
    static Map<String, String> l(String id, String placa, long t, String sit) { Map<String, String> m = new HashMap<>(); Calendar c = Calendar.getInstance(); c.setTimeInMillis(t); m.put("aviso", id); m.put("placa", placa); m.put("data", String.format("%02d/%02d/%d\n%02d:%02d", c.get(5), c.get(2) + 1, c.get(1), c.get(11), c.get(12))); m.put("situacao", sit); m.put("local", "Rua A"); return m; }
    static String tipos(List<ZonaRegras.Ev> e) { StringBuilder b = new StringBuilder(); for (ZonaRegras.Ev x : e) b.append(b.length() > 0 ? "," : "").append(x.tipo); return b.toString(); }
    static ZonaRegras.Estado novo(String... p) { ZonaRegras.Estado e = new ZonaRegras.Estado(); for (int i = 0; i < p.length; i++) igual(ZonaRegras.incluir(e, p[i], i == 0 ? "Gol" : "Saveiro"), "", "incluir"); return e; }

    public static void main(String[] a) {
        regras(); prazo(); falhas(); fim(); leitor(); fixa(); System.out.println("ok " + n);
    }
    static void regras() {
        ZonaRegras.Estado e = novo("abc1d23", "XYZ-1234"); igual(e.carros.get(0).placa, "ABC-1D23", "placa arrumada"); ok(!ZonaRegras.incluir(e, "123", "").isEmpty(), "placa ruim recusada"); igual(e.carros.size(), 2, "sem repetir");
        igual(ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0), 1, "liga"); igual(e.v.ate, T0 + 4 * H, "4 horas"); igual(ZonaRegras.ultima(e.v), 0L, "ainda não conferiu");
        // primeira leitura: aviso de ontem não toca, só conta; o de 3 minutos atrás toca
        List<ZonaRegras.Ev> ev = ZonaRegras.leitura(e, "ABC-1D23", List.of(l("AV1", "ABC1D23", T0 - 24 * H, "Aguardando"), l("AV2", "ABC1D23", T0 - 24 * H, "Regularizado"), l("AV3", "ABC1D23", T0 - 3 * M, "Aguardando")), T0);
        igual(tipos(ev), "LIGA", "só o recente toca"); igual(e.v.antigos, 1, "um antigo"); igual(e.avisos.get(0).lim, T0 + 7 * M, "10 min desde o aviso"); igual(e.avisos.get(0).local, "Rua A", "local");
        igual(tipos(ZonaRegras.leitura(e, "ABC-1D23", List.of(l("AV3", "ABC1D23", T0 - 3 * M, "Aguardando")), T0 + 2 * M)), "", "o mesmo aviso não toca duas vezes");
        igual(tipos(ZonaRegras.leitura(e, "ABC-1D23", List.of(l("AV3", "ABC1D23", T0 - 3 * M, "Cancelado")), T0 + 4 * M)), "RESOLVEU", "resolvido no site"); igual(e.avisos.get(0).fim, "ok", "marcado");
        igual(tipos(ZonaRegras.leitura(e, "ABC-1D23", List.of(l("AV9", "XYZ1234", T0, "Aguardando")), T0 + 5 * M)), "", "linha de outra placa não conta"); ok(!e.vistos.contains("AV9"), "e não some para o outro carro");
        // outro carro entra no meio e confere já
        igual(ZonaRegras.estacionar(e, List.of("XYZ-1234"), 0, T0 + H), 1, "junta"); igual(e.v.ate, T0 + 5 * H, "estende"); ZonaRegras.rodadaOk(e, T0 + H); igual(e.v.prox, T0 + H, "o carro novo não espera 2 minutos");
        igual(tipos(ZonaRegras.leitura(e, "XYZ-1234", List.of(l("AV9", "XYZ1234", T0 + H, "Aguardando")), T0 + H)), "LIGA", "aviso do outro carro"); ZonaRegras.rodadaOk(e, T0 + H); igual(e.v.prox, T0 + H + 2 * M, "depois, de 2 em 2");
        ok(ZonaRegras.sair(e, "XYZ-1234", T0 + 2 * H), "sai um"); igual(e.v.placas, List.of("ABC-1D23"), "fica o outro"); ok(e.avisos.stream().noneMatch(x -> x.placa.equals("XYZ-1234")), "avisos dele somem"); ok(ZonaRegras.sair(e, "", T0 + 3 * H), "sai"); ok(e.v == null, "desligou"); igual(e.hist.size(), 2, "histórico"); ok(!ZonaRegras.sair(e, "", T0), "já estava desligada");
        ZonaRegras.estacionar(e, List.of("ABC-1D23"), 0, T0 + 5 * H); ZonaRegras.tirar(e, "ABC-1D23", T0 + 5 * H); ok(e.v == null && e.carros.size() == 1, "tirar o carro para a vigia dele");
    }
    static void prazo() {
        ZonaRegras.Estado e = novo("ABC1D23"); ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0); ZonaRegras.leitura(e, "ABC1D23", List.of(), T0);
        ZonaRegras.leitura(e, "ABC1D23", List.of(l("AV5", "", T0 + 60 * M, "Aguardando")), T0 + 61 * M); igual(tipos(ZonaRegras.tique(e, T0 + 62 * M)), "", "ainda não"); igual(tipos(ZonaRegras.tique(e, T0 + 63 * M)), "LIGA", "não abriu: chama de novo em 2 min"); igual(tipos(ZonaRegras.tique(e, T0 + 64 * M)), "", "sem repetir");
        e.avisos.get(0).viu = true; igual(tipos(ZonaRegras.tique(e, T0 + 69 * M)), "", "viu: não chama"); igual(tipos(ZonaRegras.tique(e, T0 + 70 * M)), "PRAZO", "passou"); igual(tipos(ZonaRegras.tique(e, T0 + 71 * M)), "", "uma vez só");
        // celular desligado: ao voltar acha um aviso vencido
        igual(tipos(ZonaRegras.leitura(e, "ABC1D23", List.of(l("AV6", "ABC1D23", T0 + 80 * M, "Aguardando")), T0 + 100 * M)), "TARDE", "vencido avisa sem tocar como chamada");
        ZonaRegras.leitura(e, "ABC1D23", List.of(l("AV7", "ABC1D23", T0 + 200 * M, "Aguardando")), T0 + 101 * M); igual(e.avisos.get(0).lim, T0 + 111 * M, "relógio do site adiantado não estica o prazo");
        Map<String, String> s = l("AV8", "ABC1D23", T0, "Aguardando"); s.put("data", "?"); ZonaRegras.leitura(e, "ABC1D23", List.of(s), T0 + 102 * M); igual(e.avisos.get(0).lim, T0 + 112 * M, "sem data legível conta de agora");
    }
    static void falhas() {
        ZonaRegras.Estado e = novo("ABC1D23"); e.entrou = true; ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0); ZonaRegras.leitura(e, "ABC1D23", List.of(), T0); ZonaRegras.rodadaOk(e, T0);
        igual(tipos(ZonaRegras.falha(e, "net", T0 + 2 * M)), "", "1ª sem internet: só na tela"); igual(e.v.prox, T0 + 2 * M + 30_000, "tenta em 30 s"); igual(tipos(ZonaRegras.falha(e, "net", T0 + 3 * M)), "FALHA", "2ª avisa"); igual(tipos(ZonaRegras.falha(e, "net", T0 + 4 * M)), "", "sem repetir");
        ok(e.entrou, "sem internet não é sem login"); igual(tipos(ZonaRegras.falha(e, "login", T0 + 5 * M)), "FALHA", "login avisa já, mesmo depois do outro"); ok(!e.entrou, "precisa entrar"); igual(e.v.falhaDesde, T0 + 2 * M, "desde a primeira");
        ZonaRegras.leitura(e, "ABC1D23", List.of(), T0 + 6 * M); igual(tipos(ZonaRegras.rodadaOk(e, T0 + 6 * M)), "VOLTOU", "voltou"); igual(e.v.falha, "", "limpo"); ok(e.entrou, "entrou de novo"); igual(tipos(ZonaRegras.falha(e, "site", T0)) + tipos(ZonaRegras.falha(e, "site", T0)) + tipos(ZonaRegras.falha(e, "site", T0)), "FALHA", "site: só na 3ª");
    }
    static void fim() {
        ZonaRegras.Estado e = novo("ABC1D23"); ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0); long f = T0 + 4 * H; igual(tipos(ZonaRegras.tique(e, f - 11 * M)), "", "cedo"); igual(tipos(ZonaRegras.tique(e, f - 10 * M)), "PERGUNTA", "10 min antes"); igual(tipos(ZonaRegras.tique(e, f - 9 * M)), "", "uma vez"); igual(tipos(ZonaRegras.tique(e, f)), "ESTENDEU", "+1 h"); igual(tipos(ZonaRegras.tique(e, f + 50 * M)), "PERGUNTA", "pergunta de novo"); igual(tipos(ZonaRegras.tique(e, f + 60 * M)), "ESTENDEU", "+1 h"); ZonaRegras.tique(e, f + 110 * M); igual(tipos(ZonaRegras.tique(e, f + 120 * M)), "FIM", "acaba"); ok(e.v == null, "desligou");
        ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0); ZonaRegras.tique(e, f - 10 * M); ZonaRegras.mais(e, f - 5 * M); igual(e.v.ate, f + 4 * H, "ainda estou = mais 4 h"); igual(tipos(ZonaRegras.tique(e, f)), "", "sem fim"); ZonaRegras.tiquete(e, 1, f); igual(tipos(ZonaRegras.tique(e, f + 49 * M)), "", "tíquete cedo"); igual(tipos(ZonaRegras.tique(e, f + 50 * M)), "TIQUETE", "10 min antes do tíquete"); igual(tipos(ZonaRegras.tique(e, f + 51 * M)), "", "uma vez");
        ZonaRegras.estacionar(e, List.of("ABC1D23"), 0, T0); igual(tipos(ZonaRegras.tique(e, T0 + 30 * H)), "FIM", "celular desligado até o dia seguinte: não ressuscita a vigia"); e.horas = 2; ZonaRegras.estacionar(e, List.of("ABC1D23"), 99, T0); igual(e.v.ate, T0 + 12 * H, "no máximo 12 h");
    }

    /** página de mentira: responde o que está na fila, com um relógio próprio */
    static class Pag implements ZonaLeitor.Pagina {
        final Deque<String> r = new ArrayDeque<>(); final PriorityQueue<Object[]> q = new PriorityQueue<>((x, y) -> { int c = Long.compare((long) x[0], (long) y[0]); return c != 0 ? c : Integer.compare((int) x[2], (int) y[2]); }); long t = 0; int s = 0; List<String> abertas = new ArrayList<>(); String url = "https://www.estacionamentofacil.com.br/efacil/?actusuario/regularizaV2"; List<String> cod = new ArrayList<>(); ZonaLeitor l; boolean carrega = true;
        public void abrir(String u) { abertas.add(u); if (carrega) depois(100, () -> l.pronta()); } public void js(String c, ZonaLeitor.Texto x) { cod.add(c); String v = r.isEmpty() ? "" : r.size() == 1 ? r.peek() : r.poll(); if ("MUDO".equals(v)) return; x.veio(v); } public void depois(long ms, Runnable f) { q.add(new Object[]{t + ms, f, s++}); } public String url() { return url; }
        void roda() { while (!q.isEmpty()) { Object[] x = q.poll(); t = (long) x[0]; ((Runnable) x[1]).run(); } }
    }
    static String le(Pag p, String... resp) { for (String x : resp) p.r.add(x.replace('|', '\u0002').replace('#', '\u0003').replace('~', '\u0004')); String[] f = {"nada"}; p.l = new ZonaLeitor(p, "X(__PLACA__,__PESQUISAR__)", "estacionamentofacil.com.br"); p.l.ler("ABC-1D23", p.url, new ZonaLeitor.Fim() { public void ok(List<Map<String, String>> l) { f[0] = "ok " + l.size(); } public void falha(String t, String d) { f[0] = t; } }); p.roda(); ok(!p.l.ocupado(), "terminou"); return f[0]; }
    static void leitor() {
        Pag p = new Pag(); igual(le(p, "nz=1|clicou=1", "nz=1|mesma=1|semResultado=1", "nz=1#AV1~d~ABC1D23~r~m~Aguardando"), "ok 1", "clica, espera mudar, lê"); igual(p.cod.get(0), "X('ABC-1D23',true)", "pesquisa"); igual(p.cod.get(1), "X('ABC-1D23',false)", "depois só lê");
        igual(le(new Pag(), "nz=1|clicou=1", "nz=1#AV1~d~XYZ1234~r~m~s", "nz=1#AV2~d~ABC1D23~r~m~s#AV3~d~ABC1D23~r~m~s"), "ok 2", "tabela do outro carro não vale"); igual(le(new Pag(), "nz=1|clicou=1", "nz=1|mesma=1|semResultado=1"), "ok 0", "nenhum registro nos dois carros"); igual(le(new Pag(), "nz=1|clicou=1", "nz=1#AV1~d~XYZ1234~r~m~s"), "site", "só outra placa: não confirma");
        igual(le(new Pag(), "nz=1|pw=1"), "login", "senha"); igual(le(new Pag(), "nz=1|semPraca=1"), "login", "sem cidade"); igual(le(new Pag(), "nz=1|clicou=1", "nz=1|pw=1"), "login", "caiu no clique"); igual(le(new Pag(), "nz=1|clicou=1", "MUDO", "nz=1|semResultado=1"), "ok 0", "página que some no meio não trava"); igual(le(new Pag(), ""), "site", "não respondeu");
        p = new Pag(); p.carrega = false; igual(le(p), "site", "não abriu"); p = new Pag(); String m = "nz=1|menu=https://www.estacionamentofacil.com.br/efacil/?x"; igual(le(p, m, m, m, m, m, m, m, m, "nz=1|clicou=1", "nz=1|semResultado=1"), "ok 0", "entra pelo menu Regularizar"); igual(p.abertas.size(), 2, "abriu o menu"); p = new Pag(); p.url = "https://www.estacionamentofacil.com.br/efacil/regulariza"; igual(le(p, "nz=1|campo=1"), "site", "sem botão");
        ok(ZonaLeitor.hostOk("https://www.estacionamentofacil.com.br/efacil/?a/b", "estacionamentofacil.com.br"), "host"); ok(!ZonaLeitor.hostOk("https://estacionamentofacil.com.br.golpe.com/", "estacionamentofacil.com.br") && !ZonaLeitor.hostOk("http://www.estacionamentofacil.com.br/", "estacionamentofacil.com.br") && !ZonaLeitor.hostOk("https://golpeestacionamentofacil.com.br/", "estacionamentofacil.com.br"), "endereço parecido não passa");
    }
    static String bot(FixaRegras.Modelo m) { StringBuilder b = new StringBuilder(); for (FixaRegras.Botao x : m.botoes) b.append(b.length() > 0 ? "," : "").append(x.rotulo).append(":").append(x.acao); return b.toString(); }
    /** a notificação fixa (FixaRegras): o que aparece em cada situação */
    static void fixa() {
        List<FixaRegras.Item> ag = new ArrayList<>(); ZonaRegras.Estado e = novo("abc1d23"); FixaRegras.Modelo m = FixaRegras.montar(e, ag, "", T0);
        igual(m.grande, "Livre", "sem nada"); igual(bot(m), "Zona azul:zona,Falar:ouvir,Sair:sair", "sem login, leva à tela"); igual(m.barra, -1, "sem barra"); e.entrou = true; igual(bot(FixaRegras.montar(e, ag, "", T0)), "Estacionei:estacionei,Falar:ouvir,Sair:sair", "um carro marca direto");
        ag.add(new FixaRegras.Item(T0 - H, false, "Passou")); ag.add(new FixaRegras.Item(ZonaRegras.quando("29/12/2026 09:00"), false, "Dentista")); m = FixaRegras.montar(e, ag, "", T0); igual(m.grande + "|" + m.sub, "09:00|Dentista, amanhã", "próximo da agenda"); ok(m.pessoal, "compromisso é pessoal");
        ag.add(new FixaRegras.Item(ZonaRegras.quando("28/12/2026 00:00"), true, "Folga")); m = FixaRegras.montar(e, ag, "", T0); igual(m.grande + "|" + m.sub, "Hoje|Folga, o dia todo", "dia inteiro"); ag.clear(); ag.add(new FixaRegras.Item(ZonaRegras.quando("02/01/2027 00:00"), true, "Viagem")); igual(FixaRegras.montar(e, ag, "", T0).grande, "02/01", "outro ano"); ag.clear(); ag.add(new FixaRegras.Item(ZonaRegras.quando("02/01/2027 15:30"), false, "Viagem")); igual(FixaRegras.montar(e, ag, "", T0).sub, "Viagem, sáb 02/01", "dia da semana");
        ZonaRegras.estacionar(e, List.of("ABC1D23"), 2, T0); m = FixaRegras.montar(e, ag, "", T0 + 71 * M); igual(m.rotulo + "|" + m.grande + "|" + m.sub + "|" + m.curta + "|" + m.barra, "Gol na vaga até|11:46|Faltam 49 min. Conferindo…|Gol na vaga, faltam 49 min|59", "na vaga"); igual(bot(m), "Saí da vaga:sai,Falar:ouvir,Sair:sair", "botões na vaga"); ok(!m.pessoal, "zona aparece na tela bloqueada");
        String k = m.chave; igual(FixaRegras.montar(e, ag, "", T0 + 73 * M).chave, k, "só o minuto mudou"); e.v.ult.put("ABC-1D23", T0 + 70 * M); m = FixaRegras.montar(e, ag, "", T0 + 73 * M); ok(!m.chave.equals(k), "conferiu: muda"); igual(m.sub, "Faltam 47 min. Conferi às 10:56, sem aviso.", "conferiu");
        m = FixaRegras.montar(e, ag, "sair", T0 + 73 * M); igual(bot(m), "Parar e sair:sair_mesmo,Continuar:ficar", "Sair com o carro na vaga avisa antes"); e.v.falha = "login"; m = FixaRegras.montar(e, ag, "", T0 + 73 * M); igual(bot(m), "Entrar:zona,Saí da vaga:sai,Sair:sair", "login caiu: ainda dá para dizer que saiu"); ok(m.sub.startsWith("Não vejo"), "não finge que está vendo"); e.v.falha = "";
        ZonaRegras.Aviso a = new ZonaRegras.Aviso(); a.placa = "ABC-1D23"; a.t = T0 + 72 * M; a.lim = a.t + 10 * M; e.avisos.add(a); m = FixaRegras.montar(e, ag, "", T0 + 73 * M); igual(m.rotulo + "|" + m.grande + "|" + m.sub, "Aviso no Gol, resolva até|11:08|Faltam 9 min.", "aviso aberto manda na tela"); igual(m.botoes.get(0).rotulo, "Ver o aviso", "botão do aviso");
        igual(FixaRegras.falta(0) + "," + FixaRegras.falta(61 * M) + "," + FixaRegras.falta(2 * H), "1 min,1 h 1 min,2 h", "tempo que falta");
        e = novo("abc1d23", "XYZ-1234"); e.entrou = true; igual(FixaRegras.montar(e, ag, "", T0).botoes.get(0).acao, "carros", "dois carros: pergunta"); igual(bot(FixaRegras.montar(e, ag, "carros", T0)), "Gol:estacionei,Saveiro:estacionei,Os dois:estacionei", "escolha"); igual(FixaRegras.montar(e, ag, "carros", T0).botoes.get(1).placa, "XYZ-1234", "o carro certo");
        // o app só da zona azul
        FixaRegras.soZona = true; e = novo("abc1d23"); igual(bot(FixaRegras.montar(e, ag, "", T0)), "Preparar:zona,Sair:sair", "só zona: falta preparar"); e.entrou = true; m = FixaRegras.montar(e, ag, "", T0); igual(m.grande + "|" + bot(m), "Estacionou?|Estacionei:estacionei,Sair:sair", "só zona: sem agenda nem falar"); ZonaRegras.estacionar(e, List.of("ABC1D23"), 2, T0); igual(bot(FixaRegras.montar(e, ag, "", T0)), "Saí da vaga:sai,Mais tempo:mais,Sair:sair", "só zona: mais tempo"); FixaRegras.soZona = false;
    }
}
