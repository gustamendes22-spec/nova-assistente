#!/bin/bash
# Vigia da Vaga (android/zona): do zero, como quem acabou de instalar, com fotos; depois o roteiro completo da vigia (emulador.sh).
export APP_ID=vigia.zona APP_APK=android/zona/build/outputs/apk/imitacao/zona-imitacao.apk; P=$APP_ID; FALHAS=0
node android/teste/portal-falso.js 8099 > /tmp/portal0.txt & S=$!; sleep 1
certo() { if [ "$1" = 0 ]; then echo "PASSOU  $2"; else echo "FALHOU  $2"; FALHAS=$((FALHAS+1)); adb logcat -d | grep -E "NOVA|AndroidRuntime|chromium" | tail -20; grep -oE '(text|content-desc)="[^"]+"' /tmp/u.xml | head -40; fi; }
foto() { adb exec-out screencap -p > /tmp/f.png; convert /tmp/f.png -resize 360x -quality 65 /tmp/f.jpg && echo "FOTO $1 $(base64 -w0 /tmp/f.jpg)"; }
tela() { for i in 1 2 3; do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml > /tmp/u.xml; grep -q hierarchy /tmp/u.xml && break; sleep 1; done; }
tem() { tela; grep -qE "(text|content-desc)=\"[^\"]*$1" /tmp/u.xml; }
toca() { tela; local b; b=$(python3 -I - "$1" "${2:-0}" <<'X'
import re,sys
l=[re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n).groups() for n in re.findall(r'<node[^>]*>',open('/tmp/u.xml').read()) if re.search(r'(text|content-desc)="(?:'+sys.argv[1]+')"',n)]
print(*(l[int(sys.argv[2])] if len(l)>int(sys.argv[2]) else ()))
X
); [ -z "$b" ] && { echo "não achei $1"; return 1; }; set -- $b; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 2; }
posta() { adb shell dumpsys notification --noredact | grep -c "NotificationRecord.*pkg=$P.* id=4720"; }
if [ -n "$RAPIDO" ]; then   # só o arquivo que se entrega: instala, abre e não cai
  adb install -r android/zona/build/outputs/apk/entrega/*.apk; certo $? "o arquivo de entrega instala"; adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 8; foto entrega1; tela; toca "Allow|Permitir"; sleep 2
  tem "Preparar"; certo $? "abre na primeira tela"; tem "não é o aplicativo oficial"; certo $? "avisa que não é o oficial"; ! tem "NOVA"; certo $? "sem o nome da NOVA"; foto entrega2; toca "Entrar"; sleep 12; foto entrega3; adb logcat -d | grep -A12 "FATAL EXCEPTION" | head -20; [ -n "$(adb shell pidof $P | tr -d '\r')" ]; certo $? "continua aberto"; kill $S; echo "FIM: $FALHAS falha(s)"; exit $FALHAS
fi
adb root; sleep 4; adb wait-for-device; adb install -r -g $APP_APK || exit 1; adb shell locksettings set-disabled true; adb shell dumpsys deviceidle whitelist +$P > /dev/null; adb logcat -c
echo "permissões: $(adb shell dumpsys package $P | sed -n '/requested permissions/,/install permissions/p' | grep -oE 'android.permission.[A-Z_]+' | sort -u | tr '\n' ' ')"
adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 6; tem "Preparar"; certo $? "primeira tela: preparar"; foto preparar
toca "Entrar"; for i in $(seq 1 25); do adb shell cat /data/data/$P/shared_prefs/zona.xml 2>/dev/null | grep -q 'entrou&quot;:true' && break; sleep 1; done; sleep 2; tem "Incluir"; certo $? "entrou no site e voltou"
toca "Incluir"; toca "Placa, como ABC1D23" || { tela; grep -oE '<node[^>]*EditText[^>]*' /tmp/u.xml | head -2; B=$(grep -oE 'class="android.widget.EditText"[^>]*' /tmp/u.xml | head -1 | grep -oE '[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+' | tr '][,' '   '); set -- $B; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 1; }
adb shell input text ABC1D23; sleep 1; adb shell input keyevent 61; adb shell input text Gol; sleep 1; adb shell input keyevent 66; sleep 2; adb shell input keyevent 111; sleep 1; tem "Gol"; certo $? "incluiu o carro"; foto carros
toca "Voltar"; sleep 1; tem "Estacionou"; certo $? "pronto para usar"; foto pronto; toca "Ajustes da vigia.*"; foto ajustes; toca "Voltar"
adb shell cmd statusbar expand-notifications; sleep 3; foto notif; tem "Estacionei"; certo $? "notificação com Estacionei"; ! tem "Falar"; certo $? "sem botão de falar"; toca "Estacionei"; sleep 22; foto notif2; tem "Mais tempo"; certo $? "marcou pela notificação"
adb shell cmd statusbar collapse; sleep 1; foto vigiando; adb shell input keyevent 3; sleep 1
T=$(adb shell dumpsys activity recents | grep -oE "Task\{[^}]*$P[^}]*\}" | grep -oE "#[0-9]+" | head -1 | tr -d '#\r'); [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -lt 31 ] && T=$(adb shell am stack list | grep -B6 "$P/" | grep -oE "Stack id=[0-9]+" | tail -1 | grep -oE "[0-9]+"); adb shell am stack remove "$T" > /dev/null 2>&1; sleep 4; [ "$(posta)" = 1 ]; certo $? "abas fechadas: continua lá"
PID=$(adb shell pidof $P | tr -d '\r'); [ -n "$PID" ] && adb shell kill -9 "$PID"; R=1; for i in $(seq 1 90); do sleep 1; [ -n "$(adb shell pidof $P | tr -d '\r')" ] && [ "$(posta)" = 1 ] && { R=0; break; }; done; certo $R "encerrado pelo sistema: voltou ($i s)"
adb logcat -d | grep -A12 "FATAL EXCEPTION" | head -20; adb uninstall $P > /dev/null; kill $S; echo "FIM da instalação do zero: $FALHAS falha(s)"; sleep 2; bash android/teste/emulador.sh; exit $((FALHAS + $?))
