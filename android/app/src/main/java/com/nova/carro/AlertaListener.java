package com.nova.carro;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Olha SÓ as notificações do Telegram que vêm do bot da NOVA (nome configurado) e que são avisos
 *  (🚨 zona azul, ⏱ tíquete, 📅 agenda). Todo o resto é ignorado na hora, sem guardar nada. */
public class AlertaListener extends NotificationListenerService {
    private static String ultimo = "";
    private static long ultimoEm = 0;
    private static final Pattern URL = Pattern.compile("https?://\\S+");

    private static boolean telegram(String pkg) {
        return pkg != null && (pkg.startsWith("org.telegram") || pkg.equals("org.thunderdog.challegram") || pkg.startsWith("nekox.messenger") || pkg.equals("tw.nekomimi.nekogram"));
    }

    private static String sem(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace("@", "").toLowerCase().trim();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (!telegram(sbn.getPackageName())) return;
            SharedPreferences p = getSharedPreferences("alertas", MODE_PRIVATE);
            if (!p.getBoolean("telegram", false)) return;
            String bot = sem(p.getString("bot", ""));
            if (bot.isEmpty()) return;
            Notification n = sbn.getNotification();
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle e = n.extras;
            CharSequence tit = e.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence txt = e.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (txt == null) txt = e.getCharSequence(Notification.EXTRA_TEXT);
            if (tit == null || txt == null) return;
            if (!sem(tit.toString()).contains(bot)) return;
            String t = txt.toString().trim();
            String origem;
            if (t.startsWith("🚨")) origem = "zona";
            else if (t.startsWith("⏱")) origem = "zona";
            else if (t.startsWith("📅")) origem = "agenda";
            else return;
            long agora = System.currentTimeMillis();
            if (t.equals(ultimo) && agora - ultimoEm < 120_000) return;   // o Telegram às vezes repete a mesma notificação
            ultimo = t; ultimoEm = agora;
            if (!Push.primeiraVez(this, t)) return;   // o mesmo aviso já chegou pelo Firebase e ligou
            String url = "";
            Matcher m = URL.matcher(t);
            if (m.find()) url = m.group();
            // o que vai ser falado: sem emoji, sem link e sem a linha "Regularizar:"
            String falar = t.replaceAll("(?m)^\\s*Regularizar:.*$", "").replaceAll("https?://\\S+", "")
                    .replaceAll("[\\x{1F300}-\\x{1FAFF}\\x{2600}-\\x{27BF}\\x{23F0}-\\x{23FF}\\x{FE0F}]", "").replaceAll("\\s+", " ").trim();
            Avisos.chamar(this, falar, url, origem);
        } catch (Exception ignored) {}
    }
}
