package com.nova.carro;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Tela de chamada recebida da NOVA (aparece por cima do bloqueio). Atender abre a NOVA e ela fala o aviso. */
public class Chamada extends Activity {
    private Ringtone toque;
    private Vibrator vib;
    private final Handler h = new Handler(Looper.getMainLooper());
    private boolean decidiu = false;
    private String texto, url, origem;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true); setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) km.requestDismissKeyguard(this, null);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        texto = getIntent().getStringExtra("texto"); url = getIntent().getStringExtra("url"); origem = getIntent().getStringExtra("origem");
        if (texto == null) texto = "";

        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setGravity(Gravity.CENTER_HORIZONTAL);
        raiz.setBackgroundColor(0xFF000000);
        raiz.setPadding(48, 160, 48, 120);

        TextView nome = new TextView(this);
        nome.setText("N.O.V.A"); nome.setTextColor(0xFFE9EDF2); nome.setTextSize(44); nome.setLetterSpacing(0.4f); nome.setTypeface(Typeface.DEFAULT_BOLD); nome.setGravity(Gravity.CENTER);
        TextView sub = new TextView(this);
        sub.setText("está chamando · " + Avisos.rotulo(origem)); sub.setTextColor(0xFF9EE6FF); sub.setTextSize(20); sub.setGravity(Gravity.CENTER); sub.setPadding(0, 24, 0, 0);
        raiz.addView(nome); raiz.addView(sub);

        LinearLayout espaco = new LinearLayout(this);
        raiz.addView(espaco, new LinearLayout.LayoutParams(1, 0, 1f));

        LinearLayout botoes = new LinearLayout(this);
        botoes.setOrientation(LinearLayout.HORIZONTAL); botoes.setGravity(Gravity.CENTER);
        Button recusar = botao("Recusar", 0xFFD9443A), atender = botao("Atender", 0xFF2FB164);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, 200, 1f); lp.setMargins(24, 0, 24, 0);
        botoes.addView(recusar, lp); botoes.addView(atender, lp);
        raiz.addView(botoes);
        setContentView(raiz);

        recusar.setOnClickListener(v -> { decidiu = true; parar(); Avisos.encerrar(this); finish(); });
        atender.setOnClickListener(v -> { decidiu = true; parar(); Avisos.encerrar(this); startActivity(Avisos.atender(this, texto, url, origem)); finish(); });

        tocar();
        h.postDelayed(() -> { if (!decidiu) { parar(); Avisos.encerrar(this); Avisos.perdida(this, texto, url, origem); finish(); } }, 45000);
    }

    private Button botao(String t, int cor) {
        Button b = new Button(this);
        b.setText(t); b.setTextColor(Color.WHITE); b.setTextSize(22); b.setAllCaps(false);
        GradientDrawable g = new GradientDrawable(); g.setColor(cor); g.setCornerRadius(100); b.setBackground(g);
        return b;
    }

    // o toque e a vibração agora saem da notificação (Avisos.chamar, repetindo até decidir); tocar aqui também
    // dobraria o som. Só se o canal estiver sem som (o usuário pode ter mudado) a tela toca por conta própria.
    private void tocar() {
        if (Avisos.canalComSom(this)) return;
        try {
            toque = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
            if (toque != null) {
                toque.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
                if (Build.VERSION.SDK_INT >= 28) toque.setLooping(true);
                toque.play();
            }
        } catch (Exception ignored) {}
        try {
            vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            long[] p = {0, 800, 600};
            if (vib != null) { if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createWaveform(p, 0)); else vib.vibrate(p, 0); }
        } catch (Exception ignored) {}
    }

    private void parar() {
        h.removeCallbacksAndMessages(null);
        try { if (toque != null) toque.stop(); } catch (Exception ignored) {}
        try { if (vib != null) vib.cancel(); } catch (Exception ignored) {}
    }

    @Override protected void onDestroy() { parar(); super.onDestroy(); }
}
