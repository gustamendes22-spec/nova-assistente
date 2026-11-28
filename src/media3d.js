/* NOVA — mídia: criar imagens (gratuito) e dados para o holograma 3D.
   Nada aqui grava arquivos do usuário: só lê (arquivos que ele pediu para abrir) ou baixa para a memória. */
'use strict';
const fsp = require('fs').promises;
const path = require('path');
const tools = require('./tools');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function baixar(url, { ms = 30000, max = 40e6, headers = {} } = {}) {
  if (!/^https:\/\//i.test(String(url || ''))) throw new Error('Só endereços https.');
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 NOVA', ...headers } });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; try { e.body = (await r.text()).slice(0, 400); } catch (_) {} throw e; }
    const tam = +r.headers.get('content-length') || 0; if (tam > max) throw new Error('Arquivo grande demais.');
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > max) throw new Error('Arquivo grande demais.');
    return { buf, tipo: (r.headers.get('content-type') || '').split(';')[0] };
  } finally { clearTimeout(to); }
}

/* ---------- criar imagens: Pollinations (gratuito, sem chave; anônimo = 1 pedido a cada ~15 s) ---------- */
// Pollinations grátis: 1 imagem a cada ~45 s por IP (responde 402 FREE_LIMIT "Retry after Ns")
let ultimaImg = 0;
const esperaDe = e => { const m = /retry after (\d+)\s*s/i.exec((e && e.body) || ''); return m ? (+m[1] + 1) * 1000 : 0; };
async function criar_imagem({ descricao, quantidade = 1, largura = 1024, altura = 1024 } = {}) {
  const p = String(descricao || '').trim().slice(0, 900); if (!p) throw new Error('Descreva a imagem que você quer.');
  const n = Math.max(1, Math.min(4, +quantidade || 1));
  const w = Math.max(256, Math.min(1536, +largura || 1024)), h = Math.max(256, Math.min(1536, +altura || 1024));
  const imagens = [];
  for (let i = 0; i < n; i++) {
    const falta = ultimaImg + 46000 - Date.now(); if (falta > 0) await sleep(falta);
    const seed = Math.floor(Math.random() * 1e9);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(p)}?width=${w}&height=${h}&seed=${seed}&nologo=true&safe=true&model=flux`;
    let ok = null, ultimoErro = null;
    for (let t = 0; t < 4 && !ok; t++) {
      try { ultimaImg = Date.now(); const r = await baixar(url, { ms: 120000, max: 15e6 }); if (!/^image\//.test(r.tipo)) throw new Error('resposta sem imagem'); ok = r; }
      catch (e) {
        ultimoErro = e;
        const ms = esperaDe(e);
        if (ms && ms <= 70000) await sleep(ms);                       // limite grátis: espera o tempo que o serviço pediu
        else if (e.status === 402 || e.status === 401) break;        // pediu conta/pagamento: não insiste
        else if (e.status === 429 || e.status >= 500) await sleep(16000);
        else if (t < 3) await sleep(3000);
      }
    }
    if (!ok) {
      if (!imagens.length) {
        const pago = ultimoErro && (ultimoErro.status === 402 || ultimoErro.status === 401) && !esperaDe(ultimoErro);
        throw new Error(pago ? 'O serviço gratuito de imagens passou a exigir conta para esse pedido. Não usei nada pago.' : 'O serviço gratuito de imagens não respondeu agora (' + (ultimoErro && ultimoErro.message) + '). Tente de novo em um minuto.');
      }
      break;
    }
    imagens.push({ imagem: url, exibir: `data:${ok.tipo};base64,${ok.buf.toString('base64')}`, titulo: p.slice(0, 80) });
  }
  return { fonte: 'Pollinations (gratuito)', descricao: p, imagens };
}

/* ---------- ler um arquivo 3D ou imagem que o usuário pediu para abrir (só leitura) ---------- */
const EXT3D = /\.(glb|gltf|obj|stl|fbx|ply)$/i, EXTIMG = /\.(png|jpe?g|webp|gif|bmp)$/i;
async function arquivo_3d_ler({ caminho } = {}) {
  const f = tools.checkAllowed(tools.resolvePath(caminho));
  if (!EXT3D.test(f) && !EXTIMG.test(f)) throw new Error('Eu abro modelos 3D (.glb, .gltf, .obj, .stl, .fbx, .ply) e imagens (.png, .jpg, .webp).');
  const st = await fsp.stat(f); if (st.size > 60e6) throw new Error('Arquivo grande demais (máximo 60 MB).');
  const buf = await fsp.readFile(f);
  if (/\.gltf$/i.test(f) && /"uri"\s*:\s*"(?!data:)/.test(buf.toString('utf8'))) throw new Error('Esse .gltf usa arquivos separados (.bin/texturas). Use a versão .glb (arquivo único) do modelo.');
  return { nome: path.basename(f), ext: path.extname(f).slice(1).toLowerCase(), bytes: buf.length, base64: buf.toString('base64') };
}
// baixa uma imagem/modelo da internet para a memória (sem gravar) — evita bloqueios de CORS no holograma
async function url_binario({ url } = {}) {
  const r = await baixar(url, { ms: 45000, max: 40e6 });
  return { tipo: r.tipo, bytes: r.buf.length, base64: r.buf.toString('base64') };
}

/* ---------- modelos 3D gratuitos ---------- */
// Khronos (exemplos oficiais do glTF, arquivo único .glb)
const KH = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/';
const KH2 = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/main/2.0/';   // repositório antigo (motor, câmbio, buggy)
const KHRONOS = {
  pato: 'Duck', duck: 'Duck', abacate: 'Avocado', avocado: 'Avocado', capacete: 'DamagedHelmet', helmet: 'DamagedHelmet', raposa: 'Fox', fox: 'Fox',
  lanterna: 'Lantern', lantern: 'Lantern', garrafa: 'WaterBottle', bottle: 'WaterBottle', 'carro de brinquedo': 'ToyCar', 'toy car': 'ToyCar',
  robo: 'BrainStem', robot: 'BrainStem', boombox: 'BoomBox', 'caixa de som': 'BoomBox', radio: 'BoomBox',
  camera: 'AntiqueCamera', cadeira: 'SheenChair', chair: 'SheenChair', tenis: 'MaterialsVariantsShoe', sapato: 'MaterialsVariantsShoe', shoe: 'MaterialsVariantsShoe',
  dragao: 'DragonAttenuation', dragon: 'DragonAttenuation', sofa: 'GlamVelvetSofa', caminhao: 'CesiumMilkTruck', truck: 'CesiumMilkTruck',
  homem: 'CesiumMan', pessoa: 'CesiumMan', boneco: 'CesiumMan', xadrez: 'ABeautifulGame', chess: 'ABeautifulGame', relogio: 'ChronographWatch', watch: 'ChronographWatch',
  carro: 'CarConcept', car: 'CarConcept', 'carro esportivo': 'CarConcept',
  motor: '@2CylinderEngine', engine: '@2CylinderEngine', 'caixa de cambio': '@GearboxAssy', cambio: '@GearboxAssy', gearbox: '@GearboxAssy', buggy: '@Buggy',
};
const tira = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
let phCache = null, phTs = 0;
async function polyhaven() {
  if (phCache && Date.now() - phTs < 24 * 3600e3) return phCache;
  const r = await baixar('https://api.polyhaven.com/assets?t=models', { ms: 15000, max: 20e6 });
  phCache = JSON.parse(r.buf.toString('utf8')); phTs = Date.now(); return phCache;
}
async function modelo3d_buscar({ busca, busca_em_ingles } = {}) {
  const pt = tira(busca), en = tira(busca_em_ingles || busca);
  const res = [];
  const kh = KHRONOS[pt] || KHRONOS[en] || Object.entries(KHRONOS).find(([k]) => pt.includes(k) || en.includes(k))?.[1];
  if (kh) { const n = kh.replace(/^@/, ''); res.push({ fonte: 'Khronos', nome: n, url: kh[0] === '@' ? `${KH2}${n}/glTF-Binary/${n}.glb` : `${KH}${n}/glTF-Binary/${n}.glb`, formato: 'glb' }); }
  try {
    const all = await polyhaven();
    const termos = en.split(/[\s,]+/).filter(t => t.length > 2);
    const pont = Object.entries(all).map(([id, a]) => {
      const txt = tira([id, a.name, ...(a.tags || []), ...(a.categories || [])].join(' '));
      return { id, nome: a.name, p: termos.reduce((s, t) => s + (txt.includes(t) ? (tira(a.name).includes(t) ? 3 : 1) : 0), 0) };
    }).filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 5);
    for (const x of pont) res.push({ fonte: 'Poly Haven', id: x.id, nome: x.nome, formato: 'polyhaven' });
  } catch (_) {}
  return { busca: busca || busca_em_ingles, resultados: res };
}
// Poly Haven: devolve o FBX 1k (arquivo único; para o holograma só a forma importa)
async function modelo3d_polyhaven({ id } = {}) {
  const r = await baixar('https://api.polyhaven.com/files/' + encodeURIComponent(String(id || '')), { ms: 15000, max: 5e6 });
  const j = JSON.parse(r.buf.toString('utf8'));
  const fbx = j.fbx && (j.fbx['1k'] || j.fbx['2k'] || Object.values(j.fbx)[0]);
  const url = fbx && (fbx.fbx ? fbx.fbx.url : fbx.url);
  if (!url) throw new Error('Esse modelo não tem versão FBX.');
  const b = await baixar(url, { ms: 60000, max: 60e6 });
  return { nome: id, ext: 'fbx', bytes: b.buf.length, base64: b.buf.toString('base64') };
}

module.exports = { TOOLS: { criar_imagem, arquivo_3d_ler, url_binario, modelo3d_buscar, modelo3d_polyhaven }, _t: { KHRONOS } };
