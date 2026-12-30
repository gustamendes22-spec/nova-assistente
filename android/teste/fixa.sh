#!/bin/bash
# A notificação fixa num Android de verdade: aparece, atualiza, continua com as abas fechadas e o app encerrado, e só sai no Sair.
P=${APP_ID:-com.nova.carro}; APK=${APP_APK:-android/app/build/outputs/apk/imitacao/app-imitacao.apk}; FALHAS=0; D=/data/data/$P/shared_prefs
node android/teste/portal-falso.js 8099 > /tmp/portal.txt & sleep 1
certo() { if [ "$1" = 0 ]; then echo "PASSOU  $2"; else echo "FALHOU  $2"; FALHAS=$((FALHAS+1)); adb logcat -d | grep -E "NOVA|AndroidRuntime|ForegroundService|RemoteViews|StatusBar" | tail -25; fi; }
foto() { adb exec-out screencap -p > /tmp/f.png; convert /tmp/f.png -resize 420x -quality 70 /tmp/f.jpg && echo "FOTO $1 $(base64 -w0 /tmp/f.jpg)"; }
abre() { adb shell cmd statusbar expand-notifications; sleep 2; }; fecha() { adb shell cmd statusbar collapse; sleep 1; }
tela() { for i in 1 2 3; do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml > /tmp/u.xml; grep -q hierarchy /tmp/u.xml && break; sleep 1; done; }
tem() { tela; grep -q "text=\"$1" /tmp/u.xml; }
toca() { tela; local b; b=$(grep -oE "text=\"$1\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]\"" /tmp/u.xml | head -1 | grep -oE '[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+' | tr '][,' '   '); [ -z "$b" ] && { echo "não achei $1"; grep -oE 'text="[^"]+"' /tmp/u.xml | head -40; return 1; }; set -- $b; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 2; }
# abre a notificação da NOVA (a setinha), se ela estiver fechada
estica() { tela; if grep -q 'text="Falar"' /tmp/u.xml; then return; fi; local b; b=$(python3 -I - <<'X'
import re
s=open('/tmp/u.xml').read(); i=s.find('com.nova.carro:id/fxGrande'); m=re.findall(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',s[i:i+900]); print(*(m[0] if i>0 and m else ()))
X
); [ -z "$b" ] && return; set -- $b; adb shell input swipe 500 "$2" 500 $(($2+500)) 400; sleep 2; }
recolhe() { local b; b=$(grep -oE 'content-desc="(Collapse|Recolher)"[^>]*' /tmp/u.xml | head -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr '][,' '   '); [ -z "$b" ] && { echo "não achei a setinha"; return; }; set -- $b; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 2; }
posta() { adb shell dumpsys notification --noredact | grep -c "NotificationRecord.*pkg=$P.* id=4720"; }
adb root; sleep 4; adb wait-for-device; adb install -r -g $APK || exit 1
adb shell locksettings set-disabled true; adb shell dumpsys deviceidle whitelist +$P > /dev/null; adb logcat -c; U=$(adb shell stat -c %U /data/data/$P | tr -d '\r'); AM=$(node -e "const d=new Date(Date.now()+864e5);d.setHours(9,0,0,0);console.log(d.getTime())")
echo '<?xml version="1.0" encoding="utf-8" standalone="yes" ?><map><string name="e">{"carros":[{"placa":"ABC-1D23","apelido":"Gol"},{"placa":"XYZ-1234","apelido":"Saveiro"}],"horas":4,"som":true,"entrou":true}</string></map>' > /tmp/zona.xml
echo "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"agenda\">[{\"q\":$AM,\"dia\":false,\"t\":\"Dentista\"}]</string></map>" > /tmp/fixa.xml
adb shell mkdir -p $D; for x in zona fixa; do adb push /tmp/$x.xml $D/$x.xml > /dev/null; done; adb shell chown -R "$U:$U" $D; adb shell restorecon -R $D
adb shell am start -W -n $P/.ZonaLogin > /dev/null; for i in $(seq 1 30); do adb shell cat $D/zona.xml | grep -q 'entrou&quot;:true' && break; sleep 1; done; sleep 2; adb shell input keyevent 3   # entra no site falso
adb shell am start-foreground-service -n $P/.Fixa > /dev/null; sleep 3; [ "$(posta)" -ge 1 ]; certo $? "a notificação aparece"
abre; tela; recolhe; foto fechada; estica; foto agenda; tem "Dentista, amanh"; certo $? "mostra o próximo da agenda"
toca "Estacionei"; tem "Os dois"; certo $? "dois carros: pergunta qual"; foto carros; toca "Gol"; sleep 3; foto gol; adb logcat -d -s NOVA | tail -8; grep -oE 'text="Gol"[^>]*' /tmp/u.xml; sleep 1; abre; estica; tem "Gol na vaga at"; certo $? "marcou o carro certo pela notificação"; sleep 25; estica; foto vaga; recolhe; foto vaga2; estica
N=$(posta); echo "notificações da NOVA: $N"; [ "$N" = 1 ]; certo $? "uma só, mesmo com a vigia ligada"
toca "Sair"; tem "Parar e sair"; certo $? "Sair com o carro na vaga avisa antes"; foto sair; toca "Continuar"; tem "Saí da vaga"; certo $? "Continuar volta ao normal"
toca "Saí da vaga"; sleep 3; abre; estica; tem "Dentista, amanh"; certo $? "saiu da vaga: volta para a agenda, sem sumir"; fecha
adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 6; adb shell input keyevent 3; sleep 1; T=$(adb shell dumpsys activity recents | grep -oE "Task\{[^}]*$P[^}]*\}|#[0-9]+ [^ ]*$P" | grep -oE "#[0-9]+" | head -1 | tr -d '#\r'); echo "tarefa $T"
[ "$(adb shell getprop ro.build.version.sdk | tr -d "\r")" -lt 31 ] && T=$(adb shell am stack list | grep -B6 "$P/" | grep -oE "Stack id=[0-9]+" | tail -1 | grep -oE "[0-9]+"); if [ -n "$T" ]; then adb shell am stack remove "$T" > /dev/null 2>&1 || adb shell am task remove "$T" > /dev/null 2>&1; fi; sleep 3; adb logcat -d -s NOVA | grep -q "abas fechadas"; certo $? "percebeu que as abas foram fechadas"; [ "$(posta)" -ge 1 ]; certo $? "abas fechadas: a notificação continua"
PID=$(adb shell pidof $P | tr -d '\r'); [ -n "$PID" ] && adb shell kill -9 "$PID"; T0=$SECONDS; R=1; for i in $(seq 1 90); do sleep 1; [ -n "$(adb shell pidof $P | tr -d '\r')" ] && [ "$(posta)" -ge 1 ] && { R=0; break; }; done; certo $R "encerrada pelo sistema: voltou sozinha ($((SECONDS-T0)) s)"
abre; estica; toca "Falar"; sleep 5; adb shell dumpsys activity activities | grep ResumedActivity | grep -q MainActivity; certo $? "Falar abre a NOVA"; adb shell input keyevent 3; sleep 1
abre; estica; toca "Sair"; sleep 3; [ "$(posta)" = 0 ]; certo $? "Sair tira a notificação"; fecha; adb shell am broadcast -n $P/.Alarmes -a nova.FIXA > /dev/null; sleep 4; [ "$(posta)" = 0 ]; certo $? "e ela não volta sozinha"
adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 5; [ "$(posta)" -ge 1 ]; certo $? "abriu a NOVA: volta"; adb shell input keyevent 3
abre; estica; tela; B=$(grep -oE 'com.nova.carro:id/fxGrande[^>]*' /tmp/u.xml | grep -oE '\[[0-9]+,[0-9]+\]' | head -1 | tr -d '[]' | cut -d, -f2); [ -n "$B" ] && adb shell input swipe 250 "$B" 1000 "$B" 180; sleep 4; [ "$(posta)" -ge 1 ]; certo $? "arrastou para o lado: volta"; fecha
adb reboot; sleep 25; adb wait-for-device; for i in $(seq 1 120); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; R=1; for i in $(seq 1 90); do [ "$(posta)" -ge 1 ] && { R=0; break; }; sleep 1; done; certo $R "celular reiniciado: a notificação volta"
adb logcat -d | grep -A12 "FATAL EXCEPTION" | head -30; kill %1; echo "FIM: $FALHAS falha(s)"; exit $FALHAS
