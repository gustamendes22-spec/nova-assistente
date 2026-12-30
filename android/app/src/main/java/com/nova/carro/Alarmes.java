package com.nova.carro;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

import java.util.Iterator;

/** Lembretes do celular: guardados aqui (sobrevivem a reiniciar o aparelho) e tocados como "chamada da NOVA". */
public class Alarmes extends BroadcastReceiver {
    static final String DISPARAR = "nova.LEMBRETE";
    static final String RECUSAR = "nova.RECUSAR";
    static final String VIGIA = "nova.VIGIA", FIXA = "nova.FIXA";

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alarmes", Context.MODE_PRIVATE); }

    private static PendingIntent pi(Context c, int id, String texto) {
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        Intent i = new Intent(c, Alarmes.class).setAction(DISPARAR).putExtra("id", id).putExtra("texto", texto == null ? "" : texto);
        return PendingIntent.getBroadcast(c, 1000 + Math.abs(id % 900000), i, fl);
    }

    static void agendar(Context c, int id, long quando, String texto) {
        try {
            JSONObject o = new JSONObject(); o.put("q", quando); o.put("t", texto);
            prefs(c).edit().putString(String.valueOf(id), o.toString()).apply();
        } catch (Exception ignored) {}
        programar(c, id, quando, texto);
    }

    private static void programar(Context c, int id, long quando, String texto) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent p = pi(c, id, texto);
        boolean exato = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exato && Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, p);
        else if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, p);
        else am.set(AlarmManager.RTC_WAKEUP, quando, p);
    }

    static void cancelar(Context c, int id) {
        String s = prefs(c).getString(String.valueOf(id), null);
        String texto = "";
        try { if (s != null) texto = new JSONObject(s).optString("t", ""); } catch (Exception ignored) {}
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pi(c, id, texto));
        prefs(c).edit().remove(String.valueOf(id)).apply();
    }

    static void reprogramarTodos(Context c) {
        long agora = System.currentTimeMillis();
        for (String k : prefs(c).getAll().keySet()) {
            try {
                JSONObject o = new JSONObject(prefs(c).getString(k, "{}"));
                long q = o.getLong("q");
                if (q < agora - 6 * 3600_000L) { prefs(c).edit().remove(k).apply(); continue; }
                programar(c, Integer.parseInt(k), Math.max(q, agora + 5000), o.optString("t", ""));
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (RECUSAR.equals(a)) { Avisos.encerrar(c); return; }
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || "android.intent.action.MY_PACKAGE_REPLACED".equals(a)) { reprogramarTodos(c); Zona.retomar(c); Fixa.retomar(c); return; }
        if (VIGIA.equals(a)) { Zona.retomar(c); return; }
        if (FIXA.equals(a)) { Fixa.retomar(c); return; }
        if (DISPARAR.equals(a)) {
            int id = i.getIntExtra("id", 0);
            prefs(c).edit().remove(String.valueOf(id)).apply();
            SharedPreferences cfg = c.getSharedPreferences("alertas", Context.MODE_PRIVATE);
            String texto = i.getStringExtra("texto");
            if (cfg.getBoolean("lembreteChamada", true)) Avisos.chamar(c, texto, "", "lembrete");
            else Avisos.perdida(c, texto, "", "lembrete");
        }
    }
}
