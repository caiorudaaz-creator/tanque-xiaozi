package br.tanque.amiguinho;

import android.service.notification.NotificationListenerService;

/**
 * Nao le nada: so existe para o Android deixar o app ver as sessoes de midia (Spotify tocando)
 * e mandar tocar por tras, sem abrir a tela do Spotify. O usuario libera em "acesso as notificacoes".
 */
public class Avisos extends NotificationListenerService { }
