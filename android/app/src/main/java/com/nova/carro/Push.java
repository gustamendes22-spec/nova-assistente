package com.nova.carro;

import android.content.Context;
import android.content.SharedPreferences;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;

/** Firebase Cloud Messaging sem o arquivo google-services.json dentro do app: a configuração (pública) vem do PC
 *  pela sincronia e o Firebase é iniciado na mão. O "token" (endereço deste aparelho) volta ao PC na sincronia. */
final class Push {
    private Push() {}
    private static SharedPreferences p(Context c) { return c.getSharedPreferences("push", Context.MODE_PRIVATE); }

    /** inicia o Firebase se o PC já mandou a configuração (chamado ao abrir o app e ao chegar um aviso) */
    static synchronized boolean iniciar(Context c) {
        try {
            if (!FirebaseApp.getApps(c).isEmpty()) return true;
            SharedPreferences s = p(c);
            String app = s.getString("appId", null), key = s.getString("apiKey", null), proj = s.getString("projectId", null), sender = s.getString("senderId", null);
            if (app == null || key == null || proj == null) return false;
            FirebaseApp.initializeApp(c.getApplicationContext(), new FirebaseOptions.Builder()
                    .setApplicationId(app).setApiKey(key).setProjectId(proj).setGcmSenderId(sender).build());
            return true;
        } catch (Exception e) { return false; }
    }

    /** guarda a configuração vinda do PC; se mudou de projeto, o app precisa reiniciar para trocar (raro) */
    static void configurar(Context c, String appId, String apiKey, String projectId, String senderId) {
        SharedPreferences s = p(c);
        boolean igual = appId.equals(s.getString("appId", "")) && apiKey.equals(s.getString("apiKey", "")) && projectId.equals(s.getString("projectId", ""));
        if (!igual) s.edit().putString("appId", appId).putString("apiKey", apiKey).putString("projectId", projectId).putString("senderId", senderId).remove("token").apply();
        if (iniciar(c)) pedirToken(c);
    }

    static void pedirToken(Context c) {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
                if (t.isSuccessful() && t.getResult() != null) salvarToken(c, t.getResult());
                else p(c).edit().putString("erro", t.getException() == null ? "sem token" : String.valueOf(t.getException().getMessage())).apply();
            });
        } catch (Exception e) { p(c).edit().putString("erro", String.valueOf(e.getMessage())).apply(); }
    }
    static void salvarToken(Context c, String t) { p(c).edit().putString("token", t).remove("erro").apply(); }
    static String token(Context c) { return p(c).getString("token", ""); }
    static String erro(Context c) { return p(c).getString("erro", ""); }
    static boolean configurado(Context c) { return p(c).getString("appId", null) != null; }

    /** o mesmo aviso pode chegar pelo Firebase e pelo Telegram: só a primeira vez liga (janela de 3 minutos) */
    static synchronized boolean primeiraVez(Context c, String texto) {
        String n = texto == null ? "" : texto.replaceAll("\\s+", " ").trim();
        SharedPreferences s = c.getSharedPreferences("dedup", Context.MODE_PRIVATE);
        long agora = System.currentTimeMillis();
        if (n.equals(s.getString("t", null)) && agora - s.getLong("em", 0) < 180_000) return false;
        s.edit().putString("t", n).putLong("em", agora).commit();
        return true;
    }
}
