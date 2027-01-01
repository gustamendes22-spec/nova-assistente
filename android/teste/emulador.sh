#!/bin/bash
# A vigia da zona azul num Android de verdade: login, leitura com a tela apagada, chamada, app encerrado, sem internet e reinício.
P=${APP_ID:-com.nova.carro}; APK=${APP_APK:-android/app/build/outputs/apk/imitacao/app-imitacao.apk}; C=localhost:8099/controle; FALHAS=0; L=/tmp/log.txt
node android/teste/portal-falso.js 8099 > /tmp/portal.txt & sleep 1
certo() { if [ "$1" = 0 ]; then echo "PASSOU  $2"; else echo "FALHOU  $2"; FALHAS=$((FALHAS+1)); adb logcat -d | grep -E "NOVA|chromium|AndroidRuntime|ForegroundService" | tail -25; fi; }
conta() { adb logcat -d -s NOVA | grep -c "$1"; }
espera() { local n0=$1 t=$2 q=$3; for i in $(seq 1 "$t"); do [ "$(conta "$q")" -gt "$n0" ] && return 0; sleep 1; done; return 1; }
foto() { adb exec-out screencap -p > /tmp/f.png; convert /tmp/f.png -resize 300x -quality 55 /tmp/f.jpg && echo "FOTO $1 $(base64 -w0 /tmp/f.jpg)"; }
adb root; sleep 4; adb wait-for-device; adb install -r -g $APK || exit 1
adb shell appops set $P USE_FULL_SCREEN_INTENT allow; adb shell dumpsys deviceidle whitelist +$P > /dev/null; adb shell locksettings set-disabled true; adb logcat -c
D=/data/data/$P/shared_prefs; U=$(adb shell stat -c %U /data/data/$P | tr -d '\r')
cat > /tmp/zona.xml <<'X'
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map><string name="e">{"carros":[{"placa":"ABC-1D23","apelido":"Gol"},{"placa":"XYZ-1234","apelido":"Saveiro"}],"horas":4,"som":true}</string></map>
X
adb shell mkdir -p $D; adb push /tmp/zona.xml $D/zona.xml > /dev/null; adb shell chown -R "$U:$U" $D; adb shell restorecon -R $D
estado() { adb shell cat $D/zona.xml; }
curl -s "$C?avisar=ABC-1D23&min=1500" > /dev/null                                    # um aviso de ontem: não pode tocar

adb shell am start -W -n $P/.ZonaLogin > /dev/null; sleep 4; foto login; for i in $(seq 1 30); do estado | grep -q 'entrou&quot;:true' && break; sleep 1; done
estado | grep -q 'entrou&quot;:true'; certo $? "percebeu sozinha que ele entrou no site"; curl -s "$C?auto=0" > /dev/null
adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 14; foto inicio; adb shell input tap 540 2230; sleep 4; foto gota; adb shell input keyevent 4; sleep 2; adb shell input tap 980 2230; sleep 3; foto tudo; adb shell input keyevent 4; sleep 1; adb shell am start -W -n $P/.VerWidget > /dev/null; sleep 2; foto widget; adb shell am start-foreground-service -n $P/.Vigia -a nova.zona.ESTACIONEI --es placa ABC-1D23 > /dev/null
espera 0 60 "zona: conferida"; certo $? "primeira conferência"; [ "$(conta 'evento LIGA')" = 0 ]; certo $? "aviso antigo não tocou"
adb shell am start -W -n $P/.MainActivity --es nova_acao zona > /dev/null; sleep 4; foto vigiando
adb shell cmd statusbar expand-notifications; sleep 2; foto cortina; adb shell cmd statusbar collapse; sleep 1; adb shell input keyevent 3; sleep 1; adb shell input keyevent 223; sleep 2; adb shell dumpsys battery unplug; adb shell dumpsys deviceidle force-idle | tail -1
adb shell dumpsys power | grep -m1 mWakefulness; N=$(conta "zona: conferida"); T=$SECONDS; espera "$N" 170 "zona: conferida"; certo $? "conferiu com a tela apagada, em economia profunda ($((SECONDS-T)) s)"
N=$(conta "zona: conferida"); espera "$N" 170 "zona: conferida"; certo $? "e de novo, sozinha"
curl -s "$C?avisar=ABC-1D23" > /dev/null; T=$SECONDS; espera 0 170 "evento LIGA"; certo $? "achou o aviso com a tela apagada ($((SECONDS-T)) s)"; sleep 4
adb shell dumpsys activity activities | grep -E "ResumedActivity" | grep -q Chamada; certo $? "a chamada apareceu por cima da tela apagada"; adb shell dumpsys power | grep -m1 mWakefulness= | grep -q Awake; certo $? "a tela acendeu"; foto chamada
if [ -n "$RAPIDO" ]; then adb shell input tap 780 2150; sleep 6; foto atendi; kill %1; exit $FALHAS; fi
N=$(conta "evento LIGA"); espera "$N" 170 "evento LIGA"; certo $? "sem resposta, chamou de novo"
curl -s "$C?resolver=ABC-1D23" > /dev/null; espera 0 170 "evento RESOLVEU"; certo $? "viu que o aviso foi resolvido"
adb shell dumpsys deviceidle unforce > /dev/null; adb shell input keyevent 223
PID=$(adb shell pidof $P | tr -d '\r'); N=$(conta "zona: conferida"); adb shell kill -9 "$PID"; T=$SECONDS; espera "$N" 330 "zona: conferida"; certo $? "encerrada pelo sistema, voltou e continuou logada ($((SECONDS-T)) s)"
adb shell svc wifi disable; adb shell svc data disable; espera 0 200 "evento FALHA"; certo $? "sem internet: avisou"; N=$(conta "zona: conferida"); adb shell svc wifi enable; adb shell svc data enable; espera "$N" 90 "zona: conferida"; certo $? "internet voltou: conferiu na hora"
adb logcat -d -s NOVA > $L; adb shell sync; sleep 3; adb reboot; sleep 25; adb wait-for-device; for i in $(seq 1 120); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; adb root; sleep 3; adb wait-for-device
espera 0 200 "zona: conferida"; certo $? "celular reiniciado: voltou a vigiar sozinha, ainda logada"
N=$(conta "evento FALHA"); curl -s "$C?derrubar=1" > /dev/null; espera "$N" 170 "evento FALHA"; certo $? "login caiu: avisou"; adb logcat -d -s NOVA | grep -q "falha login"; certo $? "e soube que era o login"
adb shell am start -W -n $P/.MainActivity --es nova_acao zona > /dev/null; sleep 5; foto caiu
adb shell am start-foreground-service -n $P/.Vigia -a nova.zona.SAI > /dev/null; sleep 4; adb shell dumpsys activity services $P | grep -q "ServiceRecord.*Vigia"; [ $? != 0 ]; certo $? "Saí: parou"
adb logcat -d | grep -A12 "FATAL EXCEPTION" | head -30; kill %1; echo "FIM: $FALHAS falha(s)"; exit $FALHAS
