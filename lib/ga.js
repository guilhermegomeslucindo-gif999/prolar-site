'use strict';
// Acesso ao Google Analytics 4 (Data API v1beta) com conta de serviço, sem dependências.
const crypto = require('crypto');

const ESCOPO = 'https://www.googleapis.com/auth/analytics.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://analyticsdata.googleapis.com/v1beta';

class ErroGA extends Error {
  constructor(msg, status, codigo) { super(msg); this.status = status || 500; this.codigo = codigo || null; }
}

function credenciais(texto) {
  if (!texto) throw new ErroGA('A variável GA_CREDENTIALS não está configurada na Vercel.', 500, 'sem_credencial');
  let c;
  try { c = JSON.parse(String(texto).trim()); }
  catch (e) { throw new ErroGA('GA_CREDENTIALS não é um JSON válido. Cole o conteúdo inteiro do arquivo .json, do { ao }.', 500, 'credencial_invalida'); }
  if (!c.client_email || !c.private_key) throw new ErroGA('O JSON em GA_CREDENTIALS não parece ser a chave de uma conta de serviço.', 500, 'credencial_invalida');
  // se colaram com "\n" literal, corrige
  c.private_key = String(c.private_key).replace(/\\n/g, '\n');
  return c;
}

const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let TOKEN = null; // { valor, expira, email }

async function token(cred, fetcher) {
  const agora = Math.floor(Date.now() / 1000);
  if (TOKEN && TOKEN.email === cred.client_email && TOKEN.expira - 120 > agora) return TOKEN.valor;
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const corpo = b64url(JSON.stringify({ iss: cred.client_email, scope: ESCOPO, aud: TOKEN_URL, iat: agora, exp: agora + 3600 }));
  let assinatura;
  try { assinatura = crypto.createSign('RSA-SHA256').update(cab + '.' + corpo).sign(cred.private_key); }
  catch (e) { throw new ErroGA('Não foi possível ler a chave privada de GA_CREDENTIALS. Gere uma nova chave JSON e cole de novo.', 500, 'credencial_invalida'); }
  const jwt = cab + '.' + corpo + '.' + b64url(assinatura);
  const r = await fetcher(TOKEN_URL, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    throw new ErroGA('O Google recusou a chave da conta de serviço (' + (j.error_description || j.error || r.status) + '). A chave pode ter sido apagada; gere uma nova.', 401, 'token');
  }
  TOKEN = { valor: j.access_token, expira: agora + (j.expires_in || 3600), email: cred.client_email };
  return TOKEN.valor;
}

function traduz(status, j) {
  const e = (j && j.error) || {};
  const msg = e.message || '';
  if (status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg + JSON.stringify(e.details || ''))) {
    return new ErroGA('A API do Google Analytics (Analytics Data API) está desativada no projeto do Google Cloud.', 403, 'api_desativada');
  }
  if (status === 403) return new ErroGA('A conta de serviço não tem acesso a esta propriedade do Analytics. Confira se ela foi adicionada como Leitor e se o GA_PROPERTY_ID está certo.', 403, 'sem_acesso');
  if (status === 429 || e.status === 'RESOURCE_EXHAUSTED') return new ErroGA('O Google Analytics pediu uma pausa nas consultas (cota atingida). Os números voltam em alguns minutos.', 429, 'cota');
  if (status === 400) return new ErroGA('Consulta recusada pelo Google Analytics: ' + msg, 400, 'consulta');
  if (status === 404) return new ErroGA('Propriedade do Analytics não encontrada. Confira o GA_PROPERTY_ID (são só números, sem o G-).', 404, 'propriedade');
  return new ErroGA('Erro do Google Analytics (' + status + '): ' + msg, status || 500, 'ga');
}

function cliente({ credenciaisJSON, propriedade, fetcher }) {
  const f = fetcher || fetch;
  const cred = credenciais(credenciaisJSON);
  const prop = String(propriedade || '').replace(/^properties\//, '').trim();
  if (!/^\d{5,15}$/.test(prop)) throw new ErroGA('GA_PROPERTY_ID não está configurado ou não é um número (ex.: 287762293).', 500, 'propriedade');

  async function chama(caminho, corpo) {
    const t = await token(cred, f);
    let ultimo;
    for (let i = 0; i < 2; i++) {
      const r = await f(API + '/properties/' + prop + ':' + caminho, {
        method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      ultimo = traduz(r.status, j);
      if (!(r.status >= 500)) break; // só repete erro do servidor
    }
    throw ultimo;
  }

  // até 5 relatórios por chamada
  async function relatorios(lista) {
    const saida = [];
    for (let i = 0; i < lista.length; i += 5) {
      const j = await chama('batchRunReports', { requests: lista.slice(i, i + 5) });
      (j.reports || []).forEach((r) => saida.push(r));
    }
    return saida;
  }
  return { relatorios, propriedade: prop };
}

// transforma um relatório em linhas { dims: {nome: valor}, m: {nome: número} }
function linhas(rel) {
  const dh = (rel.dimensionHeaders || []).map((d) => d.name);
  const mh = (rel.metricHeaders || []).map((m) => m.name);
  return (rel.rows || []).map((row) => {
    const dims = {}, m = {};
    (row.dimensionValues || []).forEach((v, i) => { dims[dh[i]] = v.value; });
    (row.metricValues || []).forEach((v, i) => { m[mh[i]] = Number(v.value) || 0; });
    return { dims, m };
  });
}

module.exports = { cliente, linhas, ErroGA, _reset: () => { TOKEN = null; } };
