package com.nova.carro;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Cofre das chaves das IAs: cifradas com uma chave do Android Keystore (que nunca sai do aparelho).
 *  Não existe método para devolver a chave para a tela: só o lado nativo a usa, na hora de chamar a IA. */
final class Cofre {
    private static final String ALIAS = "nova_cofre";
    private final SharedPreferences prefs;

    Cofre(Context c) { prefs = c.getSharedPreferences("cofre", Context.MODE_PRIVATE); }

    private SecretKey chaveMestra() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return g.generateKey();
    }

    synchronized void salvar(String nome, String valor) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, chaveMestra());
        byte[] iv = c.getIV(), ct = c.doFinal(valor.getBytes(StandardCharsets.UTF_8));
        byte[] tudo = new byte[iv.length + ct.length];
        System.arraycopy(iv, 0, tudo, 0, iv.length);
        System.arraycopy(ct, 0, tudo, iv.length, ct.length);
        prefs.edit().putString(nome, Base64.encodeToString(tudo, Base64.NO_WRAP)).apply();
    }

    synchronized String ler(String nome) {
        String s = prefs.getString(nome, null);
        if (s == null) return null;
        try {
            byte[] tudo = Base64.decode(s, Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, chaveMestra(), new GCMParameterSpec(128, tudo, 0, 12));
            return new String(c.doFinal(tudo, 12, tudo.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }

    boolean tem(String nome) { return prefs.contains(nome); }

    void apagar(String nome) { prefs.edit().remove(nome).apply(); }
}
