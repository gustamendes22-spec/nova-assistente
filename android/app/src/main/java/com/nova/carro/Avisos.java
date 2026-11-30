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
    private static final String CANAL = "chamadas_nova";
    private static final String CANAL_INFO = "avisos_nova";

    static void canais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CANAL, "Chamadas da NOVA", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos que tocam como chamada (lembretes, zona azul, agenda)");
        ch.setSound(null, null);   // o toque sai da tela de chamada
        ch.enableVibration(false);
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
        b.setSmallIcon(android.R.drawable.ic_btn_speak_now)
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
        c.getSystemService(NotificationManager.class).notify(ID_CHAMADA, b.build());
    }

    static void perdida(Context c, String texto, String url, String origem) {
        canais(c);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL_INFO) : new Notification.Builder(c);
        b.setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("Chamada perdida da NOVA · " + rotulo(origem))
                .setContentText(texto).setStyle(new Notification.BigTextStyle().bigText(texto)).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 4, atender(c, texto, url, origem), fl));
        c.getSystemService(NotificationManager.class).notify(ID_PERDIDA, b.build());
    }

    static void encerrar(Context c) { c.getSystemService(NotificationManager.class).cancel(ID_CHAMADA); }

    static String rotulo(String origem) {
        if ("zona".equals(origem)) return "Zona azul";
        if ("agenda".equals(origem)) return "Agenda";
        if ("lembrete".equals(origem)) return "Lembrete";
        if ("teste".equals(origem)) return "Teste de chamada";
        return "Aviso";
    }
}
