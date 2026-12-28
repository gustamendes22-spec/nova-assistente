package com.nova.carro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** "Chamada da NOVA": notificação de chamada (em tela cheia com o celular bloqueado) com Atender e Recusar. */
final class Avisos {
    static final int ID_CHAMADA = 4711;
    static final int ID_PERDIDA = 4712;
    // canal novo (v0.6): o toque sai da própria notificação; o Android não deixa mudar o som de um canal já criado
    private static final String CANAL = "chamadas_nova_toque", CANAL_ANTIGO = "chamadas_nova";
    private static final String CANAL_INFO = "avisos_nova";

    static void canais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        try { nm.deleteNotificationChannel(CANAL_ANTIGO); } catch (Exception ignored) {}
        NotificationChannel ch = new NotificationChannel(CANAL, "Chamadas da NOVA", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos que tocam como chamada (lembretes, zona azul, agenda)");
        // toca o toque de chamada do celular e vibra, mesmo quando o Android mostra só a notificação (sem a tela cheia)
        ch.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE),
                new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 800, 600, 800, 600});
        ch.setBypassDnd(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
        nm.createNotificationChannel(new NotificationChannel(CANAL_INFO, "Avisos da NOVA", NotificationManager.IMPORTANCE_DEFAULT));
    }

    static Intent atender(Context c, String texto, String url, String origem) {
        return new Intent(c, MainActivity.class).setAction("nova.ATENDER." + System.currentTimeMillis())
                .putExtra("alerta_texto", texto).putExtra("alerta_url", url == null ? "" : url).putExtra("alerta_origem", origem)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    static void chamar(Context c, String texto, String url, String origem) {
        canais(c);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        Intent tela = new Intent(c, Chamada.class).putExtra("texto", texto).putExtra("url", url == null ? "" : url).putExtra("origem", origem)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent piTela = PendingIntent.getActivity(c, 1, tela, fl);
        PendingIntent piAtender = PendingIntent.getActivity(c, 2, atender(c, texto, url, origem), fl);
        PendingIntent piRecusar = PendingIntent.getBroadcast(c, 3, new Intent(c, Alarmes.class).setAction(Alarmes.RECUSAR), fl);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_nova_mono)
                .setContentTitle("NOVA está chamando")
                .setContentText(rotulo(origem))
                .setCategory(Notification.CATEGORY_CALL)
                .setPriority(Notification.PRIORITY_MAX)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true).setAutoCancel(true)
                .setFullScreenIntent(piTela, true)
                .setContentIntent(piTela)
                .addAction(new Notification.Action.Builder(null, "Atender", piAtender).build())
                .addAction(new Notification.Action.Builder(null, "Recusar", piRecusar).build());
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(50000);
        else b.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE)).setVibrate(new long[]{0, 800, 600});
        Notification n = b.build();
        n.flags |= Notification.FLAG_INSISTENT;   // repete o toque até atender, recusar ou passar 50 s
        c.getSystemService(NotificationManager.class).notify(ID_CHAMADA, n);
    }

    static void perdida(Context c, String texto, String url, String origem) {
        canais(c);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL_INFO) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_nova_mono).setContentTitle("Chamada perdida da NOVA · " + rotulo(origem))
                .setContentText(texto).setStyle(new Notification.BigTextStyle().bigText(texto)).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 4, atender(c, texto, url, origem), fl));
        c.getSystemService(NotificationManager.class).notify(ID_PERDIDA, b.build());
    }

    static boolean canalComSom(Context c) {
        if (Build.VERSION.SDK_INT < 26) return true;
        try { NotificationChannel ch = c.getSystemService(NotificationManager.class).getNotificationChannel(CANAL);
            return ch != null && ch.getSound() != null && ch.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT; } catch (Exception e) { return false; }
    }

    /* ---------- zona azul (Vigia) ---------- */
    static final int ID_ZONA_FIXA = 4720, ID_ZONA_AVISO = 4721, ID_ZONA_PERGUNTA = 4722, ID_ZONA_FALHA = 4723, ID_ZONA_TIQUETE = 4724;
    private static final String CANAL_VIGIA = "zona_vigia", CANAL_ZONA = "zona_avisos";
    private static Notification.Builder zonaB(Context c, String canal, String titulo, String texto) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (canal.equals(CANAL_VIGIA)) { NotificationChannel v = new NotificationChannel(CANAL_VIGIA, "Vigia da zona azul ligada", NotificationManager.IMPORTANCE_LOW); v.setShowBadge(false); nm.createNotificationChannel(v); }
            else nm.createNotificationChannel(new NotificationChannel(CANAL_ZONA, "Perguntas e problemas da zona azul", NotificationManager.IMPORTANCE_HIGH));
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, canal) : new Notification.Builder(c);
        return b.setSmallIcon(R.drawable.ic_nova_mono).setContentTitle(titulo).setContentText(texto).setStyle(new Notification.BigTextStyle().bigText(texto)).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(Widget.abrir(c, "zona", 45));
    }
    private static Notification.Action zonaAcao(Context c, String rotulo, String acao) { return new Notification.Action.Builder(null, rotulo, PendingIntent.getService(c, 80 + Math.abs(acao.hashCode() % 900), new Intent(c, Vigia.class).setAction(acao), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build(); }
    static Notification vigiaFixa(Context c, String titulo, String texto) {
        Notification.Builder b = zonaB(c, CANAL_VIGIA, titulo, texto).setOngoing(true).setShowWhen(false).setOnlyAlertOnce(true).addAction(zonaAcao(c, "Saí", Vigia.SAI));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE); return b.build();
    }
    static void zona(Context c, int id, String titulo, String texto, boolean tocar, String[][] acoes) {
        Notification.Builder b = zonaB(c, CANAL_ZONA, titulo, texto).setAutoCancel(true).setOnlyAlertOnce(!tocar); if (!tocar && Build.VERSION.SDK_INT >= 26) b.setGroup("zona").setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);   // aparece sem fazer barulho
        if (acoes != null) for (String[] a : acoes) b.addAction(zonaAcao(c, a[0], a[1])); c.getSystemService(NotificationManager.class).notify(id, b.build());
    }
    static void tirar(Context c, int id) { c.getSystemService(NotificationManager.class).cancel(id); }
    static void encerrarZona(Context c) { tirar(c, ID_ZONA_AVISO); encerrar(c); }

    static void encerrar(Context c) { c.getSystemService(NotificationManager.class).cancel(ID_CHAMADA); }

    static String rotulo(String origem) {
        if ("zona".equals(origem)) return "Zona azul";
        if ("agenda".equals(origem)) return "Agenda";
        if ("lembrete".equals(origem)) return "Lembrete";
        if ("teste".equals(origem)) return "Teste de chamada";
        return "Aviso";
    }
}
