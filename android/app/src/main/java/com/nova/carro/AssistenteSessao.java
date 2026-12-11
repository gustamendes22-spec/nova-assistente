package com.nova.carro;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.service.voice.VoiceInteractionSession;
import android.service.voice.VoiceInteractionSessionService;

/** Quando o usuário chama o assistente: abre a NOVA ouvindo e fecha a sessão do sistema. */
public class AssistenteSessao extends VoiceInteractionSessionService {
    @Override public VoiceInteractionSession onNewSession(Bundle args) { return new Sessao(this); }

    static final class Sessao extends VoiceInteractionSession {
        Sessao(Context c) { super(c); }
        @Override public void onShow(Bundle args, int flags) {
            super.onShow(args, flags);
            Intent i = new Intent(getContext(), MainActivity.class).setAction("com.nova.carro.ouvir").putExtra("nova_acao", "ouvir")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try { startAssistantActivity(i); } catch (Exception e) { try { getContext().startActivity(i); } catch (Exception ignored) {} }
            hide();
        }
    }
}
