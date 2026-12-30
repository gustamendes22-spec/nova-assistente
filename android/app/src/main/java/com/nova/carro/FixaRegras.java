package com.nova.carro;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

/** O que a notificação fixa mostra (modelo "Relógio"), sem nada do Android: testado em test/zona-celular.test.js. */
final class FixaRegras {
    /** o "Vigia da Vaga" (android/zona) só tem a zona azul: sem agenda e sem o botão de falar */
    static boolean soZona = false;
    static final class Item { final long q; final boolean dia; final String titulo; Item(long q, boolean dia, String t) { this.q = q; this.dia = dia; titulo = t; } }
    /** acao: ouvir | zona | sair | sair_mesmo | ficar | carros | sai | estacionei (com a placa; vazia = todos) */
    static final class Botao { final String rotulo, acao, placa; Botao(String r, String a, String p) { rotulo = r; acao = a; placa = p; } }
    static final class Modelo {
        String rotulo = "", grande = "", sub = "", curta = "", abre = "zona"; int barra = -1; long min = 0; boolean pessoal = false; final List<Botao> botoes = new ArrayList<>();
        /** muda só quando muda algo além dos minutos: com a tela apagada, não vale acordar o celular por eles */
        String chave = "";
    }

    static String falta(long ms) { long m = Math.max(1, (ms + 59_999) / 60_000L); return m < 60 ? m + " min" : m / 60 + " h" + (m % 60 == 0 ? "" : " " + m % 60 + " min"); }
    private static String faltam(long ms) { String f = falta(ms); return ("1 min".equals(f) || f.startsWith("1 h") ? "Falta " : "Faltam ") + f; }
    private static String baixo(String s) { return s.substring(0, 1).toLowerCase(Locale.ROOT) + s.substring(1); }
    static int dias(long de, long ate) { Calendar a = Calendar.getInstance(), b = Calendar.getInstance(); a.setTimeInMillis(de); b.setTimeInMillis(ate); for (Calendar c : new Calendar[]{a, b}) { c.set(Calendar.HOUR_OF_DAY, 12); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0); } return (int) Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86_400_000.0); }
    static String dia(long q, long agora) {
        int d = dias(agora, q); if (d == 0) return "hoje"; if (d == 1) return "amanhã"; Calendar c = Calendar.getInstance(); c.setTimeInMillis(q);
        return new String[]{"dom", "seg", "ter", "qua", "qui", "sex", "sáb"}[c.get(Calendar.DAY_OF_WEEK) - 1] + String.format(Locale.ROOT, " %02d/%02d", c.get(Calendar.DAY_OF_MONTH), c.get(Calendar.MONTH) + 1);
    }

    static Modelo montar(ZonaRegras.Estado e, List<Item> agenda, String modo, long agora) {
        Modelo m = new Modelo(); ZonaRegras.Vigia v = e.v;
        if (v != null) {
            String q = ZonaRegras.nomes(e, v.placas), na = v.placas.size() > 1 ? " nas vagas" : " na vaga"; ZonaRegras.Aviso a = null; for (ZonaRegras.Aviso x : e.avisos) if (x.fim.isEmpty()) a = x; long u = ZonaRegras.ultima(v), fim = a != null ? a.lim : v.ate, de = a != null ? a.t : v.desde;
            m.grande = ZonaRegras.hm(fim); m.min = Math.max(0, (fim - agora + 59_999) / 60_000L); m.barra = (int) Math.max(0, Math.min(100, 100 * (agora - de) / Math.max(1, fim - de)));
            if (a != null) { String n = ZonaRegras.nome(e, a.placa); m.rotulo = "Aviso no " + n + ", resolva até"; m.sub = faltam(fim - agora) + "."; m.curta = "Resolva o aviso no " + n; }
            else if (!v.falha.isEmpty()) { m.rotulo = q + na + " até"; m.sub = "login".equals(v.falha) ? "Não vejo os avisos. Entre na zona azul." : "Não vejo os avisos. Continuo tentando."; m.curta = "login".equals(v.falha) ? "Entre de novo na zona azul" : "Não estou vendo os avisos"; }
            else { m.rotulo = q + na + " até"; m.sub = faltam(fim - agora) + ". " + (u > 0 ? "Conferi às " + ZonaRegras.hm(u) + (e.avisos.isEmpty() ? ", sem aviso." : ".") : "Conferindo…"); m.curta = q + na + ", " + baixo(faltam(fim - agora)); }
            if ("sair".equals(modo)) { m.rotulo = "Sair também para a vigia"; m.sub = "Você deixa de receber os avisos da zona azul."; m.botoes.add(new Botao("Parar e sair", "sair_mesmo", "")); m.botoes.add(new Botao("Continuar", "ficar", "")); }
            else { boolean login = "login".equals(v.falha); if (a != null || login) m.botoes.add(new Botao(a != null ? "Ver o aviso" : "Entrar", "zona", "")); m.botoes.add(new Botao("Saí da vaga", "sai", "")); if (a == null && !login) m.botoes.add(soZona ? new Botao("Mais tempo", "mais", "") : new Botao("Falar", "ouvir", "")); m.botoes.add(new Botao("Sair", "sair", "")); }
        } else {
            m.abre = "agenda"; Item p = null; for (Item i : agenda) if ((i.dia ? dias(agora, i.q) >= 0 : i.q >= agora - 60_000L) && (p == null || i.q < p.q)) p = i;
            if (soZona) { m.abre = "zona"; m.rotulo = "Zona azul"; m.grande = "Estacionou?"; m.sub = n0(e) ? "Falta preparar o app" : "Toque quando deixar o carro na vaga"; m.curta = n0(e) ? m.sub : "Toque para marcar"; }
            else if (p == null) { m.rotulo = "Agenda"; m.grande = "Livre"; m.sub = "Nada marcado nos próximos dias"; m.curta = m.sub; }
            else { String d = dia(p.q, agora); m.pessoal = true; m.rotulo = "Próximo da agenda"; m.grande = p.dia ? (dias(agora, p.q) > 1 ? d.substring(4) : d.substring(0, 1).toUpperCase(Locale.ROOT) + d.substring(1)) : ZonaRegras.hm(p.q); m.sub = p.titulo + (p.dia ? ", o dia todo" : ", " + d); m.curta = p.dia ? p.titulo : m.sub; }
            int n = e.carros.size();
            if ("carros".equals(modo) && n > 1) { m.pessoal = false; m.rotulo = "Estacionei"; m.grande = "Qual?"; m.sub = "Escolha o carro que ficou na vaga"; for (int i = 0; i < Math.min(2, n); i++) m.botoes.add(new Botao(e.carros.get(i).nome(), "estacionei", e.carros.get(i).placa)); m.botoes.add(n == 2 ? new Botao("Os dois", "estacionei", "") : new Botao("Outro", "zona", "")); }
            else { m.botoes.add(n == 0 || !e.entrou ? new Botao(soZona ? "Preparar" : "Zona azul", "zona", "") : n == 1 ? new Botao("Estacionei", "estacionei", "") : new Botao("Estacionei", "carros", "")); if (!soZona) m.botoes.add(new Botao("Falar", "ouvir", "")); m.botoes.add(new Botao("Sair", "sair", "")); }
        }
        StringBuilder b = new StringBuilder(m.rotulo + "|" + m.grande + "|" + (v == null ? m.sub : v.falha + "|" + ZonaRegras.ultima(v) + "|" + e.avisos.size())); for (Botao x : m.botoes) b.append('|').append(x.rotulo); m.chave = b.toString(); return m;
    }
    private static boolean n0(ZonaRegras.Estado e) { return e.carros.isEmpty() || !e.entrou; }
    private FixaRegras() {}
}
