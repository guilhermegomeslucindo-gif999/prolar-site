'use strict';
const assert = require('assert');
const crypto = require('crypto');
const { mockFetch } = require('./mockga');
const handler = require('../api/site');
const { _reset } = require('../lib/ga');
const { periodos } = require('../lib/site');

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const CRED = JSON.stringify({ type: 'service_account', client_email: 'painel@teste.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });

function chama(query) {
  return new Promise((ok) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; ok(this); } };
    handler({ query }, res);
  });
}
const env = (o) => { Object.assign(process.env, o); };

(async () => {
  // períodos
  const p = periodos({ corte: '2026-11-17', fim: '2026-11-20' }, '2026-11-17');
  assert.deepStrictEqual(p.depois, { inicio: '2026-11-17', fim: '2026-11-20', dias: 4 });
  assert.deepStrictEqual(p.antes, { inicio: '2026-11-13', fim: '2026-11-16', dias: 4 });
  const p28 = periodos({ corte: '2026-11-17', fim: '2026-11-20', janela: '28' }, '2026-11-17');
  assert.strictEqual(p28.antes.inicio, '2026-10-20'); assert.strictEqual(p28.antes.dias, 28);
  const p90 = periodos({ corte: '2026-11-17', fim: '2026-11-20', janela: '90' }, '2026-11-17');
  assert.strictEqual(p90.antes.inicio, '2026-08-19'); assert.strictEqual(p90.antes.fim, '2026-11-16');

  const pl = periodos({ inicio: '2026-09-01', fim: '2026-09-30' }, '2026-11-17');
  assert.strictEqual(pl.modo, 'livre'); assert.deepStrictEqual(pl.depois, { inicio: '2026-09-01', fim: '2026-09-30', dias: 30 });
  assert.deepStrictEqual(pl.antes, { inicio: '2026-08-01', fim: '2026-08-31', dias: 31 });
  const pp = periodos({ inicio: '2026-09-10', fim: '2026-09-19' }, '2026-11-17');
  assert.deepStrictEqual(pp.antes, { inicio: '2026-08-31', fim: '2026-09-09', dias: 10 });
  // sem credencial
  env({ GA_CREDENTIALS: '', GA_PROPERTY_ID: '287762293' }); handler._limpa(); _reset();
  let r = await chama({});
  assert.strictEqual(r.code, 500); assert.match(r.body.erro, /GA_CREDENTIALS/);

  // JSON inválido
  env({ GA_CREDENTIALS: '{nao' }); r = await chama({});
  assert.match(r.body.erro, /JSON válido/);

  // propriedade errada
  env({ GA_CREDENTIALS: CRED, GA_PROPERTY_ID: 'G-ABC123' }); r = await chama({});
  assert.match(r.body.erro, /GA_PROPERTY_ID/);

  // sucesso
  env({ GA_PROPERTY_ID: '287762293' }); handler._limpa(); _reset();
  let f = mockFetch(); handler._fetch = f;
  r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  assert.strictEqual(r.code, 200, JSON.stringify(r.body));
  const d = r.body;
  assert.ok(d.totais.antes.sessoes > 0 && d.totais.depois.sessoes > 0);
  assert.strictEqual(d.diario.length, 8);
  assert.ok(d.paginas.length > 40 && d.paginas[0].depois.views > 0);
  assert.ok(d.paginas.find((x) => x.caminho === '/').depois.rolagem > 0);
  assert.ok(d.funil.depois.imovel > 0 && d.funil.depois.contato > 0 && d.funil.depois.listagem > 0);
  assert.ok(d.eventos.find((e) => e.nome === 'generate_lead').depois === null, 'evento sumido aparece sem dado no depois');
  assert.ok(d.dispositivos.find((x) => x.nome === 'mobile').depois.contatos > 0);
  assert.ok(d.entradas.length > 10);
  assert.strictEqual(f.log.filter((u) => u.includes('batchRunReports')).length, 3, 'três chamadas em lote');
  assert.strictEqual(f.log.filter((u) => u.includes('oauth2')).length, 1);

  // cache em memória: nova chamada não consulta o Google
  const antes = f.log.length; r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  assert.strictEqual(f.log.length, antes); assert.strictEqual(r.code, 200);

  // cota: devolve o último resultado com aviso
  handler._fetch = mockFetch({ status: 429, statusTexto: 'RESOURCE_EXHAUSTED' });
  // força expirar o "fresco" mexendo no relógio
  const now = Date.now; Date.now = () => now() + 20 * 60 * 1000;
  r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  Date.now = now;
  assert.strictEqual(r.code, 200); assert.match(r.body.aviso, /pausa/);

  // sem acesso
  handler._limpa(); handler._fetch = mockFetch({ status: 403, mensagem: 'User does not have sufficient permissions' });
  r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  assert.strictEqual(r.code, 403); assert.match(r.body.erro, /Leitor/);

  // API desativada
  handler._limpa(); handler._fetch = mockFetch({ status: 403, mensagem: 'Google Analytics Data API has not been used in project 1 before or it is disabled' });
  r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  assert.match(r.body.erro, /desativada/);

  // chave recusada
  handler._limpa(); _reset(); handler._fetch = mockFetch({ tokenErro: true });
  r = await chama({ corte: '2026-11-17', fim: '2026-11-20' });
  assert.strictEqual(r.code, 401); assert.match(r.body.erro, /recusou/);

  console.log('OK: todos os testes passaram');
})().catch((e) => { console.error(e); process.exit(1); });
