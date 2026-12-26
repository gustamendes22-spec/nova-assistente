"""NOVA — gera todos os ícones do PC a partir do cavalo (public/cavalo-cheio.svg).
Uso: python3 scripts/gerar-icones.py   (precisa de rsvg-convert, Pillow, numpy e opencv-python)

- icon.ico / icon.png / nova.ico: cavalo branco com um fio preto em volta, sem quadrado. Aparece em fundo escuro e em fundo claro.
- bandeja.ico / bandeja-clara.ico: ao lado do relógio, sem fio (cada ponto conta): branco na barra escura, preto na barra clara.
- Até 24 px os riscos da crina virariam sujeira: ali eles são fechados e fica só o desenho cheio."""
import io, os, struct, subprocess, tempfile
import cv2, numpy as np
from PIL import Image

R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SVG = os.path.join(R, 'public', 'cavalo-cheio.svg')
BRANCO, PRETO = (255, 255, 255), (0, 0, 0)

def mascara(lado, ocupa):
    with tempfile.TemporaryDirectory() as d:
        png = os.path.join(d, 'c.png'); subprocess.run(['rsvg-convert', '-w', str(round(lado * ocupa)), '-a', SVG, '-o', png], check=True)
        a = np.array(Image.open(png).convert('RGBA'))[..., 3]
    m = np.zeros((lado, lado), np.uint8); y, x = (lado - a.shape[0]) // 2, (lado - a.shape[1]) // 2; m[y:y + a.shape[0], x:x + a.shape[1]] = a; return m

def morf(m, r, op):
    return m if r < 1 else op(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
cresce, encolhe = (lambda m, r: morf(m, r, cv2.dilate)), (lambda m, r: morf(m, r, cv2.erode))

def icone(z, fio=True, cor=BRANCO):
    L = z * max(4, round(1024 / z)); grossura = 0 if not fio else .046 if z < 32 else .036 if z < 48 else .026 if z < 128 else .02
    m = mascara(L, 1 - 2 * grossura - (.024 if fio else 0)); fecha = round(L * (.010 if z <= 24 else .006 if z <= 32 else 0)); m = encolhe(cresce(m, fecha), fecha)
    img = Image.new('RGBA', (z, z), (0, 0, 0, 0)); camadas = [(m, cor)]
    if fio:
        t = round(L * .05); cheio = encolhe(np.pad(cresce(m, t), t), t)[t:-t, t:-t]   # tapa os vãos da crina antes de engrossar
        camadas.insert(0, (cresce(cheio, round(L * grossura)), PRETO))
    for alfa, c in camadas:
        k = Image.new('RGBA', (z, z), c + (255,)); k.putalpha(Image.fromarray(alfa).resize((z, z), Image.LANCZOS)); img = Image.alpha_composite(img, k)
    return img

def ico(destino, imgs):
    dados = []
    for i in imgs: b = io.BytesIO(); i.save(b, 'PNG'); dados.append(b.getvalue())
    pos = 6 + 16 * len(imgs); cab = struct.pack('<HHH', 0, 1, len(imgs))
    for i, d in zip(imgs, dados): cab += struct.pack('<BBBBHHII', i.width % 256, i.height % 256, 0, 0, 1, 32, len(d), pos); pos += len(d)
    with open(os.path.join(R, destino), 'wb') as f: f.write(cab + b''.join(dados))

if __name__ == '__main__':
    app = [icone(z) for z in (16, 20, 24, 32, 40, 48, 64, 128, 256)]
    ico('assets/icon.ico', app); ico('public/nova.ico', app)
    for d in ('assets/icon.png', 'public/icon.png'): app[-1].save(os.path.join(R, d))
    icone(512).save(os.path.join(R, 'assets/icon-512.png'))
    for d, c in (('assets/bandeja.ico', BRANCO), ('assets/bandeja-clara.ico', PRETO)): ico(d, [icone(z, False, c) for z in (16, 20, 24, 28, 32, 40, 48)])
