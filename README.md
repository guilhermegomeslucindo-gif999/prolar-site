# Painel do site · Prolar Imóveis

Painel com a performance do site prolarimoveis.com.br antes e depois do novo layout (17/11/2026), lido do Google Analytics 4.

## O que mostra
- Números principais com a variação contra o período anterior (visitantes, tempo, engajamento, contatos).
- Resumo automático das maiores mudanças, incluindo eventos que pararam de ser medidos.
- Dia a dia com a marca da troca de layout.
- Jornada: visitantes → busca/lista → página do imóvel → WhatsApp/formulário.
- Páginas mais vistas (tempo médio, quantos leram até o fim), páginas de entrada e saídas sem interação.
- Ações (cliques no WhatsApp por número, formulários, buscas), celular x computador e origem do tráfego.
- Botão para os mapas de calor do Microsoft Clarity, quando configurado.

## Variáveis na Vercel (Settings → Environment Variables, marcar como Sensitive)
| Variável | Valor |
|---|---|
| `GA_PROPERTY_ID` | `287762293` (Prolar Imóveis – GA4) |
| `GA_CREDENTIALS` | conteúdo inteiro do arquivo .json da conta de serviço `painel-prolar@painel-prolar.iam.gserviceaccount.com` |
| `CLARITY_URL` | opcional: link do projeto no Microsoft Clarity |
| `DATA_NOVO_LAYOUT` | opcional: data da troca de layout (padrão `2026-11-17`) |

A chave .json nunca vai para o GitHub: fica só na Vercel.

## Consultas e limites
Cada carregamento faz 3 chamadas em lote à Analytics Data API (14 relatórios). O resultado fica 15 minutos em cache; se o Google pedir pausa, o painel mostra a última consulta por até 24 h com um aviso. O GA4 já tem algumas horas de atraso, por isso o padrão é ir até ontem.

## Testes
`npm test` (usa um Google simulado; não precisa de chave).
