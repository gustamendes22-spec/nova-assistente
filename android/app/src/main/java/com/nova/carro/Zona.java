package com.nova.carro;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Zona azul no celular: guarda o estado (só neste aparelho) e atende a tela, o widget, a notificação e a voz.
 *  A vigia roda no serviço Vigia; as regras estão em ZonaRegras. */
final class Zona {
    static final String PORTAL = BuildConfig.ZONA_PORTAL, DOMINIO = BuildConfig.ZONA_DOMINIO;
    static final Object TRAVA = Zona.class;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("zona", Context.MODE_PRIVATE); }

    static ZonaRegras.Estado ler(Context c) {
        ZonaRegras.Estado e = new ZonaRegras.Estado();
        try {
            JSONObject o = new JSONObject(prefs(c).getString("e", "{}"));
            JSONArray a = o.optJSONArray("carros"); for (int i = 0; a != null && i < a.length(); i++) e.carros.add(new ZonaRegras.Carro(a.getJSONObject(i).getString("placa"), a.getJSONObject(i).optString("apelido")));
            e.vistos.addAll(textos(o.optJSONArray("vistos"))); e.horas = o.optInt("horas", 4); e.som = o.optBoolean("som", true); e.entrou = o.optBoolean("entrou"); e.diag = o.optString("diag");
            a = o.optJSONArray("hist"); for (int i = 0; a != null && i < a.length(); i++) { JSONArray h = a.getJSONArray(i); e.hist.add(new String[]{h.getString(0), h.getString(1), h.getString(2)}); }
            a = o.optJSONArray("avisos"); for (int i = 0; a != null && i < a.length(); i++) { JSONObject x = a.getJSONObject(i); ZonaRegras.Aviso v = new ZonaRegras.Aviso();
                v.id = x.getString("id"); v.placa = x.getString("placa"); v.data = x.optString("data"); v.local = x.optString("local"); v.motivo = x.optString("motivo"); v.fim = x.optString("fim"); v.t = x.getLong("t"); v.lim = x.getLong("lim"); v.liga = x.optLong("liga"); v.viu = x.optBoolean("viu"); e.avisos.add(v); }
            JSONObject x = o.optJSONObject("v"); if (x != null) { ZonaRegras.Vigia v = new ZonaRegras.Vigia(); v.placas.addAll(textos(x.getJSONArray("placas"))); v.lidas.addAll(textos(x.optJSONArray("lidas")));
                JSONObject u = x.optJSONObject("ult"); if (u != null) for (java.util.Iterator<String> it = u.keys(); it.hasNext(); ) { String k = it.next(); v.ult.put(k, u.getLong(k)); }
                v.desde = x.getLong("desde"); v.ate = x.getLong("ate"); v.prox = x.optLong("prox"); v.tiq = x.optLong("tiq"); v.falhaDesde = x.optLong("falhaDesde"); v.extras = x.optInt("extras"); v.falhas = x.optInt("falhas"); v.antigos = x.optInt("antigos");
                v.perg = x.optBoolean("perg"); v.tiqAv = x.optBoolean("tiqAv"); v.avisouFalha = x.optBoolean("avisouFalha"); v.falha = x.optString("falha"); if (!v.placas.isEmpty()) e.v = v; }
        } catch (Exception x) { android.util.Log.w("NOVA", "zona: estado ilegível", x); }
        return e;
    }
    private static List<String> textos(JSONArray a) { List<String> l = new ArrayList<>(); for (int i = 0; a != null && i < a.length(); i++) l.add(a.optString(i)); return l; }

    static JSONObject json(ZonaRegras.Estado e, boolean tela) {
        JSONObject o = new JSONObject();
        try {
            JSONArray a = new JSONArray(); for (ZonaRegras.Carro c : e.carros) a.put(new JSONObject().put("placa", c.placa).put("apelido", c.apelido)); o.put("carros", a);
            if (!tela) o.put("vistos", new JSONArray(e.vistos)); o.put("horas", e.horas).put("som", e.som).put("entrou", e.entrou).put("diag", e.diag);
            a = new JSONArray(); for (String[] h : e.hist) a.put(new JSONArray().put(h[0]).put(h[1]).put(h[2])); o.put("hist", a);
            a = new JSONArray(); for (ZonaRegras.Aviso v : e.avisos) a.put(new JSONObject().put("id", v.id).put("placa", v.placa).put("data", v.data).put("local", v.local).put("motivo", v.motivo).put("fim", v.fim).put("t", v.t).put("lim", v.lim).put("liga", v.liga).put("viu", v.viu)); o.put("avisos", a);
            ZonaRegras.Vigia v = e.v; if (v != null) { JSONObject u = new JSONObject(); for (java.util.Map.Entry<String, Long> k : v.ult.entrySet()) u.put(k.getKey(), k.getValue());
                o.put("v", new JSONObject().put("placas", new JSONArray(v.placas)).put("lidas", new JSONArray(v.lidas)).put("ult", u).put("desde", v.desde).put("ate", v.ate).put("prox", v.prox).put("tiq", v.tiq).put("falhaDesde", v.falhaDesde).put("extras", v.extras).put("falhas", v.falhas).put("antigos", v.antigos)
                        .put("perg", v.perg).put("tiqAv", v.tiqAv).put("avisouFalha", v.avisouFalha).put("falha", v.falha).put("ultima", ZonaRegras.ultima(v))); }
        } catch (Exception ignored) {}
        return o;
    }
    static void gravar(Context c, ZonaRegras.Estado e) { prefs(c).edit().putString("e", json(e, false).toString()).commit(); }

    static String tela(Context c) {
        synchronized (TRAVA) { try { JSONObject o = json(ler(c), true); o.put("agora", System.currentTimeMillis()).put("lendo", Vigia.lendo).put("viva", Vigia.viva).put("app", appOficial(c) != null); return o.toString(); } catch (Exception e) { return "{}"; } }
    }

    /** tudo o que a tela, o widget, a notificação e a voz podem pedir. Devolve "" ou o que deu errado. */
    static String fazer(Context c, String acao, JSONObject a) {
        long agora = System.currentTimeMillis(); String r = ""; boolean estava, ficou;
        synchronized (TRAVA) {
            ZonaRegras.Estado e = ler(c); estava = e.v != null;
            switch (acao) {
                case "estacionei": { List<String> l = textos(a.optJSONArray("placas")); if (l.isEmpty()) for (ZonaRegras.Carro x : e.carros) l.add(x.placa); if (e.carros.isEmpty()) r = "Cadastre um carro primeiro."; else if (ZonaRegras.estacionar(e, l, a.optDouble("horas", 0), agora) == 0 && !estava) r = "Não achei esse carro."; break; }
                case "sai": if (!ZonaRegras.sair(e, a.optString("placa"), agora)) r = "A vigia não estava ligada."; break;
                case "mais": ZonaRegras.mais(e, agora); break;
                case "tiquete": ZonaRegras.tiquete(e, a.optDouble("horas", 0), agora); break;
                case "conferir": if (e.v != null) e.v.prox = agora; break;
                case "viu": for (ZonaRegras.Aviso x : e.avisos) x.viu = true; break;
                case "resolvi": for (ZonaRegras.Aviso x : e.avisos) if (x.id.equals(a.optString("id"))) x.fim = "eu"; break;
                case "fechar_aviso": for (int i = e.avisos.size() - 1; i >= 0; i--) if (e.avisos.get(i).id.equals(a.optString("id"))) e.avisos.remove(i); break;
                case "carro": r = ZonaRegras.incluir(e, a.optString("placa"), a.optString("apelido")); break;
                case "tirar": ZonaRegras.tirar(e, a.optString("placa"), agora); break;
                case "horas": e.horas = Math.max(1, Math.min(12, a.optInt("horas", 4))); break;
                case "som": e.som = a.optBoolean("on", true); break;
                case "entrou": e.entrou = true; if (e.v != null) e.v.prox = agora; break;
                default: return "Não conheço esse pedido.";
            }
            gravar(c, e); ficou = e.v != null;
        }
        if (acao.equals("viu") || acao.equals("resolvi") || !ficou) { Avisos.encerrarZona(c); }
        if (acao.equals("mais") || acao.equals("sai")) Avisos.tirar(c, Avisos.ID_ZONA_PERGUNTA);
        if (ficou) { if (!ligar(c)) r = "O Android não deixou ligar a vigia agora. Abra a NOVA e toque de novo."; } else if (estava) c.stopService(new Intent(c, Vigia.class));
        if (!ficou) { Vigia.desmarcar(c); Avisos.tirar(c, Avisos.ID_ZONA_PERGUNTA); Avisos.tirar(c, Avisos.ID_ZONA_FALHA); }
        WidgetZona.atualizar(c); Fixa.atualizar(c); return r;
    }
    /** liga (ou acorda) o serviço da vigia */
    static boolean ligar(Context c) {
        try { Intent i = new Intent(c, Vigia.class); if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); return true; }
        catch (Exception e) { android.util.Log.w("NOVA", "zona: serviço recusado", e); return false; }
    }
    /** depois de reiniciar o celular, de atualizar o app ou se o sistema encerrou a vigia */
    static void retomar(Context c) { boolean on; synchronized (TRAVA) { on = ler(c).v != null; } if (on && !ligar(c)) Avisos.zona(c, Avisos.ID_ZONA_FALHA, "A vigia da zona azul parou", "Abra a NOVA para ela voltar a vigiar.", true, null); }

    /** o app oficial da zona azul, se estiver instalado: a NOVA só abre, quem usa é ele */
    static Intent appOficial(Context c) {
        try {
            for (android.content.pm.ResolveInfo r : c.getPackageManager().queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
                String n = ZonaRegras.norm(String.valueOf(r.loadLabel(c.getPackageManager()))).replaceAll("[^a-z]", "");
                if (n.contains("estacionamentofacil") || n.equals("efacil")) return c.getPackageManager().getLaunchIntentForPackage(r.activityInfo.packageName);
            }
        } catch (Exception ignored) {}
        return null;
    }
    private Zona() {}
}
