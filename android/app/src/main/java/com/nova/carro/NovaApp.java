package com.nova.carro;

import android.app.Application;

/** Inicia o Firebase (se o PC já mandou a configuração) antes de qualquer tela ou aviso. */
public class NovaApp extends Application {
    @Override public void onCreate() { super.onCreate(); Push.iniciar(this); }
}
