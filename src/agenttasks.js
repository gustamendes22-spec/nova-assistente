// Histórico das tarefas do modo agente: plano, etapas, ações executadas e resultado.
// Fica em userData/tarefas-agente.json (últimas 50) e permite retomar uma tarefa interrompida
// quando a NOVA ou o computador reiniciam no meio.
const fs = require('fs');
const path = require('path');
const os = require('os');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
let FILE = null, list = null;
function file() { return FILE ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'tarefas-agente.json'); }
function setFile(f) { FILE = f; list = null; }
function load() { if (list) return list; try { list = JSON.parse(fs.readFileSync(file(), 'utf8')); if (!Array.isArray(list)) list = []; } catch (_) { list = []; } return list; }
function persist() { try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(list.slice(0, 50), null, 1)); } catch (_) {} }
const S = (v, n) => String(v == null ? '' : v).slice(0, n);
const STATUS = ['rodando', 'concluida', 'interrompida', 'falhou', 'descartada', 'pausada'];   // pausada: cota grátis da IA acabou; retoma sozinha em retomar_em

async function tarefa_agente_salvar({ tarefa }) {
  const t = tarefa || {};
  if (!t.id || !/^[\w-]{3,40}$/.test(t.id)) throw new Error('Tarefa sem id.');
  load();
  const row = {
    id: t.id, pedido: S(t.pedido, 1000), objetivo: S(t.objetivo, 200), status: STATUS.includes(t.status) ? t.status : 'rodando',
    inicio: S(t.inicio, 30) || new Date().toISOString(), fim: t.fim ? S(t.fim, 30) : undefined, ia: S(t.ia, 80) || undefined,
    etapas: (Array.isArray(t.etapas) ? t.etapas : []).slice(0, 12).map(e => ({ texto: S(e.texto, 160), estado: S(e.estado, 12), resultado: e.resultado ? S(e.resultado, 160) : undefined })),
    acoes: (Array.isArray(t.acoes) ? t.acoes : []).slice(-60).map(a => ({ t: S(a.t, 30), ferramenta: S(a.ferramenta, 60), ok: !!a.ok, resumo: S(a.resumo, 160) })),
    resposta: t.resposta ? S(t.resposta, 800) : undefined,
    retomar_em: t.retomar_em ? S(t.retomar_em, 30) : undefined, motivo_pausa: t.motivo_pausa ? S(t.motivo_pausa, 160) : undefined, replanos: +t.replanos || undefined,
  };
  const i = list.findIndex(x => x.id === row.id);
  if (i >= 0) list[i] = row; else list.unshift(row);
  persist();
  return { salvo: true };
}
async function tarefa_agente_listar({ limite = 15 } = {}) {
  load();
  return { tarefas: list.slice(0, Math.min(50, +limite || 15)).map(t => ({ ...t, acoes: undefined, total_acoes: (t.acoes || []).length })) };
}
async function tarefa_agente_ver({ id }) { load(); const t = list.find(x => x.id === id); if (!t) throw new Error('Tarefa não encontrada.'); return t; }
// tarefa que ficou "rodando" quando a NOVA fechou (só oferece se for recente: até 24 h)
async function tarefa_agente_pendente() {
  load();
  const t = list.find(x => x.status === 'rodando');
  if (!t) return { pendente: null };
  if (Date.now() - new Date(t.inicio).getTime() > 24 * 3600e3) { t.status = 'interrompida'; t.fim = new Date().toISOString(); persist(); return { pendente: null }; }
  return { pendente: t };
}
async function tarefa_agente_marcar({ id, status }) {
  load(); const t = list.find(x => x.id === id); if (!t) throw new Error('Tarefa não encontrada.');
  if (!STATUS.includes(status)) throw new Error('Status inválido.');
  t.status = status; if (status !== 'rodando' && status !== 'pausada') t.fim = new Date().toISOString(); if (status === 'rodando') { delete t.fim; t.inicio = new Date().toISOString(); } persist();
  return { ok: true };
}

module.exports = { setFile, TOOLS: { tarefa_agente_salvar, tarefa_agente_listar, tarefa_agente_ver, tarefa_agente_pendente, tarefa_agente_marcar } };
