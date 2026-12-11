package com.nova.carro;

import android.service.voice.VoiceInteractionService;

/** Permite escolher a NOVA como "App assistente digital padrão" (Configurações → Apps → Apps padrão).
 *  Segurar o botão de início/ligar (ou o gesto do assistente) abre a NOVA já ouvindo. Não escuta nada em segundo plano. */
public class Assistente extends VoiceInteractionService {}
