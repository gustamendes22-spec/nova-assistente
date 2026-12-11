package com.nova.carro;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Widget da tela inicial: "Falar com a NOVA" (abre já ouvindo), "Agenda" e a próxima coisa da agenda
 *  (o texto vem da tela da NOVA depois de cada sincronia, por NovaNative.widgetTexto). */
public class Widget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { atualizar(c); }

    static PendingIntent abrir(Context c, String acao, int cod) {
        Intent i = new Intent(c, MainActivity.class).setAction("com.nova.carro." + acao).putExtra("nova_acao", acao)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, cod, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void atualizar(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids == null || ids.length == 0) return;
        String prox = c.getSharedPreferences("widget", Context.MODE_PRIVATE).getString("texto", "Toque em Falar e peça o que quiser");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.wProx, prox);
        v.setOnClickPendingIntent(R.id.wFalar, abrir(c, "ouvir", 41));
        v.setOnClickPendingIntent(R.id.wAgenda, abrir(c, "agenda", 42));
        v.setOnClickPendingIntent(R.id.wProx, abrir(c, "agenda", 43));
        m.updateAppWidget(ids, v);
    }
}
