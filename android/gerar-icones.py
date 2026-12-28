"""NOVA (celular) — ícone, chamada, widget e notificação a partir do mesmo cavalo do PC (public/cavalo-*.svg).
Uso: python3 android/gerar-icones.py   (precisa de rsvg-convert, Pillow e fonttools com brotli)"""
import io, os, re, subprocess
from PIL import Image, ImageDraw
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); RES = os.path.join(R, 'android/app/src/main/res')
def caminhos(f): return re.findall(r'<path([^>]*?)d="([^"]+)"', open(os.path.join(R, 'public', f), encoding='utf8').read())
def vetor(destino, svg, lado, ocupa, dp, nota):   # cavalo (244,5 x 217) no meio de um quadrado
    k = lado * ocupa / 244.5; x, y = (lado - 244.5 * k) / 2, (lado - 217 * k) / 2
    ps = ''.join(f'        <path android:fillColor="#FFFFFFFF"{" android:fillType=%sevenOdd%s" % (chr(34), chr(34)) if "evenodd" in a else ""} android:pathData="{d}" />\n' for a, d in caminhos(svg))
    open(os.path.join(RES, 'drawable', destino), 'w', encoding='utf8').write(f'<?xml version="1.0" encoding="utf-8"?>\n<!-- GERADO por android/gerar-icones.py: {nota} -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="{dp}dp" android:height="{dp}dp" android:viewportWidth="{lado}" android:viewportHeight="{lado}">\n    <group android:scaleX="{k:.5f}" android:scaleY="{k:.5f}" android:translateX="{x:.3f}" android:translateY="{y:.3f}">\n{ps}    </group>\n</vector>\n')
if __name__ == '__main__':
    vetor('ic_launcher_frente.xml', 'cavalo-cheio.svg', 108, .545, 108, 'o cavalo no ícone, dentro da área segura')
    vetor('ic_launcher_mono.xml', 'cavalo-cheio.svg', 108, .53, 108, 'ícone de uma cor (temas do Android 13+)')
    vetor('ic_nova_mono.xml', 'cavalo-cheio.svg', 24, .98, 24, 'notificações e bloco rápido')
    vetor('cavalo.xml', 'cavalo-luz.svg', 160, .98, 160, 'tela de chamada e widget')
    png = Image.open(io.BytesIO(subprocess.run(['rsvg-convert', '-w', '1024', '-a', os.path.join(R, 'public/cavalo-cheio.svg')], check=True, capture_output=True).stdout)).convert('RGBA')
    for nome, z in dict(mdpi=48, hdpi=72, xhdpi=96, xxhdpi=144, xxxhdpi=192).items():   # Android 7: sem ícone adaptável
        for arq, raio in (('ic_launcher', .22), ('ic_launcher_round', .5)):
            L = z * 4; f = Image.new('RGBA', (L, L), (0, 0, 0, 0)); ImageDraw.Draw(f).rounded_rectangle((0, 0, L - 1, L - 1), L * raio, fill=(0, 0, 0, 255)); w = round(L * .68); c = png.resize((w, round(w * png.height / png.width)), Image.LANCZOS); f.alpha_composite(c, ((L - c.width) // 2, (L - c.height) // 2)); f.resize((z, z), Image.LANCZOS).save(os.path.join(RES, f'mipmap-{nome}', arq + '.png'))
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(R, 'public/fontes/arreio.woff2')); f.flavor = None; os.makedirs(os.path.join(RES, 'font'), exist_ok=True); f.save(os.path.join(RES, 'font/arreio.ttf'))
