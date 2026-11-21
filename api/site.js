'use strict';
const { cliente, ErroGA } = require('../lib/ga');
const { dadosSite, periodos } = require('../lib/site');

const CORTE_PADRAO = process.env.DATA_NOVO_LAYOUT || '2026-11-17';
const FRESCO_MS = 15 * 60 * 1000;     // o GA4 já tem atraso de horas; 15 min de cache basta
const RESERVA_MS = 24 * 3600 * 1000;  // se o Google pedir pausa, mostra o último resultado por até 24h
const MEMORIA = new Map();

module.exports = async (req, res) => {
  const q = (req.query) || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const p = periodos(q, CORTE_PADRAO);
  const chave = [p.corte, p.antes.inicio, p.antes.fim, p.depois.inicio, p.depois.fim].join('|');
  const agora = Date.now();
  const guardado = MEMORIA.get(chave);
  const extras = () => ({ clarity: process.env.CLARITY_URL || null, site: process.env.SITE_URL || 'https://prolarimoveis.com.br' });

  if (guardado && agora - guardado.em < FRESCO_MS) {
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=300, stale-if-error=86400');
    return res.status(200).json({ ...guardado.dados, ...extras(), gerado_em: new Date(guardado.em).toISOString() });
  }
  try {
    const cli = cliente({ credenciaisJSON: process.env.GA_CREDENTIALS, propriedade: process.env.GA_PROPERTY_ID, fetcher: module.exports._fetch });
    const dados = await dadosSite(cli, p);
    MEMORIA.set(chave, { em: agora, dados });
    if (MEMORIA.size > 40) MEMORIA.delete(MEMORIA.keys().next().value);
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=300, stale-if-error=86400');
    return res.status(200).json({ ...dados, ...extras(), gerado_em: new Date(agora).toISOString() });
  } catch (e) {
    const err = e instanceof ErroGA ? e : new ErroGA('Erro inesperado: ' + (e && e.message), 500);
    if (guardado && agora - guardado.em < RESERVA_MS) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ...guardado.dados, ...extras(), gerado_em: new Date(guardado.em).toISOString(), aviso: err.message + ' Mostrando os números da última consulta.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(err.status >= 400 && err.status < 600 ? err.status : 500).json({ erro: err.message, codigo: err.codigo });
  }
};
module.exports._fetch = null;
module.exports._limpa = () => MEMORIA.clear();
