package com.nova.carro;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Recebe os avisos do PC pelo Firebase (mesmo com o app fechado), decifra com a chave do pareamento e liga. */
public class NovaPush extends FirebaseMessagingService {
    private static byte[] chave = null; private static String cod = null;

    @Override public void onNewToken(String token) { Push.salvarToken(this, token); }

    @Override public void onMessageReceived(RemoteMessage m) {
        try {
            String n = m.getData().get("n"); if (n == null) return;
            String c = new Cofre(this).ler("sinc"); if (c == null) return;          // não pareado: ignora
            synchronized (NovaPush.class) { if (chave == null || !c.equals(cod)) { chave = Sincronia.derivar(c); cod = c; } }
            String[] a = Sincronia.abrirAviso(chave, n, System.currentTimeMillis());
            if (a == null) return;                                                   // velho demais
            if (!Push.primeiraVez(this, a[1])) return;                               // já ligou (veio pelo Telegram também)
            Avisos.chamar(this, a[2], a[3], a[0]);
        } catch (Exception ignored) {}   // chave errada (pareamento trocado) ou pacote estranho: não liga
    }
}
