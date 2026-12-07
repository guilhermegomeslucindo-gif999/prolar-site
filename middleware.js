// Senha de acesso ao painel (gratuito, roda na Vercel antes de qualquer página ou API).
// Configure na Vercel: Settings → Environment Variables → PAINEL_SENHA (marque Sensitive) e faça Redeploy.
// Sem PAINEL_SENHA configurada, o painel continua aberto (para não travar ninguém por engano).
export const config = { matcher: '/:path*' };

export default function middleware(request) {
  const senha = process.env.PAINEL_SENHA;
  if (!senha) return;
  const auth = request.headers.get('authorization') || '';
  if (auth.startsWith('Basic ')) {
    let par = '';
    try { par = atob(auth.slice(6)); } catch (e) { par = ''; }
    const digitada = par.slice(par.indexOf(':') + 1);
    if (par.includes(':') && iguais(digitada, senha)) return;
  }
  return new Response('Acesso restrito ao painel. Digite a senha.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Painel Prolar", charset="UTF-8"', 'Cache-Control': 'no-store' },
  });
}

// comparação em tempo constante
function iguais(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
