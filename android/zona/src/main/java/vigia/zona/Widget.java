package vigia.zona;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

final class Widget {
    static PendingIntent abrir(Context c, String acao, int cod) { return PendingIntent.getActivity(c, cod, new Intent(c, MainActivity.class).setAction("vigia.zona." + acao).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    private Widget() {}
}
