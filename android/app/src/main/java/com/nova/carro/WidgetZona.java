package com.nova.carro;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

/** Widget "Zona azul": marca que estacionou (um botão por carro) e que saiu, sem abrir o app. */
public class WidgetZona extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { atualizar(c); }

    private static PendingIntent servico(Context c, String acao, String placa, int cod) {
        Intent i = new Intent(c, Vigia.class).setAction(acao).putExtra("placa", placa); int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return Build.VERSION.SDK_INT >= 26 ? PendingIntent.getForegroundService(c, cod, i, f) : PendingIntent.getService(c, cod, i, f);
    }
    static void atualizar(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c); int[] ids = m.getAppWidgetIds(new ComponentName(c, WidgetZona.class)); if (ids == null || ids.length == 0) return; m.updateAppWidget(ids, montar(c));
        } catch (Exception x) { android.util.Log.w("NOVA", "widget da zona azul", x); }
    }
    static RemoteViews montar(Context c) {
            ZonaRegras.Estado e; synchronized (Zona.TRAVA) { e = Zona.ler(c); }
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_zona); int[] b = {R.id.wz1, R.id.wz2, R.id.wz3}; for (int x : b) v.setViewVisibility(x, View.GONE);
            PendingIntent abrir = Widget.abrir(c, "zona", 44); v.setOnClickPendingIntent(R.id.wzTexto, abrir); String t, s = "";
            if (e.v != null) { long u = ZonaRegras.ultima(e.v); t = "Vigiando " + ZonaRegras.nomes(e, e.v.placas); s = !e.v.falha.isEmpty() ? "Não estou vendo os avisos" : u > 0 ? "Conferi às " + ZonaRegras.hm(u) : "Conferindo…"; for (ZonaRegras.Aviso a : e.avisos) if (a.fim.isEmpty()) { t = "Aviso no " + ZonaRegras.nome(e, a.placa); s = "Resolva até " + ZonaRegras.hm(a.lim); }
                botao(v, R.id.wz1, "Saí", servico(c, Vigia.SAI, "", 60)); }
            else if (e.carros.isEmpty() || !e.entrou) { t = "Zona azul"; s = "Falta preparar o celular"; botao(v, R.id.wz1, "Preparar", abrir); }
            else { t = "Estacionou?"; int n = e.carros.size(); for (int i = 0; i < Math.min(n, n > 2 ? 2 : n); i++) botao(v, b[i], e.carros.get(i).nome(), servico(c, Vigia.ESTACIONEI, e.carros.get(i).placa, 61 + i)); if (n == 2) botao(v, R.id.wz3, "Os dois", servico(c, Vigia.ESTACIONEI, "", 66)); else if (n > 2) botao(v, R.id.wz3, "Outro", abrir); }
            v.setTextViewText(R.id.wzTit, t); v.setTextViewText(R.id.wzSub, s); v.setViewVisibility(R.id.wzSub, s.isEmpty() ? View.GONE : View.VISIBLE); return v;
    }
    private static void botao(RemoteViews v, int id, String t, PendingIntent p) { v.setViewVisibility(id, View.VISIBLE); v.setTextViewText(id, t); v.setOnClickPendingIntent(id, p); }
}
