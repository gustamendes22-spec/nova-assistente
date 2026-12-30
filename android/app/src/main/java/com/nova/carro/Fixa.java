package com.nova.carro;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** A notificação fixa da NOVA: fica mesmo com o app fechado e só sai no botão Sair (abrir a NOVA traz de volta). É a MESMA da vigia
 *  da zona azul (mesmo número, mesmo desenho): os dois serviços a seguram, e o Android só a tira quando nenhum segura mais. */
public class Fixa extends Service {
    static final int ID = Avisos.ID_ZONA_FIXA; static final String CANAL = "nova_fixa";
    static final String SAIR = "nova.fixa.SAIR", SAIR_MESMO = "nova.fixa.SAIR_MESMO", FICAR = "nova.fixa.FICAR", CARROS = "nova.fixa.CARROS", ARRASTOU = "nova.fixa.ARRASTOU";
    private static Fixa viva; private static String modo = "", ultima = "";
    private static final java.util.Set<Service> segura = java.util.Collections.newSetFromMap(new java.util.WeakHashMap<>());
    private final Handler h = new Handler(Looper.getMainLooper()); private BroadcastReceiver minuto;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fixa", Context.MODE_PRIVATE); }
    /** quer = o ajuste dele; saiu = tocou em Sair (vale até abrir a NOVA de novo) */
    static boolean quer(Context c) { return prefs(c).getBoolean("quer", true); }
    private static boolean deve(Context c) { return quer(c) && !prefs(c).getBoolean("saiu", false); }

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        super.onCreate(); viva = this; ultima = ""; mostrar(this);
        minuto = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { redesenha(); } };   // só chega com a tela acesa
        IntentFilter f = new IntentFilter(Intent.ACTION_TIME_TICK); f.addAction(Intent.ACTION_SCREEN_ON); f.addAction(Intent.ACTION_TIME_CHANGED); f.addAction(Intent.ACTION_TIMEZONE_CHANGED); registerReceiver(minuto, f);
    }
    @Override public int onStartCommand(Intent i, int f, int id) {
        String a = i == null ? null : i.getAction(); if (a != null) Log.i("NOVA", "fixa: pedido " + a); boolean vigia; synchronized (Zona.TRAVA) { vigia = Zona.ler(this).v != null; }
        if (ARRASTOU.equals(a)) ultima = "";
        else if (SAIR.equals(a) && vigia) passageiro("sair");
        else if (CARROS.equals(a)) passageiro("carros");
        else if (SAIR.equals(a) || SAIR_MESMO.equals(a)) { mostrar(this); modo = ""; prefs(this).edit().putBoolean("saiu", true).commit(); try { if (vigia) Zona.fazer(this, "sai", new JSONObject()); } catch (Exception x) { Log.w("NOVA", "fixa", x); } parar(); return START_NOT_STICKY; }
        else modo = "";
        mostrar(this); if (!deve(this)) { parar(); return START_NOT_STICKY; }
        marcar(this, 15 * 60_000L); return START_STICKY;
    }
    private void passageiro(String m) { modo = m; h.removeCallbacksAndMessages(null); h.postDelayed(() -> { modo = ""; redesenha(); }, 30_000); }
    private void parar() { desmarcar(this); Log.i("NOVA", "fixa: saiu"); if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true); stopSelf(); }
    /** fechou as abas: se o celular encerrar a NOVA junto, o alarme a traz de volta em segundos */
    @Override public void onTaskRemoved(Intent i) { Log.i("NOVA", "fixa: abas fechadas"); if (deve(this)) marcar(this, 3000); super.onTaskRemoved(i); }
    @Override public void onDestroy() { viva = null; h.removeCallbacksAndMessages(null); try { unregisterReceiver(minuto); } catch (Exception ignored) {} super.onDestroy(); }

    private static PendingIntent alarme(Context c) { return PendingIntent.getBroadcast(c, 78, new Intent(c, Alarmes.class).setAction(Alarmes.FIXA), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    private static void marcar(Context c, long em) {
        try { AlarmManager am = (AlarmManager) c.getSystemService(ALARM_SERVICE); long q = System.currentTimeMillis() + em;
            if (Build.VERSION.SDK_INT >= 23 && (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms())) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, q, alarme(c)); else am.set(AlarmManager.RTC_WAKEUP, q, alarme(c)); } catch (Exception ignored) {}
    }
    private static void desmarcar(Context c) { try { ((AlarmManager) c.getSystemService(ALARM_SERVICE)).cancel(alarme(c)); } catch (Exception ignored) {} }

    /* ---------- quem liga ---------- */
    /** abriu a NOVA: a notificação volta mesmo depois de um Sair */
    static void abriu(Context c) { prefs(c).edit().putBoolean("saiu", false).commit(); retomar(c); }
    static void ajustar(Context c, boolean on) { prefs(c).edit().putBoolean("quer", on).putBoolean("saiu", false).commit(); if (on) retomar(c); else { desmarcar(c); if (viva != null) viva.parar(); } }
    static void retomar(Context c) {
        if (!deve(c)) return;
        try { Intent i = new Intent(c, Fixa.class); if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); }
        catch (Exception e) { Log.w("NOVA", "fixa: serviço recusado", e); marcar(c, 15 * 60_000L); }
    }
    /** mudou algo na zona azul ou na agenda */
    static void atualizar(Context c) { if (viva != null) viva.h.post(Fixa::redesenha); else retomar(c); }
    /** nunca depois do Sair: um redesenho atrasado traria a notificação de volta */
    private static void redesenha() { if (viva != null && deve(viva)) mostrar(viva); }
    /** ele acabou de permitir notificações: a que foi recusada antes precisa ser posta de novo */
    static void permitiu(Context c) { ultima = ""; atualizar(c); }
    static void agenda(Context c, String json) { if (json == null || json.length() > 20000 || json.equals(prefs(c).getString("agenda", ""))) return; prefs(c).edit().putString("agenda", json).apply(); atualizar(c); }

    /* ---------- o desenho ---------- */
    static FixaRegras.Modelo modelo(Context c) {
        ZonaRegras.Estado e; synchronized (Zona.TRAVA) { e = Zona.ler(c); } List<FixaRegras.Item> l = new ArrayList<>();
        try { JSONArray a = new JSONArray(prefs(c).getString("agenda", "[]")); for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); l.add(new FixaRegras.Item(o.getLong("q"), o.optBoolean("dia"), o.optString("t"))); } } catch (Exception ignored) {}
        return FixaRegras.montar(e, l, modo, System.currentTimeMillis());
    }
    /** s = o serviço que segura a notificação (esta fixa ou a vigia). Devolve false se o Android recusou. */
    static boolean mostrar(Service s) {
        FixaRegras.Modelo m = modelo(s); boolean acesa = true; try { acesa = ((PowerManager) s.getSystemService(POWER_SERVICE)).isInteractive(); } catch (Exception ignored) {}
        String k = m.chave + (acesa ? "|" + m.min : "");
        if (ultima.startsWith(m.chave) && (!acesa || ultima.equals(k)) && segura.contains(s)) return true;
        try { Notification n = montar(s, m); if (Build.VERSION.SDK_INT >= 34) s.startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else s.startForeground(ID, n); ultima = k; segura.add(s); return true; }
        catch (Exception e) { Log.w("NOVA", "notificação fixa recusada", e); return false; }
    }
    static Notification montar(Context c, FixaRegras.Modelo m) {
        if (Build.VERSION.SDK_INT >= 26) { NotificationChannel ch = new NotificationChannel(CANAL, "NOVA sempre à mão", NotificationManager.IMPORTANCE_LOW); ch.setShowBadge(false); ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC); NotificationManager nm = c.getSystemService(NotificationManager.class); nm.createNotificationChannel(ch); nm.deleteNotificationChannel("zona_vigia"); }
        Notification.Builder b = base(c, m, m.sub, m.curta);
        // na tela bloqueada, com "esconder conteúdo" ligado no celular, o nome do compromisso não aparece
        if (m.pessoal) b.setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(base(c, m, "Desbloqueie para ver", "Próximo da agenda").build()); else b.setVisibility(Notification.VISIBILITY_PUBLIC);
        return b.build();
    }
    private static Notification.Builder base(Context c, FixaRegras.Modelo m, String sub, String curta) {
        RemoteViews f = new RemoteViews(c.getPackageName(), R.layout.fixa_fechada), a = new RemoteViews(c.getPackageName(), R.layout.fixa_aberta);
        f.setTextViewText(R.id.fxGrande, m.grande); f.setTextViewText(R.id.fxSub, curta);
        a.setTextViewText(R.id.fxRotulo, m.rotulo); a.setTextViewText(R.id.fxGrande, m.grande); a.setTextViewTextSize(R.id.fxGrande, TypedValue.COMPLEX_UNIT_DIP, m.grande.length() > 5 ? 36 : 46); a.setTextViewText(R.id.fxSub, sub);
        a.setViewVisibility(R.id.fxBarra, m.barra < 0 ? View.GONE : View.VISIBLE); if (m.barra >= 0) a.setProgressBar(R.id.fxBarra, 100, m.barra, false);
        int[] ids = {R.id.fx1, R.id.fx2, R.id.fx3}; for (int i = 0; i < 3; i++) { boolean tem = i < m.botoes.size(); a.setViewVisibility(ids[i], tem ? View.VISIBLE : View.GONE); if (tem) { a.setTextViewText(ids[i], m.botoes.get(i).rotulo); a.setOnClickPendingIntent(ids[i], toque(c, m.botoes.get(i), i)); } }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_nova_mono).setColor(Color.BLACK).setContentTitle(m.grande + " · " + curta).setContentText(sub).setOngoing(true).setShowWhen(false).setOnlyAlertOnce(true).setGroup("nova_fixa").setCategory(Notification.CATEGORY_SERVICE)
                .setStyle(new Notification.DecoratedCustomViewStyle()).setCustomContentView(f).setCustomBigContentView(a).setContentIntent(Widget.abrir(c, m.abre, "zona".equals(m.abre) ? 45 : 46)).setDeleteIntent(servico(c, Fixa.class, ARRASTOU, "", 79));
        if (Build.VERSION.SDK_INT >= 26) b.setColorized(true);   // a notificação inteira preta, e não só o miolo
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE); return b;
    }
    private static PendingIntent servico(Context c, Class<?> k, String acao, String placa, int cod) {
        Intent i = new Intent(c, k).setAction(acao).putExtra("placa", placa); int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE; return Build.VERSION.SDK_INT >= 26 ? PendingIntent.getForegroundService(c, cod, i, f) : PendingIntent.getService(c, cod, i, f);
    }
    private static PendingIntent toque(Context c, FixaRegras.Botao b, int n) {
        switch (b.acao) {
            case "ouvir": return Widget.abrir(c, "ouvir", 47);
            case "sai": return servico(c, Vigia.class, Vigia.SAI, "", 90);
            case "mais": return servico(c, Vigia.class, Vigia.MAIS, "", 94);
            case "estacionei": return servico(c, Vigia.class, Vigia.ESTACIONEI, b.placa, 91 + n);
            case "carros": return servico(c, Fixa.class, CARROS, "", 95);
            case "sair": return servico(c, Fixa.class, SAIR, "", 96);
            case "sair_mesmo": return servico(c, Fixa.class, SAIR_MESMO, "", 97);
            case "ficar": return servico(c, Fixa.class, FICAR, "", 98);
            default: return Widget.abrir(c, "zona", 45);
        }
    }
}
