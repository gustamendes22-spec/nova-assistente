package com.nova.carro;

import android.content.Intent;
import android.speech.RecognitionService;
import android.speech.SpeechRecognizer;

/** O Android exige que um assistente declare um serviço de reconhecimento de voz. A NOVA usa o do Google
 *  (SpeechRecognizer padrão); este só responde "não disponível" se algum app tentar usá-lo. */
public class Reconhecedor extends RecognitionService {
    @Override protected void onStartListening(Intent i, Callback c) { try { c.error(SpeechRecognizer.ERROR_CLIENT); } catch (Exception ignored) {} }
    @Override protected void onCancel(Callback c) {}
    @Override protected void onStopListening(Callback c) {}
}
