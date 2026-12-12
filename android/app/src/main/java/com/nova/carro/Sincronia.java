package com.nova.carro;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Sincronia com a NOVA do PC pela rede de casa (o par do src/sincronia.js).
 *  O código de pareamento vira a chave (PBKDF2-SHA256) que cifra pedido e resposta com AES-256-GCM; o código não trafega.
 *  Fala HTTP simples por socket só com o endereço que o usuário digitou: o resto do app continua só com HTTPS
 *  (res/xml/rede.xml), e o que passa por aqui já vai cifrado.
 *  Java puro (sem nada do Android): dá para testar no computador contra o servidor do PC. */
final class Sincronia {
    static final String SAL = "nova-sincronia-v1";
    static final int ITER = 60000, PORTA = 47813;
    static final String CAMINHO = "/nova-sync";
    private static final String ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RND = new SecureRandom();

    private Sincronia() {}

    static String normCodigo(String c) {
        StringBuilder b = new StringBuilder();
        if (c != null) for (char ch : c.toUpperCase().toCharArray()) if ((ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')) b.append(ch);
        return b.toString();
    }
    static boolean codigoValido(String c) {
        String n = normCodigo(c); if (n.length() != 12) return false;
        for (char ch : n.toCharArray()) if (ALF.indexOf(ch) < 0) return false;
        return true;
    }

    /** PBKDF2-HMAC-SHA256 feito à mão (o SecretKeyFactory "PBKDF2WithHmacSHA256" só existe do Android 8 em diante) */
    static byte[] derivar(String codigo) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(normCodigo(codigo).getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] sal = SAL.getBytes(StandardCharsets.UTF_8);
        mac.update(sal); mac.update(new byte[]{0, 0, 0, 1});
        byte[] u = mac.doFinal(), t = u.clone();
        for (int i = 1; i < ITER; i++) { u = mac.doFinal(u); for (int j = 0; j < t.length; j++) t[j] ^= u[j]; }
        return t;   // 32 bytes = um bloco
    }

    static String cifrar(byte[] chave, String json) throws Exception {
        byte[] iv = new byte[12]; RND.nextBytes(iv);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(chave, "AES"), new GCMParameterSpec(128, iv));
        byte[] d = c.doFinal(json.getBytes(StandardCharsets.UTF_8));   // texto cifrado + etiqueta (igual ao Node)
        return "{\"v\":1,\"iv\":\"" + B64.cod(iv) + "\",\"d\":\"" + B64.cod(d) + "\"}";
    }

    static String decifrar(byte[] chave, String env) throws Exception {
        String iv = campo(env, "iv"), d = campo(env, "d");
        if (iv == null || d == null) throw new Exception("resposta sem envelope");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(chave, "AES"), new GCMParameterSpec(128, B64.dec(iv)));
        return new String(c.doFinal(B64.dec(d)), StandardCharsets.UTF_8);
    }

    /** lê um campo de texto simples ("iv", "d", "erro") de um JSON pequeno, sem depender do org.json do Android */
    static String campo(String json, String nome) {
        if (json == null) return null;
        int i = json.indexOf("\"" + nome + "\""); if (i < 0) return null;
        i = json.indexOf(':', i); if (i < 0) return null;
        int a = json.indexOf('"', i + 1); if (a < 0) return null;
        StringBuilder b = new StringBuilder();
        for (int k = a + 1; k < json.length(); k++) {
            char ch = json.charAt(k);
            if (ch == '\\' && k + 1 < json.length()) {
                char e = json.charAt(++k);
                if (e == 'n') b.append('\n'); else if (e == 't') b.append('\t'); else if (e == 'r') b.append('\r');
                else if (e == 'b') b.append('\b'); else if (e == 'f') b.append('\f');
                else if (e == 'u' && k + 4 < json.length()) { b.append((char) Integer.parseInt(json.substring(k + 1, k + 5), 16)); k += 4; }
                else b.append(e);
                continue;
            }
            if (ch == '"') return b.toString();
            b.append(ch);
        }
        return null;
    }

    /** "192.168.0.10" ou "192.168.0.10:47813" → {host, porta}; só IPs e nomes simples */
    static Object[] endereco(String e) throws Exception {
        String s = e == null ? "" : e.trim().replaceFirst("^https?://", "").replaceAll("/.*$", "");
        String host = s; int porta = PORTA;
        int dp = s.lastIndexOf(':');
        if (dp > 0) { host = s.substring(0, dp); porta = Integer.parseInt(s.substring(dp + 1)); }
        if (!host.matches("[A-Za-z0-9.\\-]{1,80}") || porta < 1 || porta > 65535) throw new Exception("endereço inválido");
        return new Object[]{host, porta};
    }

    /** resultado: {status http, texto} — texto já decifrado quando status=200 */
    static String[] enviar(String endereco, byte[] chave, String pedidoJson, int msTempo) throws Exception {
        Object[] hp = endereco(endereco);
        String corpo = cifrar(chave, pedidoJson);
        byte[] b = corpo.getBytes(StandardCharsets.UTF_8);
        try (Socket so = new Socket()) {
            so.connect(new InetSocketAddress((String) hp[0], (Integer) hp[1]), Math.min(msTempo, 6000));
            so.setSoTimeout(msTempo);
            OutputStream o = so.getOutputStream();
            String cab = "POST " + CAMINHO + " HTTP/1.0\r\nHost: " + hp[0] + "\r\nContent-Type: application/json\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n";
            o.write(cab.getBytes(StandardCharsets.US_ASCII)); o.write(b); o.flush();
            String r = lerTudo(so.getInputStream());
            int fim = r.indexOf("\r\n\r\n"); if (fim < 0) throw new Exception("resposta incompleta");
            String linha = r.substring(0, r.indexOf("\r\n")), resto = r.substring(fim + 4);
            String[] p = linha.split(" ");
            int st = p.length > 1 ? Integer.parseInt(p[1]) : 0;
            if (st != 200) { String er = campo(resto, "erro"); return new String[]{String.valueOf(st), er == null ? resto : er}; }
            return new String[]{"200", decifrar(chave, resto)};
        }
    }

    private static String lerTudo(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[16384]; int n;
        while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > 8_000_000) throw new Exception("resposta grande demais"); }
        return o.toString("UTF-8");
    }

    /** Aviso que chegou pelo Firebase (src/celular-push.js): decifra e confere a hora.
     *  Devolve {origem, texto, falar, url} ou null se for velho demais (entregue atrasado) ou inválido. */
    static String[] abrirAviso(byte[] chave, String envelope, long agora) throws Exception {
        String p = decifrar(chave, envelope);
        String ts = campo(p, "ts"), texto = campo(p, "texto"), origem = campo(p, "origem");
        if (ts == null || texto == null) return null;
        long t = Long.parseLong(ts);
        if (agora - t > 20 * 60_000L || t - agora > 10 * 60_000L) return null;
        if (!"zona".equals(origem)) origem = "agenda";
        return new String[]{origem, texto.trim(), paraFalar(texto), primeiraUrl(texto)};
    }
    /** o que vai ser falado: sem emoji, sem link e sem a linha "Regularizar:" (igual ao AlertaListener) */
    static String paraFalar(String t) {
        return t.replaceAll("(?m)^\\s*Regularizar:.*$", "").replaceAll("https?://\\S+", "")
                .replaceAll("[\\x{1F300}-\\x{1FAFF}\\x{2600}-\\x{27BF}\\x{23F0}-\\x{23FF}\\x{FE0F}]", "").replaceAll("\\s+", " ").trim();
    }
    static String primeiraUrl(String t) { java.util.regex.Matcher m = java.util.regex.Pattern.compile("https?://\\S+").matcher(t); return m.find() ? m.group() : ""; }

    /** Base64 padrão (o java.util.Base64 só existe do Android 8 em diante) */
    static final class B64 {
        private static final char[] T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();
        static String cod(byte[] d) {
            StringBuilder b = new StringBuilder((d.length + 2) / 3 * 4);
            for (int i = 0; i < d.length; i += 3) {
                int n = (d[i] & 255) << 16 | (i + 1 < d.length ? (d[i + 1] & 255) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 255 : 0);
                b.append(T[n >> 18 & 63]).append(T[n >> 12 & 63]).append(i + 1 < d.length ? T[n >> 6 & 63] : '=').append(i + 2 < d.length ? T[n & 63] : '=');
            }
            return b.toString();
        }
        static byte[] dec(String s) {
            int[] v = new int[128]; java.util.Arrays.fill(v, -1); for (int i = 0; i < T.length; i++) v[T[i]] = i;
            ByteArrayOutputStream o = new ByteArrayOutputStream(); int acc = 0, bits = 0;
            for (char ch : s.toCharArray()) { if (ch == '=' || ch >= 128 || v[ch] < 0) continue; acc = acc << 6 | v[ch]; bits += 6; if (bits >= 8) { bits -= 8; o.write(acc >> bits & 255); } }
            return o.toByteArray();
        }
    }
}
