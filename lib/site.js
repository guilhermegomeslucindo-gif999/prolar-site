'use strict';
// Monta as consultas do painel do site e devolve os dados já organizados por período.
const { linhas } = require('./ga');

const RE_LISTAGEM = '^/(venda|aluguel|empreendimentos|busca|lancamentos|imoveis)(/.*)?$';
const RE_IMOVEL = '^/(imovel|empreendimento)/.+';
const RE_WHATS = '.*(wa\\.me|whatsapp\\.com).*';
const RE_EVENTO_CONTATO = '.*(whatsapp|generate_lead|form_submit|contato|contact|lead|telefone|phone).*';

const exato = (campo, valor) => ({ filter: { fieldName: campo, stringFilter: { matchType: 'EXACT', value: valor } } });
const regex = (campo, valor) => ({ filter: { fieldName: campo, stringFilter: { matchType: 'FULL_REGEXP', value: valor, caseSensitive: false } } });
const FILTRO_CONTATO = {
  orGroup: { expressions: [
    { andGroup: { expressions: [exato('eventName', 'click'), regex('linkDomain', RE_WHATS)] } },
    regex('eventName', RE_EVENTO_CONTATO),
  ] },
};

const met = (...n) => n.map((name) => ({ name }));
const dim = (...n) => n.map((name) => ({ name }));
const porMetrica = (name, desc = true) => [{ metric: { metricName: name }, desc }];

function consultas(p) {
  const dois = [
    { startDate: p.antes.inicio, endDate: p.antes.fim, name: 'antes' },
    { startDate: p.depois.inicio, endDate: p.depois.fim, name: 'depois' },
  ];
  const tudo = [{ startDate: p.antes.inicio < p.depois.inicio ? p.antes.inicio : p.depois.inicio, endDate: p.depois.fim }];
  return [
    { chave: 'totais', r: { dateRanges: dois, metrics: met('sessions', 'totalUsers', 'newUsers', 'screenPageViews', 'engagementRate', 'bounceRate', 'averageSessionDuration', 'userEngagementDuration', 'engagedSessions', 'keyEvents') } },
    { chave: 'diario', r: { dateRanges: tudo, dimensions: dim('date'), metrics: met('sessions', 'totalUsers', 'engagementRate', 'averageSessionDuration', 'keyEvents', 'screenPageViews'), orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 500 } },
    { chave: 'paginas', r: { dateRanges: dois, dimensions: dim('pagePath'), metrics: met('screenPageViews', 'activeUsers', 'userEngagementDuration', 'keyEvents'), orderBys: porMetrica('screenPageViews'), limit: 400 } },
    { chave: 'entradas', r: { dateRanges: dois, dimensions: dim('landingPage'), metrics: met('sessions', 'bounceRate', 'engagementRate', 'averageSessionDuration', 'keyEvents', 'screenPageViewsPerSession'), orderBys: porMetrica('sessions'), limit: 200 } },
    { chave: 'eventos', r: { dateRanges: dois, dimensions: dim('eventName'), metrics: met('eventCount', 'totalUsers', 'keyEvents'), orderBys: porMetrica('eventCount'), limit: 200 } },
    { chave: 'dispositivos', r: { dateRanges: dois, dimensions: dim('deviceCategory'), metrics: met('sessions', 'totalUsers', 'engagementRate', 'bounceRate', 'averageSessionDuration', 'keyEvents', 'screenPageViews') } },
    { chave: 'canais', r: { dateRanges: dois, dimensions: dim('sessionDefaultChannelGroup'), metrics: met('sessions', 'totalUsers', 'engagementRate', 'bounceRate', 'keyEvents', 'screenPageViews', 'averageSessionDuration'), orderBys: porMetrica('sessions') } },
    { chave: 'links', r: { dateRanges: dois, dimensions: dim('linkDomain', 'linkUrl'), metrics: met('eventCount', 'totalUsers'), dimensionFilter: exato('eventName', 'click'), orderBys: porMetrica('eventCount'), limit: 150 } },
    { chave: 'rolagem', r: { dateRanges: dois, dimensions: dim('pagePath'), metrics: met('eventCount'), dimensionFilter: exato('eventName', 'scroll'), limit: 400 } },
    { chave: 'f_listagem', r: { dateRanges: dois, metrics: met('totalUsers'), dimensionFilter: regex('pagePath', RE_LISTAGEM) } },
    { chave: 'f_imovel', r: { dateRanges: dois, metrics: met('totalUsers'), dimensionFilter: regex('pagePath', RE_IMOVEL) } },
    { chave: 'f_contato', r: { dateRanges: dois, metrics: met('totalUsers', 'eventCount'), dimensionFilter: FILTRO_CONTATO } },
    { chave: 'contato_disp', r: { dateRanges: dois, dimensions: dim('deviceCategory'), metrics: met('totalUsers', 'eventCount'), dimensionFilter: FILTRO_CONTATO } },
    { chave: 'contato_diario', r: { dateRanges: tudo, dimensions: dim('date'), metrics: met('totalUsers'), dimensionFilter: FILTRO_CONTATO, limit: 500 } },
    { chave: 'contato_entrada', r: { dateRanges: dois, dimensions: dim('landingPage'), metrics: met('totalUsers'), dimensionFilter: FILTRO_CONTATO, orderBys: porMetrica('totalUsers'), limit: 200 } },
  ];
}

// separa linhas por período; chaveDims = dimensões (fora dateRange) que identificam a linha
function porPeriodo(rel, chaveDims, mapa) {
  const out = new Map();
  linhas(rel).forEach(({ dims, m }) => {
    const id = chaveDims.map((d) => dims[d] || '').join('\u0001');
    const per = dims.dateRange === 'antes' ? 'antes' : 'depois';
    if (!out.has(id)) {
      const base = {}; chaveDims.forEach((d) => { base[d] = dims[d] || ''; });
      out.set(id, { base, antes: null, depois: null });
    }
    out.get(id)[per] = mapa(m);
  });
  return [...out.values()];
}
const soPeriodo = (rel, mapa) => {
  const r = { antes: null, depois: null };
  linhas(rel).forEach(({ dims, m }) => { r[dims.dateRange === 'antes' ? 'antes' : 'depois'] = mapa(m); });
  return r;
};

function organiza(p, rels) {
  const R = {}; consultas(p).forEach((c, i) => { R[c.chave] = rels[i] || {}; });
  const totais = soPeriodo(R.totais, (m) => ({
    sessoes: m.sessions, usuarios: m.totalUsers, novos: m.newUsers, views: m.screenPageViews, engajamento: m.engagementRate,
    rejeicao: m.bounceRate, duracao: m.averageSessionDuration, tempo_total: m.userEngagementDuration, engajadas: m.engagedSessions, key: m.keyEvents,
  }));
  const diario = linhas(R.diario).map(({ dims, m }) => ({
    data: dims.date.slice(0, 4) + '-' + dims.date.slice(4, 6) + '-' + dims.date.slice(6, 8),
    sessoes: m.sessions, usuarios: m.totalUsers, engajamento: m.engagementRate, duracao: m.averageSessionDuration, key: m.keyEvents, views: m.screenPageViews,
  })).sort((a, b) => (a.data < b.data ? -1 : 1));
  const cd = new Map(linhas(R.contato_diario).map(({ dims, m }) => [dims.date.slice(0, 4) + '-' + dims.date.slice(4, 6) + '-' + dims.date.slice(6, 8), m.totalUsers]));
  diario.forEach((x) => { x.contatos = cd.get(x.data) || 0; });
  const rolagem = new Map(porPeriodo(R.rolagem, ['pagePath'], (m) => m.eventCount).map((x) => [x.base.pagePath, x]));
  const paginas = porPeriodo(R.paginas, ['pagePath'], (m) => ({ views: m.screenPageViews, usuarios: m.activeUsers, tempo_total: m.userEngagementDuration, key: m.keyEvents }))
    .map((x) => {
      const r = rolagem.get(x.base.pagePath);
      if (x.antes) x.antes.rolagem = r && r.antes != null ? r.antes : 0;
      if (x.depois) x.depois.rolagem = r && r.depois != null ? r.depois : 0;
      return { caminho: x.base.pagePath, antes: x.antes, depois: x.depois };
    });
  const contEntrada = new Map(porPeriodo(R.contato_entrada, ['landingPage'], (m) => m.totalUsers).map((x) => [x.base.landingPage, x]));
  const entradas = porPeriodo(R.entradas, ['landingPage'], (m) => ({ sessoes: m.sessions, rejeicao: m.bounceRate, engajamento: m.engagementRate, duracao: m.averageSessionDuration, key: m.keyEvents, pps: m.screenPageViewsPerSession }))
    .map((x) => {
      const c = contEntrada.get(x.base.landingPage);
      if (x.antes) x.antes.contatos = (c && c.antes) || 0;
      if (x.depois) x.depois.contatos = (c && c.depois) || 0;
      return { caminho: x.base.landingPage, antes: x.antes, depois: x.depois };
    });
  const eventos = porPeriodo(R.eventos, ['eventName'], (m) => ({ total: m.eventCount, usuarios: m.totalUsers, key: m.keyEvents }))
    .map((x) => ({ nome: x.base.eventName, antes: x.antes, depois: x.depois }));
  const contDisp = new Map(porPeriodo(R.contato_disp, ['deviceCategory'], (m) => ({ usuarios: m.totalUsers, total: m.eventCount })).map((x) => [x.base.deviceCategory, x]));
  const dispositivos = porPeriodo(R.dispositivos, ['deviceCategory'], (m) => ({ sessoes: m.sessions, usuarios: m.totalUsers, engajamento: m.engagementRate, rejeicao: m.bounceRate, duracao: m.averageSessionDuration, key: m.keyEvents, views: m.screenPageViews }))
    .map((x) => {
      const c = contDisp.get(x.base.deviceCategory);
      if (x.antes) x.antes.contatos = (c && c.antes && c.antes.usuarios) || 0;
      if (x.depois) x.depois.contatos = (c && c.depois && c.depois.usuarios) || 0;
      return { nome: x.base.deviceCategory, antes: x.antes, depois: x.depois };
    });
  const canais = porPeriodo(R.canais, ['sessionDefaultChannelGroup'], (m) => ({ sessoes: m.sessions, usuarios: m.totalUsers, engajamento: m.engagementRate, rejeicao: m.bounceRate, key: m.keyEvents, views: m.screenPageViews, duracao: m.averageSessionDuration }))
    .map((x) => ({ nome: x.base.sessionDefaultChannelGroup, antes: x.antes, depois: x.depois }));
  const links = porPeriodo(R.links, ['linkDomain', 'linkUrl'], (m) => ({ total: m.eventCount, usuarios: m.totalUsers }))
    .map((x) => ({ dominio: x.base.linkDomain, url: x.base.linkUrl, antes: x.antes, depois: x.depois }));
  const u = (rel) => soPeriodo(rel, (m) => m.totalUsers);
  const fl = u(R.f_listagem), fi = u(R.f_imovel), fc = soPeriodo(R.f_contato, (m) => ({ usuarios: m.totalUsers, total: m.eventCount }));
  const funil = {};
  ['antes', 'depois'].forEach((k) => {
    funil[k] = {
      visitantes: (totais[k] && totais[k].usuarios) || 0, listagem: fl[k] || 0, imovel: fi[k] || 0,
      contato: (fc[k] && fc[k].usuarios) || 0, contatos_total: (fc[k] && fc[k].total) || 0,
    };
  });
  return { totais, diario, paginas, entradas, eventos, dispositivos, canais, links, funil };
}

// ---------- períodos ----------
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const difDias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

function periodos(q, padraoCorte) {
  const hoje = hojeSP();
  if (ISO.test(q.inicio || '')) {
    // período livre: o intervalo escolhido x o período anterior do mesmo tamanho
    let ini = q.inicio, fimL = ISO.test(q.fim || '') ? q.fim : addDias(hoje, -1);
    if (fimL > hoje) fimL = hoje;
    if (ini > fimL) ini = fimL;
    const dias = Math.min(difDias(ini, fimL) + 1, 366);
    ini = addDias(fimL, -(dias - 1));
    const fimA = addDias(ini, -1);
    // mês fechado: compara com o mês anterior inteiro (setembro x agosto)
    const ultimoDia = (iso) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };
    if (ini.slice(8) === '01' && fimL === ultimoDia(ini)) {
      const iniA = fimA.slice(0, 8) + '01';
      return { modo: 'livre', corte: ini, janela: 'mes', antes: { inicio: iniA, fim: fimA, dias: difDias(iniA, fimA) + 1 }, depois: { inicio: ini, fim: fimL, dias } };
    }
    return { modo: 'livre', corte: ini, janela: 'igual', antes: { inicio: addDias(fimA, -(dias - 1)), fim: fimA, dias }, depois: { inicio: ini, fim: fimL, dias } };
  }
  const corte = ISO.test(q.corte || '') ? q.corte : padraoCorte;
  let fim = ISO.test(q.fim || '') ? q.fim : addDias(hoje, -1);
  if (fim > hoje) fim = hoje;
  if (fim < corte) fim = corte > hoje ? hoje : corte;
  const dDepois = Math.min(difDias(corte, fim) + 1, 365);
  const inicioDepois = addDias(fim, -(dDepois - 1));
  const janela = ['14', '28', '30', '56', '60', '90'].indexOf(q.janela) >= 0 ? Number(q.janela) : dDepois;
  const fimAntes = addDias(corte, -1);
  const inicioAntes = addDias(fimAntes, -(janela - 1));
  return {
    modo: 'layout', corte, janela: ['14', '28', '30', '56', '60', '90'].indexOf(q.janela) >= 0 ? q.janela : 'igual',
    antes: { inicio: inicioAntes, fim: fimAntes, dias: janela },
    depois: { inicio: inicioDepois, fim, dias: dDepois },
  };
}

async function dadosSite(cli, p) {
  const c = consultas(p);
  const rels = await cli.relatorios(c.map((x) => x.r));
  return { periodo: p, ...organiza(p, rels) };
}

module.exports = { dadosSite, periodos, consultas, organiza, RE_LISTAGEM, RE_IMOVEL };
