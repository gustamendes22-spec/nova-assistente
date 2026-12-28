package com.nova.carro;

import android.app.Activity;
import android.os.Bundle;
import android.widget.FrameLayout;

/** só no teste do emulador: desenha o widget da zona azul como a tela inicial faria */
public class VerWidget extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); float dp = getResources().getDisplayMetrics().density; FrameLayout f = new FrameLayout(this); f.setBackgroundColor(0xFF555A60); setContentView(f);
        FrameLayout.LayoutParams l = new FrameLayout.LayoutParams((int) (330 * dp), (int) (130 * dp)); l.setMargins((int) (30 * dp), (int) (120 * dp), 0, 0); f.addView(WidgetZona.montar(this).apply(this, f), l);
    }
}
