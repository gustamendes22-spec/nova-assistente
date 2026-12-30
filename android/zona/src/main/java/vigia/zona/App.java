package vigia.zona;

/** este app só tem a zona azul: a notificação fixa não mostra agenda nem o botão de falar */
public class App extends android.app.Application { @Override public void onCreate() { super.onCreate(); FixaRegras.soZona = true; } }
