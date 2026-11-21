'use strict';
// Simula o Google (token + Analytics Data API) para testes e para ver o layout sem a chave real.
let semente = 7;
const rnd = (s) => { let x = Math.sin(s * 9301 + 49297) * 233280; return x - Math.floor(x); };
const hash = (str) => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };

const PAGINAS = [
  ['/', 1], ['/venda/', 0.55], ['/aluguel/', 0.42], ['/venda/apartamento/belo-horizonte/', 0.22], ['/aluguel/residencial_comercial/belo-horizonte/', 0.18],
  ['/venda/casa/nova-lima/', 0.08], ['/empreendimentos/', 0.07], ['/contato/', 0.05], ['/anunciar-imovel/', 0.04], ['/simulador/', 0.035],
  ['/sobre/', 0.03], ['/area-do-cliente/', 0.06], ['/blog/financas/reforma-tributaria-no-aluguel-quem-vai-pagar-ibs-e-cbs-a-partir-de-2027/', 0.05],
  ['/blog/mercado-imobiliario/o-que-faz-um-imovel-ter-mais-liquidez-no-mercado-imobiliario/', 0.03], ['/privacidade', 0.005],
];
for (let i = 0; i < 40; i++) {
  const tipos = ['apartamento-3-quartos-sion-belo-horizonte', 'cobertura-3-quartos-renascenca-belo-horizonte', 'casa-4-quartos-pampulha-belo-horizonte', 'area-privativa-3-quartos-anchieta-belo-horizonte', 'apartamento-2-quartos-buritis-belo-horizonte'];
  PAGINAS.push(['/imovel/' + (1205878 - i * 3517) + '/' + tipos[i % tipos.length] + '/', 0.12 / (1 + i * 0.35)]);
}
const EVENTOS = [['page_view', 3.1], ['session_start', 1], ['user_engagement', 1.6], ['scroll', 0.9], ['first_visit', 0.62], ['click', 0.11], ['view_search_results', 0.2], ['form_start', 0.05], ['form_submit', 0.025], ['generate_lead', 0.012], ['file_download', 0.004]];
const DISP = [['mobile', 0.74], ['desktop', 0.24], ['tablet', 0.02]];
const CANAIS = [['Paid Social', 0.38], ['Organic Search', 0.24], ['Direct', 0.18], ['Paid Search', 0.11], ['Referral', 0.05], ['Organic Social', 0.04]];
const LINKS = [['wa.me', 'https://wa.me/5531920061812', 0.6], ['wa.me', 'https://wa.me/5531935000825', 0.35], ['api.whatsapp.com', 'https://api.whatsapp.com/send?phone=5531920061812', 0.2], ['instagram.com', 'https://www.instagram.com/prolarimoveis', 0.08]];

const dias = (a, b) => { const out = []; let d = new Date(a + 'T12:00:00Z'); const f = new Date(b + 'T12:00:00Z'); while (d <= f) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); } return out; };

function linhasPara(req, corte) {
  const dn = (req.dimensions || []).map((d) => d.name);
  const mn = (req.metrics || []).map((m) => m.name);
  const ranges = req.dateRanges;
  const filtro = JSON.stringify(req.dimensionFilter || '');
  const rows = [];
  ranges.forEach((r, ri) => {
    const nDias = dias(r.startDate, r.endDate).length;
    const depois = r.name ? r.name === 'depois' : null;
    const base = 1100 * nDias; // sessões no período
    let itens;
    if (!dn.length) itens = [[[], 1]];
    else if (dn[0] === 'date') itens = dias(r.startDate, r.endDate).map((d) => [[d.replace(/-/g, '')], (1 + 0.25 * Math.sin(hash(d) % 7)) / nDias, d >= corte]);
    else if (dn[0] === 'pagePath' || dn[0] === 'landingPage') itens = PAGINAS.map(([p, w]) => [[p], w * (dn[0] === 'landingPage' ? (p === '/' ? 0.35 : p.startsWith('/imovel') ? 1.6 : 0.6) : 1)]);
    else if (dn[0] === 'eventName') itens = EVENTOS.filter(([e]) => !(e === 'generate_lead' && depois)).map(([e, w]) => [[e], w]);
    else if (dn[0] === 'deviceCategory') itens = DISP.map(([d, w]) => [[d], w]);
    else if (dn[0] === 'sessionDefaultChannelGroup') itens = CANAIS.map(([c, w]) => [[c], w]);
    else if (dn[0] === 'linkDomain') itens = LINKS.map(([d, u, w]) => [[d, u], w * 0.05]);
    else itens = [];
    if (/pagePath[^]*imovel/.test(filtro)) itens = [[[], 0.31]];
    else if (/pagePath[^]*venda\|aluguel/.test(filtro)) itens = [[[], 0.52]];
    itens.forEach(([vals, w, flagDepois]) => {
      const isDepois = depois == null ? !!flagDepois : depois;
      const k = vals.join('|') + mn.join();
      const ruido = 0.85 + rnd(hash(k) + ri) * 0.3;
      const contatoMob = vals[0] === 'mobile' && isDepois ? 0.7 : 1;
      const metricas = mn.map((m) => {
        let v;
        switch (m) {
          case 'sessions': v = base * w * ruido * (isDepois ? 1.04 : 1); break;
          case 'totalUsers': case 'activeUsers': v = base * 0.78 * w * ruido * (/whatsapp|contact|lead/i.test(filtro) ? 0.028 * contatoMob * (isDepois ? 0.86 : 1) : 1); break;
          case 'newUsers': v = base * 0.6 * w * ruido; break;
          case 'screenPageViews': v = base * 2.9 * w * ruido * (isDepois && vals[0] && vals[0].startsWith('/imovel') ? 1.18 : 1); break;
          case 'engagementRate': v = Math.min(0.95, (0.52 + rnd(hash(k)) * 0.2) * (isDepois ? (vals[0] === 'mobile' ? 0.9 : 1.08) : 1)); break;
          case 'bounceRate': v = Math.max(0.05, (0.46 - rnd(hash(k)) * 0.2) * (isDepois ? (vals[0] === 'mobile' || vals[0] === '/' ? 1.14 : 0.93) : 1)); break;
          case 'averageSessionDuration': v = (95 + rnd(hash(k)) * 120) * (isDepois ? 1.1 : 1); break;
          case 'userEngagementDuration': v = base * 0.78 * w * ruido * (35 + rnd(hash(k)) * 60) * (isDepois ? 1.12 : 1); break;
          case 'engagedSessions': v = base * 0.6 * w * ruido; break;
          case 'screenPageViewsPerSession': v = 2 + rnd(hash(k)) * 2 * (isDepois ? 1.05 : 1); break;
          case 'keyEvents': v = base * 0.012 * w * ruido * (isDepois ? 0.9 : 1); break;
          case 'eventCount':
            if (/scroll/.test(filtro)) v = base * 2.9 * w * ruido * (vals[0] && vals[0].startsWith('/imovel') ? 0.42 : 0.28) * (isDepois ? 1.15 : 1);
            else if (/whatsapp|contact|lead/i.test(filtro)) v = base * 0.04 * w * contatoMob * (isDepois ? 0.88 : 1);
            else v = base * w * ruido * (isDepois && vals[0] === 'click' ? 1.12 : 1);
            break;
          default: v = 0;
        }
        return { value: /Rate|Duration$|PerSession/.test(m) && !/userEngagement/.test(m) ? String(v) : String(Math.round(v)) };
      });
      const dv = vals.map((value) => ({ value }));
      if (ranges.length > 1) dv.push({ value: r.name || 'date_range_' + ri });
      rows.push({ dimensionValues: dv, metricValues: metricas });
    });
  });
  const dh = dn.map((name) => ({ name })); if (ranges.length > 1) dh.push({ name: 'dateRange' });
  return { dimensionHeaders: dh, metricHeaders: mn.map((name) => ({ name, type: 'TYPE_INTEGER' })), rows, rowCount: rows.length };
}

function mockFetch(opts = {}) {
  const corte = opts.corte || '2026-11-17';
  const log = [];
  const f = async (url, init) => {
    log.push(url);
    const resp = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (url.includes('oauth2')) return opts.tokenErro ? resp(400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }) : resp(200, { access_token: 'tok', expires_in: 3600 });
    if (opts.status) return resp(opts.status, { error: { code: opts.status, message: opts.mensagem || 'erro', status: opts.statusTexto || '' } });
    const corpo = JSON.parse(init.body);
    return resp(200, { reports: corpo.requests.map((r) => linhasPara(r, corte)) });
  };
  f.log = log;
  return f;
}
module.exports = { mockFetch };
