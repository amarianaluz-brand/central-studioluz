/* Central StudioLuz: início, painel administrativo por cliente (estratégia, links, contrato, métricas, ideias) e envio ao Trello.
   Tudo o que é reservado vem da planilha pela ponte, só com o código.
   PONTE_URL é o Apps Script (Drive e Trello). Nenhuma chave fica neste arquivo: ele é público. */
const PONTE_URL = 'https://script.google.com/macros/s/AKfycby_DeMmAdXhYZwl5XdK_4mn5DWdhaKkdd4yOP2Zx61FPd4q38tpIQzJPSXDBuYA4Ty03w/exec';
const est = { areas: {}, dados: {}, ponte: null, erroPonte: '', gaveta: false, marcados: null, lista: 'dia', enviando: false, aviso: '' };
const $app = document.getElementById('app');
const SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const LISTAS = [['dia', 'Demandas do dia'], ['semana', 'Demandas Semana'], ['proximas', 'Próximas Demandas']];
const ESTRELA = '<svg viewBox="200 0 640 710" fill="#fff" aria-hidden="true"><path d="M476 0h83c0 150-60 260-160 335-30-20-65-38-102-47C420 235 476 130 476 0ZM576 107c45 115 130 200 256 200v94c-135 0-235-70-298-182 20-34 34-70 42-112ZM202 307c140 0 245 75 298 181-20 34-34 70-42 115-45-115-130-202-256-202ZM637 373c32 22 65 38 101 47-120 50-179 155-179 288h-83c0-150 60-260 161-335Z"/></svg>';

const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mais = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const dm = (s) => { const x = String(s ?? ''); return e(x.slice(8) + '/' + x.slice(5, 7)); };
const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
const cli = (id) => CLIENTES.find((c) => c.id === id);
const urlApp = (c) => BASE + c.repo + '/';
const midia = (c, x) => (x ? (/^https?:/.test(x) ? x : urlApp(c) + x) : '');
const avatar = (c) => { const p = est.dados[c.id]?.perfil?.avatar; return p ? `<img class="av" src="${e(midia(c, p))}" alt="">` : `<span class="av ini">${e(c.nome.slice(0, 3).toUpperCase())}</span>`; };
const COR = { aprovado: ['ok', 'Aprovado'], ajuste_pedido: ['ur', 'Com ajuste'] };
const doPainel = (id, tipo) => (est.ponte?.painel || []).filter((x) => x.cliente === id && x.tipo === tipo);
const ideiasDe = (id, sit) => (est.ponte?.ideias || []).filter((x) => x.cliente === id && (x.situacao || 'nova') === sit);
/* meta: conectado, sem (não está no Business Suite) ou conferir (pede a confirmação da Mari) */
const metaDe = (id) => doPainel(id, 'meta')[0];
function agendamento(c, p) {
  const m = metaDe(c.id); if (!m || !p.data) return null;
  if (m.titulo === 'sem') return ['l', 'Sem conexão']; if (m.titulo !== 'conectado') return ['l', 'A conferir'];
  return doPainel(c.id, 'agendado').some((a) => a.extra === p.data) ? ['o', 'Agendado'] : ['u', 'Não agendado'];
}
const seguro = (u) => (/^https:\/\//.test(u || '') ? u : '');
const cor = (p) => COR[p.status] || ['az', 'Falta aprovar'];

/* ---------- dados ---------- */
async function pegar(url, ms = 25000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { cache: 'no-store', signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
async function carregarCliente(c) {
  if (!c.repo) return;
  try {
    const [d, a] = await Promise.all([pegar(urlApp(c) + 'posts.json'), c.acoes ? pegar(c.acoes) : {}]);
    est.dados[c.id] = montarCliente(d, a.acoes || []);
  } catch { est.dados[c.id] = { erro: true, posts: [], recados: [], perfil: {} }; }
  desenhar();
}
/* os apps dos clientes só são lidos depois que a ponte aceita o código */
function carregarClientes() { if (est.lendoClientes) return; est.lendoClientes = true; CLIENTES.forEach(carregarCliente); }
async function ponte(acao, extra = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 90000);
  const r = await fetch(PONTE_URL, { signal: c.signal, method: 'POST', body: JSON.stringify({ codigo: localStorage.getItem('central-codigo') || '', acao, ...extra }) });
  const j = await r.json(); clearTimeout(t); if (!j.ok) throw new Error(j.erro || 'A ponte não respondeu.'); return j;
}
/* Criação com número de envio: a repetição do mesmo pedido leva o mesmo número (até 6 h, mesmo recarregando) e a ponte não grava de novo. */
async function ponteUma(acao, extra) {
  const { dados = '', ...r } = extra; let h = 5381; for (const c of acao + JSON.stringify(r) + dados.length + dados.slice(0, 2000) + dados.slice(-2000)) h = (h * 33 ^ c.charCodeAt(0)) >>> 0;
  const ler = () => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('central-envios')) || {}).filter(([, x]) => Date.now() - x[1] < 2e7)); } catch { return {}; } }, por = (m) => { try { localStorage.setItem('central-envios', JSON.stringify(m)); } catch { /* sem espaço: segue sem lembrar */ } };
  const k = h + '-' + dados.length, m = ler(), envio = m[k]?.[0] || crypto.randomUUID(); m[k] = m[k] || [envio, Date.now()]; por(m);
  const j = await ponte(acao, { ...extra, envio }), f = ler(); delete f[k]; por(f); return j;
}
const rascunho = (t) => { est.rasc = t; try { if (t) localStorage.setItem('central-rascunho', t); else localStorage.removeItem('central-rascunho'); } catch { /* sem espaço: fica só na tela */ } };
const horaSalvo = () => { const d = new Date(), h = `Salvo às ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`; est.salvo = [location.hash, h]; return h; };
const salvo = (t) => notar(`${t} ${horaSalvo()}.`);
/* formulário aberto com algo escrito e ainda não salvo */
const pendente = () => [...document.querySelectorAll('#festudo,.ntar,#fmeta,[data-es]')].flatMap((x) => (x.matches('form') ? [...x.elements] : [x])).some((x) => x.matches('input,textarea') && (x.type === 'radio' ? x.checked !== x.defaultChecked : x.value !== x.defaultValue));
async function carregarEntrada() {
  if (est.lendoEntrada) return; est.lendoEntrada = true;
  try { est.entrada = (await ponte('entrada')).entrada; est.erroEntrada = ''; } catch (x) { est.erroEntrada = x.message; }
  est.lendoEntrada = false; desenhar(); if (est.entrada && !est.media) lerMedia(); if (est.entrada && !est.ts) copiarHoras();
}
/* a média vem do mesmo cálculo da Produtividade, para os dois lugares nunca divergirem */
async function lerMedia() { try { est.media = (await ponte('produtividade')).dados.media; if (!location.hash) desenhar(); } catch { /* sem a média, a entrada mostra só as horas da semana */ } }
/* as horas de trabalho do planner vão para a planilha antiga cada vez que o app abre */
async function copiarHoras() { est.ts = {}; try { est.ts = (await ponte('timesheet')).timesheet || {}; } catch (x) { est.ts = { erro: x.message }; } if (location.hash === '#produtividade') desenhar(); }
async function carregarPonte() {
  if (!PONTE_URL && !window.PONTE_TESTE) { est.erroPonte = 'desligada'; return desenhar(); }
  try { est.ponte = await ponte('painel'); est.erroPonte = ''; if (!est.entrada) carregarEntrada(); carregarClientes(); }
  catch (x) { est.erroPonte = x.message; if (x.message !== 'codigo') carregarClientes(); }
  desenhar();
}
const carregando = () => CLIENTES.some((c) => c.repo && !est.dados[c.id]);

/* ---------- o que aparece ---------- */
const postsDe = (id) => (est.dados[id]?.posts || []);
const naSemana = (p) => p.data && p.data >= iso(mais(0)) && p.data <= iso(mais(6));
/* buraco no calendário: nenhum post com data nos próximos dias (7, ou c.dias). Sem app ou com erro de leitura, não afirma nada */
function buraco(c) {
  const x = est.dados[c.id]; if (!c.repo || !x || x.erro) return null;
  const hoje = iso(mais(0)), n = c.dias || 7, datas = x.posts.map((p) => p.data).filter((d) => d && d >= hoje).sort(), sd = x.posts.filter((p) => !p.data).length;
  if (datas[0] && datas[0] <= iso(mais(n - 1))) return null;
  const s = [sd ? `${pl(sd, 'post', 'posts')} sem data para encaixar` : '', datas[0] ? `O próximo é em ${dm(datas[0])}` : 'Nada marcado depois disso', c.pacote ? 'Trabalho por pacote: só produzir quando você liberar' : ''].filter(Boolean).join('. ');
  return { c, d: iso(mais(1)) + 'z', t: `Sem post nos próximos ${n} dias`, s, q: '', href: `#cliente/${c.id}/posts` };
}
function pendencias(so) {
  const hoje = iso(mais(0)), amanha = iso(mais(1)), l = [];
  const quando = (d) => (d === hoje ? 'Hoje' : d === amanha ? 'Amanhã' : d ? dm(d) : '');
  const semMeta = CLIENTES.filter((x) => metaDe(x.id)?.titulo === 'sem');
  if (!so && semMeta.length) l.push({ c: semMeta[0], nome: 'Meta', d: '6', t: 'conectar ao Business Suite', s: semMeta.map((x) => x.nome).join(', '), q: '', href: 'https://business.facebook.com/latest/home' });
  for (const c of CLIENTES.filter((x) => !so || x.id === so)) {
    const m = metaDe(c.id), vago = buraco(c);
    if (vago) l.push(vago);
    if (so && m?.titulo === 'sem') l.push({ c, d: '6', t: 'Conectar ao Meta Business Suite', s: 'Sem isso não dá para ver métricas nem agendar por lá', q: '', href: 'https://business.facebook.com/latest/home' });
    if (m?.titulo === 'conferir') l.push({ c, d: '6', t: 'Confirmar sua identidade no Meta', s: 'O Meta pede a sua chave de acesso para abrir esta conta', q: '', href: 'https://business.facebook.com/latest/home' });
    for (const a of doPainel(c.id, 'aviso')) if (so || (a.extra && a.extra <= iso(mais(10)))) l.push({ c, d: a.extra || '9', t: a.titulo, s: a.texto, q: quando(a.extra), href: seguro(a.link) || '#cliente/' + c.id });
    for (const p of postsDe(c.id)) if (p.status === 'aprovado' && p.data >= hoje && p.data <= iso(mais(3)) && agendamento(c, p)?.[1] === 'Não agendado') l.push({ c, d: p.data, t: `"${p.titulo}" aprovado e não agendado`, s: 'Não aparece nos programados do Business Suite', q: quando(p.data), href: 'https://business.facebook.com/latest/posts/scheduled_posts' });
    const abertos = postsDe(c.id).filter((p) => !p.data || p.data >= hoje), longe = [];
    for (const p of abertos) {
      const n = p.pedidos.length;
      if (naSemana(p) && p.status !== 'aprovado') l.push({ c, d: p.data, t: n ? `${pl(n, 'pedido', 'pedidos')} em "${p.titulo}"` : `"${p.titulo}" sem aprovação`, s: n ? resumo(p.pedidos.at(-1)) : 'Ninguém aprovou nem pediu ajuste', q: quando(p.data), href: urlApp(c) });
      else if (n && p.status !== 'aprovado') longe.push(p);
      else if (n && p.pedidos.some((a) => a.tipo === 'opcao')) l.push({ c, d: p.data || '9', t: `Escolha em "${p.titulo}"`, s: resumo(p.pedidos.filter((a) => a.tipo === 'opcao').at(-1)), q: quando(p.data), href: urlApp(c) });
    }
    if (longe.length) l.push({ c, d: '8', t: `${pl(longe.reduce((s, p) => s + p.pedidos.length, 0), 'pedido', 'pedidos')} em ${pl(longe.length, 'post', 'posts')} mais à frente`, s: longe.slice(0, 2).map((p) => p.titulo).join(', ') + (longe.length > 2 ? '…' : ''), q: '', href: '#cliente/' + c.id });
    for (const r of (est.dados[c.id]?.recados || []).filter((r) => !tratado(r.uid))) l.push({ c, d: '7' + (r.carimbo || ''), t: `Recado de ${r.autor || 'cliente'}`, s: resumo(r), q: '', href: urlApp(c), recado: r.uid });
  }
  return l.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}
function resumo(a) { const t = String(a.texto || a.transcricao || '').replace(/\s+/g, ' ').trim(); return (a.slide ? `Slide ${a.slide}: ` : '') + (t || (a.audio ? 'Pedido em áudio (ouvir no app)' : 'Sem texto (ver no app)')); }
const tratado = (uid) => (est.ponte?.enviados || []).includes(uid);
function demandas() {
  const l = [];
  for (const c of CLIENTES) {
    const ps = postsDe(c.id).filter((p) => p.status !== 'aprovado' || p.pedidos.some((a) => a.tipo === 'opcao'));
    const pedidos = ps.flatMap((p) => p.pedidos.filter((a) => a.uid && !tratado(a.uid)).map((a) => ({ uid: a.uid, texto: `${p.titulo}${p.data ? ' (' + dm(p.data) + ')' : ''} · ${resumo(a)}${a.ref ? ' · Ref.: ' + a.ref : ''}${a.fundo ? ' · Foto: ' + a.fundo : ''}` , data: p.data })));
    const datas = pedidos.map((x) => x.data).filter((d) => d && d >= iso(mais(0))).sort();
    if (pedidos.length) l.push({ chave: 'ajustes:' + c.id, c, titulo: `${c.nome} · Ajustes dos posts`, sub: pl(pedidos.length, 'pedido', 'pedidos') + (datas[0] ? `, primeiro post em ${dm(datas[0])}` : ''), prazo: datas[0] || '', pedidos: pedidos.map(({ uid, texto }) => ({ uid, texto })) });
    for (const r of (est.dados[c.id]?.recados || [])) if (r.uid && !tratado(r.uid)) l.push({ chave: 'recado:' + r.uid, c, titulo: `${c.nome} · Recado de ${r.autor || 'cliente'}`, sub: resumo(r), prazo: '', pedidos: [{ uid: r.uid, texto: resumo(r) }] });
  }
  return l;
}

/* ---------- entrada: números, áreas e metas ---------- */
const ICONES = {
  marca: ['Marca', '<path d="M12 3c0 5 4 9 9 9-5 0-9 4-9 9 0-5-4-9-9-9 5 0 9-4 9-9Z"/>'], video: ['Vídeo', '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10.500 5-3v9l-5-3"/>'],
  lancar: ['Lançar', '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4Z"/>'], dinheiro: ['Dinheiro', '<circle cx="12" cy="12" r="9"/><path d="M14.800 9.400c-.6-.9-1.600-1.300-2.800-1.300-1.700 0-2.800.8-2.800 2s1 1.600 2.800 1.900 2.800.8 2.800 2-1.100 2-2.800 2c-1.200 0-2.200-.4-2.800-1.300M12 6.500v11"/>'],
  crescer: ['Crescer', '<path d="m4 17 6-6 4 4 6-8M15 7h5v5"/>'], livro: ['Estudo', '<path d="M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2Zm0 0v14"/>'],
  tempo: ['Tempo', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>'], casa: ['Casa', '<path d="m4 11 8-7 8 7v9h-5v-6H9v6H4Z"/>'],
  viagem: ['Viagem', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.500 3 3.500 15 0 18M12 3c-3.500 3-3.500 15 0 18"/>'], amor: ['Vida', '<path d="M12 20S3.500 15 3.500 8.800A4.600 4.600 0 0 1 12 6.400a4.600 4.600 0 0 1 8.500 2.400C20.500 15 12 20 12 20Z"/>'],
};
/* ---------- painéis das áreas ---------- */
const AREAS = { gestao: 'Gestão', planejamento: 'Planejamento 2027', trafego: 'Tráfego pago', rebrand: 'Rebrand', trilha: 'Estudos', infoprodutos: 'Infoprodutos', financeiro: 'Financeiro', crm: 'CRM', produtividade: 'Produtividade', caixa: 'Caixa de ideias', gravacoes: 'Gravações', contratos: 'Histórico de contratos' };
const reais = (n) => (n < 0 ? '-' : '') + 'R$ ' + Math.abs(Math.round(n)).toLocaleString('pt-BR');
const kpi = (t, v, s, k = '') => `<div class="cx"><span>${t}</span><strong>${v}</strong><small class="${k}">${s}</small></div>`;
const cxa = (t, corpo, nota = '') => `<section class="cx"><div class="cab"><h2>${t}</h2><span>${nota}</span></div>${corpo}</section>`;
const lig = (u, t = 'Abrir') => (seguro(u) ? `<a class="bt s p" href="${e(u)}" target="_blank" rel="noopener">${t}</a>` : '');
const item = (t, s, tag = '', cor = 'l', bts = '') => `<li class="li"><div><b>${e(t)}</b><span class="s">${e(s)}</span></div>${tag ? `<span class="tag ${cor}">${e(tag)}</span>` : ''}${bts}</li>`;
const lista = (l, vazio) => `<ul>${l.join('') || `<li class="vazio">${vazio}</li>`}</ul>`;
const dobra = (t, l) => (l.length ? `<details class="mais"><summary>${t}</summary><ul>${l.join('')}</ul></details>` : '');
const linksArea = (l) => (l.length ? cxa('Links', l.map((x) => `<div class="lkli"><div><b>${e(x.titulo)}</b><small>${e(x.texto)}</small></div>${lig(x.link)}</div>`).join('')) : '');
const mesNome = (m) => { const x = String(m); return /^\d{4}-/.test(x) ? MES[+x.slice(5) - 1] : mesLongo(x); };
const LEG = (a, b) => `<div class="leg"><span><i class="s1"></i>${a}</span><span><i class="s2"></i>${b}</span></div>`;
/* Rebrand e Estudos leem a mesma aba da planilha; o Planejamento usa o caixa do Financeiro */
const fonte = (k) => ({ rebrand: 'trilha', planejamento: 'financeiro' }[k] || k);
async function carregarArea(k, novo) {
  if (k === 'trafego') { /* vem toda da aba Painel, sem leitura própria */
    est.areas.trafego = { lendo: true }; if (novo) { desenhar(); try { est.ponte = await ponte('painel'); } catch (x) { notar('Não consegui atualizar o tráfego: ' + x.message); } }
    est.areas.trafego = { dados: {} }; desenhar(); return;
  }
  const plano = novo && k === 'planejamento'; k = fonte(k);
  est.areas[k] = { lendo: true, dados: est.areas[k]?.dados }; if (novo) desenhar();
  if (plano) { try { est.ponte = await ponte('painel'); } catch (x) { notar('Não consegui atualizar o plano: ' + x.message); } }
  try { est.areas[k] = { dados: (await ponte(k, novo ? { novo: 1 } : {})).dados }; } catch (x) { est.areas[k] = { erro: x.message }; }
  desenhar();
}
function tArea(k) {
  const a = est.areas[fonte(k)]; if (est.ponte && !a) { est.areas[fonte(k)] = { lendo: true }; carregarArea(k); }
  const corpo = k === 'trafego' && est.ponte ? tTrafego('trafego') : k === 'planejamento' && est.ponte ? tPlano(a) : a?.erro ? `<section class="cx"><p class="vazio">Não consegui ler os dados: ${e(a.erro)}</p></section>` : a?.dados ? { gestao: tGestao, trilha: tTrilha, rebrand: (d) => tTrilha(d, true), infoprodutos: tInfo, financeiro: tFinanceiro, crm: tCRM, produtividade: tProdutividade, caixa: tCaixa, gravacoes: tGravacoes, contratos: tContratos }[k](a.dados) : `<section class="cx"><p class="vazio">${k === 'gestao' ? 'Lendo o Trello…' : 'Lendo as planilhas…'}${k === 'produtividade' ? ' Este painel pode levar até meio minuto.' : ''}</p></section>`;
  return `<a class="volta" href="#">← Entrada</a><header class="top"><div><h1>${AREAS[k]}</h1><p class="sub">${{ gestao: 'O que depende de você, lido do Trello agora.', planejamento: 'Crescer sem depender só de você, com férias de verdade em dezembro.', trafego: 'Seus testes com anúncios, para aprender o que funciona.', rebrand: 'Uma decisão por vez, até 25 de janeiro.', trilha: 'Aulas do trabalho: assista e mande o áudio com o que aprendeu.', infoprodutos: 'O andamento de cada cliente e o que falta você fazer.', financeiro: 'Só da empresa e só para consulta.', crm: 'Do primeiro contato ao contrato.', produtividade: 'Horas de cada projeto e quanto ele paga por hora.', caixa: 'Jogue aqui qualquer ideia. A organização vem depois.', gravacoes: 'Uma ideia por dia para gravar você. Dia perdido não vira atraso.', contratos: 'Todos os contratos: valores, prazo combinado e o que aconteceu de fato.' }[k]}${est.salvo?.[0] === '#' + k ? ` <b class="salvo">${est.salvo[1]}</b>` : ''}</p></div>${k === 'gestao' && seguro(a?.dados?.quadro) ? `<a class="bt" href="${e(a.dados.quadro)}" target="_blank" rel="noopener">Abrir o Trello</a>` : ''}<button class="bt s" data-a="lerArea" ${a?.lendo ? 'disabled' : ''}>${a?.lendo ? 'Lendo…' : 'Atualizar'}</button></header>${corpo}`;
}
/* ---------- Infoprodutos ---------- */
function tInfo(d) {
  return `<div class="g ga">${d.projetos.map((p) => {
    const T = d.tarefas.filter((t) => t.projeto === p.id), ok = T.filter((t) => t.situacao === 'feita').length, etapas = [...new Set(T.map((t) => t.etapa))], pc = p.total ? Math.round(p.feitos / p.total * 100) : 0;
    return `<div class="col"><section class="cx"><div class="cab"><h2>${e(p.nome)}</h2><span>${e(p.projeto || '')}</span></div>${p.erro ? '<p class="vazio">Não consegui ler as respostas dela agora.</p>' : `<p class="pct"><strong>${pc}%</strong> da trilha preenchida</p><div class="barra" role="img" aria-label="${pc}% da trilha preenchida"><i style="width:${pc}%"></i></div><p class="sub dica">${p.feitos} de ${pl(p.total, 'exercício', 'exercícios')}. ${p.ultima ? 'Última resposta em ' + dm(p.ultima.slice(0, 10)) + (/ \d\d:\d\d/.test(p.ultima) ? ' às ' + e(p.ultima.slice(11, 16).replace(':', 'h')) : '') + '.' : 'Ela ainda não começou.'}</p>${dobra('Ver por dia', p.dias.map((x) => item(x.titulo, x.extra ? 'Sem prazo, fora da porcentagem' : '', `${x.feitos} de ${x.total}`, x.feitos === x.total ? 'o' : 'l')))}`}<div class="acs lks">${p.links.map(([t, u]) => lig(u, t)).join('')}</div></section>
    <section class="cx"><div class="cab"><h2>Suas tarefas</h2><span>${ok} de ${T.length}</span></div>${etapas.map((x) => `<h3>${e(x)}</h3><ul class="chk">${T.filter((t) => t.etapa === x).map((t) => `<li><label class="${t.situacao === 'feita' ? 'ok' : ''}"><input type="checkbox" data-tarefa="${e(t.id)}" ${t.situacao === 'feita' ? 'checked' : ''}><span>${e(t.tarefa)}</span></label><button class="lk" data-tira="${e(t.id)}" aria-label="Retirar: ${e(t.tarefa)}">Retirar</button></li>`).join('')}</ul>`).join('')}
    <form class="ntar" data-projeto="${p.id}"><label class="oculto" for="nt-${p.id}">Nova tarefa</label><input id="nt-${p.id}" name="tarefa" maxlength="160" placeholder="Nova tarefa" required><label class="oculto" for="ne-${p.id}">Etapa</label><select id="ne-${p.id}" name="etapa">${[...new Set([...etapas, 'Outras'])].map((x) => `<option>${e(x)}</option>`).join('')}</select><button class="bt s">Adicionar</button></form></section></div>`;
  }).join('')}</div>`;
}
async function mudarTarefa(id, situacao) {
  const d = est.areas.infoprodutos.dados, t = d.tarefas.find((x) => x.id === id), antes = t.situacao; if (situacao === 'retirada') d.tarefas = d.tarefas.filter((x) => x !== t); else t.situacao = situacao; desenhar();
  try { await ponte('infoTarefa', { id, situacao }); if (situacao !== 'retirada') { horaSalvo(); desenhar(); } else salvo('Tarefa retirada. Ela continua guardada na planilha.'); } catch (x) { if (situacao === 'retirada') d.tarefas.push(t); else t.situacao = antes; notar('Não salvou: ' + x.message); }
}
async function novaTarefa(f) {
  const b = f.querySelector('button'), projeto = f.dataset.projeto; b.disabled = true; b.textContent = 'Salvando…';
  try { est.areas.infoprodutos.dados.tarefas = (await ponteUma('infoNova', { ...Object.fromEntries(new FormData(f)), projeto })).tarefas; f.remove(); salvo('Tarefa adicionada.'); } catch (x) { b.disabled = false; b.textContent = 'Adicionar'; notar('Não salvou: ' + x.message); }
}
/* ---------- Estudos e Rebrand ---------- */
const PERGUNTAS = ['Qual foi a ideia principal, nas suas palavras?', 'Qual é o passo a passo?', 'O que serve para a Karla? E para a Juliana?', 'Com o que você não concorda?', 'O que precisamos fazer por causa desta aula?'];
const PERG_MARCA = ['Qual é a decisão, em uma frase?', 'Por que essa e não a outra?', 'O que você descartou?', 'Ela ainda serve daqui a 10 anos?', 'O que ainda deixa você em dúvida?'];
const tempo = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const btGrav = (G) => (G.fase === 'gravando' ? `<button type="button" class="bt" data-a="pararAudio">Parar</button><span class="reg" role="status">Gravando <b id="tempo">${tempo(G.s)}</b></span>` : `<audio controls src="${G.url}"></audio><button type="button" class="bt" data-a="enviarAudio" ${G.fase === 'enviando' ? 'disabled' : ''}>${G.fase === 'enviando' ? 'Enviando…' : 'Enviar áudio'}</button><button type="button" class="bt s" data-a="largarAudio" ${G.fase === 'enviando' ? 'disabled' : ''}>Descartar</button>`);
function tTrilha(todos, rb) {
  const d = { itens: todos.itens.filter((x) => (x.trilha === 'Rebrand') === !!rb) }; if (rb) d.itens.sort((x, y) => (x.prazo < y.prazo ? -1 : x.prazo > y.prazo ? 1 : 0));
  const V = rb ? { prox: 'Próxima atividade', esc: 'Atividade escolhida', ja: 'Já feita', jas: 'Já feitas', ver: 'Marcar como feita', des: 'Marcar como não feita', um: 'atividade', n: 'atividades', fim: 'Você fechou todas as decisões da marca.', abre: 'Abrir material', bl: 'dias' } : { prox: 'Próxima aula', esc: 'Aula escolhida', ja: 'Já vista', jas: 'Já vistas', ver: 'Marcar como vista', des: 'Marcar como não vista', um: 'aula', n: 'aulas', fim: 'Você viu todas as aulas desta trilha.', abre: 'Abrir aula', bl: 'blocos' };
  const nomes = [...new Set(d.itens.map((x) => x.trilha))], sel = nomes.includes(est.trilha) ? est.trilha : nomes.find((n) => d.itens.some((x) => x.trilha === n && x.situacao !== 'vista')) || nomes[0], L = d.itens.filter((x) => x.trilha === sel), falta = L.filter((x) => x.situacao !== 'vista'), vistas = L.filter((x) => x.situacao === 'vista');
  const G = todos.itens.some((x) => x.id === est.grav?.id) ? est.grav : null, a = (G && todos.itens.find((x) => x.id === G.id)) || L.find((x) => x.id === est.aula) || falta[0], blocos = [...new Set(L.map((x) => x.bloco))], hoje = iso(mais(0));
  const tr = (x) => item(x.aula, [x.curso, x.pergunta].filter(Boolean).join(' · '), x.duracao, 'l', x === a ? '' : `<button class="bt s p" data-aula="${e(x.id)}" ${G ? 'disabled' : ''}>Escolher</button>`), auds = (x) => x.audios.split('\n').filter(Boolean).map((u, i, t) => lig(u, t.length > 1 ? `Áudio ${i + 1}` : 'Áudio')).join('');
  const bts = G ? btGrav(G) : a ? `<button class="bt" data-a="gravar">Gravar áudio</button><label class="bt s arq">Enviar arquivo<input type="file" id="arqAudio" accept="audio/*,video/mp4,video/webm"></label>${a.situacao === 'vista' ? `<button class="bt s" data-a="desver">${V.des}</button>` : `<button class="bt s" data-a="ver">${V.ver}</button>`}` : '';
  return `${nomes.length > 1 ? `<div class="tabs" role="group" aria-label="Trilhas">${nomes.map((n) => `<button class="op ${n === sel ? 'on' : ''}" data-trilha="${e(n)}" ${G ? 'disabled' : ''}>${e(n)}</button>`).join('')}</div>` : ''}
  <div class="g"><div class="col">${a ? `<section class="aula" data-id="${e(a.id)}"><span class="sub">${a.situacao === 'vista' ? V.ja : a === falta[0] ? V.prox : V.esc}${a.duracao ? ' · ' + e(a.duracao) : ''}</span><h2>${e(a.aula)}</h2><span class="sub">${e([a.curso, a.bloco].filter(Boolean).join(', '))}</span>${a.pergunta ? `<p>${e(a.pergunta)}</p>` : ''}<div class="pe">${bts}${seguro(a.link) && !G ? `<a class="bt s" href="${e(a.link)}" target="_blank" rel="noopener">${V.abre}</a>` : ''}</div>${G?.erro ? `<p class="erro" role="alert">${e(G.erro)}</p>` : ''}</section>` : `<section class="cx"><h2>Trilha concluída</h2><p class="vazio">${V.fim}</p></section>`}
  ${cxa(rb ? 'Ainda nesta etapa' : 'Ainda neste bloco', lista(falta.filter((x) => x !== a && x.bloco === (a || {}).bloco).map(tr), 'Só falta esta.') + dobra(`${rb ? 'Outras etapas' : 'Próximos blocos'} (${falta.filter((x) => x.bloco !== (a || {}).bloco).length})`, falta.filter((x) => x !== a && x.bloco !== (a || {}).bloco).map(tr)) + dobra(`${V.jas} (${vistas.length})`, vistas.map((x) => item(x.aula, x.audios ? 'Áudio enviado' : 'Sem áudio', x.visto ? dm(x.visto) : '', 'o', auds(x) + (x === a ? '' : `<button class="bt s p" data-aula="${e(x.id)}" ${G ? 'disabled' : ''}>Escolher</button>`)))), a?.prazo ? 'até ' + dm(a.prazo) : '')}</div>
  <div class="col">${cxa(e(sel || 'Trilha'), blocos.map((b) => { const l = L.filter((x) => x.bloco === b), n = l.filter((x) => x.situacao === 'vista').length, p = l[0].prazo; return `<div class="lkli"><div><b>${e(b || 'Sem bloco')}</b><small>${p ? 'até ' + dm(p) + ' · ' : ''}${pl(l.length, V.um, V.n)}</small><div class="barra"><i style="width:${n / l.length * 100}%"></i></div></div><span class="tag ${n === l.length ? 'o' : p && p < hoje ? 'u' : 'l'}">${n} de ${l.length}</span></div>`; }).join('') || '<p class="vazio">Nada por aqui ainda.</p>', `${vistas.length} de ${L.length}`)}
  ${cxa('O que dizer no áudio', `<ol class="perg">${(rb ? PERG_MARCA : PERGUNTAS).map((p, i) => `<li>${!rb && i === 2 && !/infoproduto/i.test(sel || '') ? 'O que serve para o StudioLuz e para os clientes?' : p}</li>`).join('')}</ol>`, rb ? 'Pode ser curto' : '3 a 5 minutos')}
  ${rb ? cxa('Nova atividade', `<details class="mais solto"><summary>Adicionar uma decisão que faltou</summary><form id="festudo" class="fm"><div class="rol"><input type="hidden" name="trilha" value="Rebrand"><label for="eaula">O que decidir</label><input id="eaula" name="aula" maxlength="160" required><label for="ebloco">Etapa</label><select id="ebloco" name="bloco">${blocos.map((b) => `<option>${e(b)}</option>`).join('')}</select><label for="elink">Link</label><input id="elink" name="link" type="url" placeholder="https://"></div><p class="aviso" role="status"></p><button class="bt">Adicionar</button></form></details>`) : cxa('Novo estudo', `<details class="mais solto"><summary>Adicionar aula, vídeo ou tema</summary><form id="festudo" class="fm"><div class="rol"><label for="eaula">O que estudar</label><input id="eaula" name="aula" maxlength="160" required><label for="etrilha">Trilha</label><input id="etrilha" name="trilha" maxlength="80" list="trilhas" value="${e(sel || '')}"><datalist id="trilhas">${nomes.map((n) => `<option value="${e(n)}">`).join('')}</datalist><label for="elink">Link</label><input id="elink" name="link" type="url" placeholder="https://"><label for="eprazo">Prazo</label><input id="eprazo" name="prazo" type="date"></div><p class="aviso" role="status"></p><button class="bt">Adicionar</button></form></details>`)}</div></div>`;
}
const naTrilha = async (acao, extra) => { est.areas.trilha = { dados: (await (acao === 'trilhaMarca' ? ponte : ponteUma)(acao, extra)).dados }; if (est.entrada) carregarEntrada(); };
const aulaAtual = () => est.areas.trilha.dados.itens.find((x) => x.id === document.querySelector('.aula')?.dataset.id);
async function gravar() {
  const a = { id: est.meta?.audio ? 'meta' : location.hash === '#caixa' ? 'caixa' : document.querySelector('.refs') ? 'ref' : aulaAtual().id }; if (est.grav) return notar('Envie ou descarte o áudio que já está aberto.'); if (!navigator.mediaDevices || !window.MediaRecorder) return notar('Este navegador não grava áudio. Use Enviar arquivo.');
  let som; try { som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return notar('O microfone está bloqueado. Libere no cadeado ao lado do endereço.'); }
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '', rec = new MediaRecorder(som, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : {}), partes = [];
  const G = est.grav = { id: a.id, fase: 'gravando', s: 0, rec }; rec.ondataavailable = (x) => { if (x.data.size) partes.push(x.data); };
  rec.onstop = () => { clearInterval(G.rel); som.getTracks().forEach((t) => t.stop()); const tipo = (rec.mimeType || mime || 'audio/webm').split(';')[0]; pronto(G, new Blob(partes, { type: tipo }), 'audio.' + (/mp4|aac/.test(tipo) ? 'm4a' : /ogg/.test(tipo) ? 'ogg' : 'webm')); };
  rec.start(1000); G.rel = setInterval(() => { G.s++; const t = document.getElementById('tempo'); if (t) t.textContent = tempo(G.s); }, 1000); desenhar();
}
function pronto(G, blob, nome) { Object.assign(G, { fase: 'pronto', blob, nome, url: URL.createObjectURL(blob) }); desenhar(); }
function largarAudio() { if (est.grav?.url) URL.revokeObjectURL(est.grav.url); est.grav = null; desenhar(); }
const em64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
async function enviarAudio() {
  const G = est.grav; if (G.blob.size > 28e6) { G.erro = 'O arquivo passa de 28 MB. Grave por aqui ou mande um menor.'; return desenhar(); }
  G.fase = 'enviando'; G.erro = ''; desenhar();
  try { const dados = await em64(G.blob); const env = { nome: G.nome, mime: G.blob.type.split(';')[0], dados };
    if (G.id === 'meta') { est.entrada.metas = (await ponteUma('metaAudio', env)).metas; est.meta = null; largarAudio(); return salvo('Áudio enviado. A meta aparece como em preparo.'); }
    if (G.id === 'caixa') { est.areas.caixa = { dados: (await ponteUma('caixaArquivo', { ...env, gravado: true, perfil: est.perfil })).dados }; largarAudio(); return salvo('Áudio guardado na caixa.'); }
    await naTrilha('trilhaAudio', { id: G.id, ...env }); est.aula = ''; largarAudio(); salvo(location.hash === '#rebrand' ? 'Áudio enviado. A atividade ficou como feita.' : 'Áudio enviado. A aula ficou como vista.'); }
  catch (x) { G.fase = 'pronto'; G.erro = 'Não consegui confirmar o envio: ' + x.message + ' O áudio continua aqui. Tente de novo.'; desenhar(); }
}
async function marcarAula(situacao) { const a = aulaAtual(); document.querySelectorAll('.aula button').forEach((b) => { b.disabled = true; }); try { await naTrilha('trilhaMarca', { id: a.id, situacao }); est.aula = ''; salvo(situacao ? (location.hash === '#rebrand' ? 'Atividade feita.' : 'Aula marcada como vista.') : 'Voltou para a lista.'); } catch (x) { notar('Não deu certo: ' + x.message); } }
async function novoEstudo(f) {
  const d = Object.fromEntries(new FormData(f)), b = f.querySelector('button'), rb = d.trilha === 'Rebrand'; if (rb) d.prazo = est.areas.trilha.dados.itens.find((x) => x.trilha === 'Rebrand' && x.bloco === d.bloco)?.prazo || ''; b.disabled = true; f.querySelector('.aviso').textContent = 'Salvando…';
  try { await naTrilha('trilhaNova', d); if (!rb) est.trilha = d.trilha || 'Outros estudos'; f.remove(); salvo(rb ? 'Atividade adicionada.' : 'Estudo adicionado.'); } catch (x) { b.disabled = false; f.querySelector('.aviso').textContent = 'Não salvou: ' + x.message; }
}
/* ---------- Caixa de ideias ---------- */
const TIPO_CX = { ideia: 'Ideia', audio: 'Áudio', print: 'Print', arquivo: 'Arquivo', tendencia: 'Tendência' };
function tCaixa(d) {
  const G = est.grav?.id === 'caixa' ? est.grav : null, todos = d.itens, deRef = todos.map(idAudio).filter(Boolean); d = { ...d, itens: todos.filter((x) => !deRef.includes(x.id)) }; const cont = (f) => d.itens.filter(f).length, F = { novas: ['Para olhar', (x) => x.situacao === 'nova' && x.tipo !== 'tendencia' && !ehRef(x)], refs: ['Referências na fila', (x) => ehRef(x) && x.situacao !== 'usada'], tend: ['Tendências', (x) => x.tipo === 'tendencia' && x.situacao !== 'usada'], guardadas: ['Guardadas', (x) => x.situacao === 'guardada' && x.tipo !== 'tendencia' && !ehRef(x)], usadas: ['Já usadas', (x) => x.situacao === 'usada'] }, sel = F[est.filtro] ? est.filtro : 'novas', L = d.itens.filter(F[sel][1]);
  const um = (x) => { const au = audioDe(x, todos), resto = au ? au.texto || 'Aguardando transcrição.' : (x.texto || '').startsWith(x.titulo) ? x.texto.slice(x.titulo.length).trim() : x.texto, longo = !!resto, b = (s, t) => `<button class="bt s p" data-cx="${e(x.id)}" data-sit="${s}" ${est.ocupada ? 'disabled' : ''}>${t}</button>`; return `<article class="id"><span class="tag l">${ehRef(x) ? 'Referência' : TIPO_CX[x.tipo] || 'Ideia'}</span><b>${e(x.titulo)}</b>${longo ? `<p>${e(resto)}</p>` : x.tipo === 'audio' && !x.texto ? '<p>Aguardando transcrição.</p>' : '<p></p>'}<div class="acs">${sel === 'usadas' ? b('nova', 'Trazer de volta') : (x.situacao === 'guardada' ? '' : b('guardada', 'Guardar')) + b('usada', 'Já usei') + b('descartada', 'Descartar')}${au ? lig(au.arquivo, 'Ouvir') : ''}${lig(x.arquivo, x.tipo === 'audio' ? 'Ouvir' : 'Abrir')}${lig(x.link, 'Referência')}<small>${e([x.perfil, x.fonte === 'Mari' ? '' : x.fonte, x.quando ? dm(x.quando.slice(0, 10)) : ''].filter(Boolean).join(' · '))}</small></div></article>`; };
  return `<section class="aula cxi"><h2>O que você pensou?</h2><form id="fcaixa"><div class="seg" role="group" aria-label="Para qual perfil">${['StudioLuz', 'Mari Luz'].map((p) => `<button type="button" class="op ${p === (est.perfil || 'StudioLuz') ? 'on' : ''}" data-perfil="${p}">${p}</button>`).join('')}</div>${G ? '' : `<label class="oculto" for="cxt">Sua ideia</label><textarea id="cxt" rows="3" maxlength="3000" placeholder="Escreva a ideia ou cole um link">${e(est.rasc || '')}</textarea>`}<div class="pe">${G ? btGrav(G) : `<button type="button" class="bt" data-a="gravar" ${est.subindo ? 'disabled' : ''}>Gravar áudio</button><button class="bt s" ${est.subindo ? 'disabled' : ''}>Guardar texto</button><label class="bt s arq">${est.subindo || 'Print ou arquivo'}<input type="file" id="arqCaixa" multiple accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx" ${est.subindo ? 'disabled' : ''}></label>`}</div>${G?.erro ? `<p class="erro" role="alert">${e(G.erro)}</p>` : ''}</form></section>
  <div class="tabs" role="group" aria-label="Mostrar">${Object.entries(F).map(([k, [t, f]]) => `<button class="op ${k === sel ? 'on' : ''}" data-filtro="${k}">${t} (${cont(f)})</button>`).join('')}</div>
  <section class="cx">${L.map(um).join('') || '<p class="vazio">Nada por aqui.</p>'}</section><p class="sub dica">Áudios, prints e arquivos ficam em pastas separadas no Drive. <a class="lk" href="${e(d.pasta)}" target="_blank" rel="noopener">Abrir a pasta</a></p>`;
}
async function guardarTexto() {
  const t = document.getElementById('cxt').value.trim(); document.activeElement.blur(); if (!t) return notar('Escreva a ideia primeiro.'); est.subindo = 'Guardando…'; desenhar();
  try { est.areas.caixa = { dados: (await ponteUma('caixaNova', { texto: t, perfil: est.perfil })).dados }; rascunho(''); est.filtro = 'novas'; est.subindo = ''; salvo('Ideia guardada.'); } catch (x) { est.subindo = ''; notar('Não salvou, o texto continua aqui: ' + x.message); }
}
async function enviarArquivos(fs) {
  const erros = []; let n = 0; const nota = est.rasc || '';
  for (const f of fs) { est.subindo = `Enviando ${++n} de ${fs.length}…`; desenhar(); try { if (f.size > 28e6) throw new Error('passa de 28 MB'); est.areas.caixa = { dados: (await ponteUma('caixaArquivo', { nome: f.name, mime: f.type.split(';')[0], dados: await em64(f), texto: nota, perfil: est.perfil })).dados }; } catch (x) { erros.push(f.name + ' (' + x.message + ')'); } }
  est.subindo = ''; if (!erros.length) rascunho(''); est.filtro = 'novas'; if (erros.length) notar('Não entrou: ' + erros.join('; ')); else salvo(pl(fs.length, 'arquivo guardado.', 'arquivos guardados.'));
}
async function marcarCaixa(id, situacao) {
  const au = audioDe(est.areas.caixa.dados.itens.find((x) => x.id === id) || {}, est.areas.caixa.dados.itens); est.ocupada = id; desenhar(); let t; try { if (au) await ponte('caixaMarca', { id: au.id, situacao }); est.areas.caixa = { dados: (await ponte('caixaMarca', { id, situacao })).dados }; t = { guardada: 'Ideia guardada.', usada: 'Marcada como usada.', descartada: 'Descartada. Ela continua na planilha.', nova: 'A ideia voltou.' }[situacao] + ` ${horaSalvo()}.`; } catch (x) { t = 'Não deu certo: ' + x.message; } est.ocupada = ''; notar(t);
}
/* ---------- Referências visuais: o link colado na entrada vai para a aba Caixa com a marca REF; o acervo lê dali ---------- */
const REF = 'Referência visual: ', ehRef = (x) => String(x.texto || '').startsWith(REF);
/* o áudio é uma linha própria da Caixa; a referência guarda o id dele na linha "Áudio: id" */
const idAudio = (x) => (ehRef(x) && (x.texto.match(/^Áudio: (c\d+)$/m) || [])[1]) || '', audioDe = (x, itens) => { const i = idAudio(x); return i && itens.find((y) => y.id === i); };
const REGRAS_REF = ['Cole aqui só o que você gostou visualmente, para o StudioLuz ou para o seu perfil. Referência de cliente fica na pasta do cliente.', 'Um link por vez: post, reels, carrossel ou perfil.', 'Conte o que te atraiu, por áudio ou por escrito: a cor, a letra, a foto, a edição, o assunto.', 'Toque em Enviar para o Claude: o link e o áudio entram na fila do seu histórico de gostos. Para ele registrar na hora, peça no chat: analisa a fila.', 'A referência aparece no acervo para você votar. Nada vira padrão sem o seu voto.', 'Seu gosto pode mudar: o voto novo vale e o antigo fica no histórico.', 'É inspiração, nunca cópia.'];
function tRefs() {
  const G = est.grav?.id === 'ref' ? est.grav : null, oc = est.ocupada === 'ref', f = est.rf || {}, u = (doPainel('acervo', 'link')[0] || {}).link, p = est.perfil || 'StudioLuz';
  return `<section class="cx refs" aria-labelledby="rft"><div class="cab"><h2 id="rft">Referências visuais</h2>${seguro(u) ? `<a class="bt s p" href="${e(u)}" target="_blank" rel="noopener">Abrir o acervo</a>` : ''}</div>
  <form id="fref"><div class="tabs" role="group" aria-label="Para qual perfil">${['StudioLuz', 'Mari Luz'].map((x) => `<button type="button" class="op ${x === p ? 'on' : ''}" aria-pressed="${x === p}" data-perfil="${x}">${x}</button>`).join('')}</div>
  <div class="rfl"><label>Link<input id="rfu" name="link" inputmode="url" autocomplete="off" maxlength="600" placeholder="https://www.instagram.com/..." value="${e(f.link)}"></label><label>O que te atraiu? Escreva, grave ou faça os dois<input id="rfn" name="nota" autocomplete="off" maxlength="600" placeholder="A cor, a letra, a edição..." value="${e(f.nota)}"></label><div class="rfb">${!G ? `<button type="button" class="bt s" data-a="gravar" ${oc ? 'disabled' : ''}>Gravar áudio</button>` : G.fase === 'gravando' ? '<button type="button" class="bt" data-a="pararAudio">Parar</button>' : `<button type="button" class="bt s" data-a="largarAudio" ${oc ? 'disabled' : ''}>Descartar áudio</button>`}${G?.fase === 'gravando' ? '' : `<button class="bt" ${oc ? 'disabled' : ''}>${oc ? 'Enviando…' : 'Enviar para o Claude'}</button>`}</div>${G ? `<div class="rfa">${G.fase === 'gravando' ? `<p class="reg" role="status">Gravando <b id="tempo">${tempo(G.s)}</b></p>` : `<audio controls src="${G.url}"></audio>`}</div>` : ''}</div></form>
  <details class="mais"><summary>Ver as regras</summary><ol>${REGRAS_REF.map((x) => `<li>${x}</li>`).join('')}</ol></details></section>`;
}
async function guardarRef() {
  if (est.ocupada) return; const G = est.grav?.id === 'ref' ? est.grav : null; if (G?.fase === 'gravando') return notar('Pare a gravação antes de enviar.'); if (G && G.blob.size > 28e6) return notar('O áudio passa de 28 MB. Grave um menor.'); const f = est.rf || {}, m = String(f.link || '').match(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?/i); if (!m) return notar('Cole o link da referência primeiro.');
  const link = 'https://' + m[0].replace(/^https?:\/\//i, ''), nota = String(f.nota || '').replace(/https?:\/\/\S+/g, '').trim(); document.activeElement.blur(); est.ocupada = 'ref'; desenhar();
  try {
    if (G && !G.idCx) { const d = (await ponteUma('caixaArquivo', { nome: G.nome, mime: G.blob.type.split(';')[0], dados: await em64(G.blob), gravado: true, perfil: est.perfil })).dados, usados = d.itens.map(idAudio); G.idCx = d.itens.find((x) => x.tipo === 'audio' && !usados.includes(x.id)).id; } /* se o passo seguinte falhar, o áudio não sobe de novo */
    est.areas.caixa = { dados: (await ponteUma('caixaNova', { texto: `${REF}${nota || (G ? 'explicada por áudio' : 'sem comentário')}\n${link}${G ? '\nÁudio: ' + G.idCx : ''}`, perfil: est.perfil })).dados }; est.rf = {}; if (G) { URL.revokeObjectURL(G.url); est.grav = null; } est.ocupada = ''; salvo('Enviado. Está na fila do Claude.'); } catch (x) { est.ocupada = ''; notar(`Não enviou, o link ${G ? 'e o áudio continuam' : 'continua'} aqui: ` + x.message); }
}
/* ---------- Gravações ---------- */
function tGravacoes(d) {
  const falta = d.itens.filter((x) => x.situacao !== 'gravada'), feitas = d.itens.filter((x) => x.situacao === 'gravada'), hoje = feitas.find((x) => x.quando === d.hoje), n = falta.length, i = n ? (((est.pulo || 0) % n) + n) % n : 0, a = n ? falta[i] : null, bs = est.ocupada ? 'disabled' : '', feito = hoje && !est.mais;
  return `${feito ? `<section class="aula"><span class="sub">Hoje</span><h2>Gravação de hoje feita</h2><p>${e(hoje.titulo)}. Pode parar por aqui.</p><div class="pe">${falta.length ? '<button class="bt" data-a="maisUma">Quero gravar mais uma</button>' : ''}<button class="bt s" data-grava="${e(hoje.id)}" data-sit="" ${bs}>Ainda não gravei</button></div></section>` : a ? `<section class="aula"><span class="sub">${i || hoje ? `Ideia ${i + 1} de ${n}` : 'Hoje'} · ${e(a.tempo)}</span><h2>${e(a.titulo)}</h2><p class="fala">${e(a.fala)}</p><p class="sub">${e(a.como)}</p><div class="pe"><button class="bt" data-grava="${e(a.id)}" data-sit="gravada" ${bs}>Gravei</button>${n > 1 ? '<button class="bt s" data-a="anterior">Anterior</button><button class="bt s" data-a="outra">Próxima</button>' : ''}${lig(a.link, 'Referência')}</div></section>` : '<section class="cx"><h2>Você gravou todas</h2><p class="vazio">Peça novas ideias ao Claude.</p></section>'}
  ${n ? `<div class="cab gvt"><h2>Todas as ideias</h2><span>${pl(n, 'para gravar', 'para gravar')}</span></div><div class="gvc">${falta.map((x, j) => `<button class="gv ${!feito && j === i ? 'on' : ''}" data-gv="${j}" ${!feito && j === i ? 'aria-current="true"' : ''}><small>${e(x.tempo)}</small><b>${e(x.titulo)}</b><span>${e(x.fala)}</span></button>`).join('')}</div>` : ''}
  <section class="cx gvs">${feitas.length ? dobra(`Já gravadas (${feitas.length})`, feitas.map((x) => item(x.titulo, '', x.quando ? dm(x.quando) : '', 'o'))) : '<p class="vazio">As gravações feitas aparecem aqui.</p>'}</section>`;
}
async function marcarGravacao(id, situacao) {
  est.ocupada = id; desenhar(); let t; try { est.areas.gravacoes = { dados: (await ponte('gravacaoMarca', { id, situacao })).dados }; est.mais = false; est.pulo = 0; t = (situacao ? 'Gravação feita.' : 'A gravação voltou para a lista.') + ` ${horaSalvo()}.`; if (est.entrada) carregarEntrada(); } catch (x) { t = 'Não deu certo: ' + x.message; } est.ocupada = ''; notar(t);
}
addEventListener('beforeunload', (ev) => { if (est.grav || est.rasc?.trim() || est.subindo || pendente()) { ev.preventDefault(); ev.returnValue = true; } });
function colunas(meses, a, b, na, nb) {
  const topo = Math.max(1, ...a, ...b), h = (v) => Math.max(v > 0 ? 1 : 0, v / topo * 100);
  return `${LEG(na, nb)}<div class="colu" role="img" aria-label="${na} e ${nb} por mês">${meses.map((m, i) => `<div class="cm" tabindex="0" data-dica="${mesNome(m)}: ${na.toLowerCase()} ${reais(a[i])}, ${nb.toLowerCase()} ${reais(b[i])}"><div class="cb"><i class="s1" style="height:${h(a[i])}%"></i><i class="s2" style="height:${h(b[i])}%"></i></div><span>${String(m).slice(0, 3)}</span></div>`).join('')}</div>
  <details class="mais"><summary>Ver em tabela</summary><div class="rola"><table><tr><th>Mês</th><th>${na}</th><th>${nb}</th></tr>${meses.map((m, i) => `<tr><td>${mesNome(m)}</td><td>${reais(a[i])}</td><td>${reais(b[i])}</td></tr>`).join('')}</table></div></details>`;
}
/* Link com extra 'destaque' na aba Painel vira tarja no topo, em vez de entrar na lista de links. */
const tarja = (x) => (seguro(x.link) ? `<a class="tarja" href="${e(x.link)}" target="_blank" rel="noopener"><span><b>${e(x.titulo)}</b><small>${e(x.texto)}</small></span><i>Abrir</i></a>` : '');
function tFinanceiro(d) {
  const hoje = iso(mais(0)), c = (x, t) => (x ? kpi(t, e(x.valor), e(x.sub || x.nome)) : kpi(t, 'n/d', 'não consegui ler')), S = d.serie;
  const conta = (d.receber || []).filter((x) => /^(previsto|pendente)/i.test(x.status)).sort((a, b) => ((a.data || '9') < (b.data || '9') ? -1 : 1)), lim = iso(mais(45)), perto = conta.filter((x) => !x.data || x.data <= lim), resto = conta.filter((x) => x.data > lim);
  const rec = (x) => item(x.cliente, `${x.parcela} · ${reais(x.valor)}`, !x.data ? 'sem data' : x.data < hoje ? 'Venceu ' + dm(x.data) : dm(x.data), x.data && x.data < hoje ? 'u' : 'l');
  const cen = (d.receber || []).filter((x) => /cen[áa]rio|incerto/i.test(x.status)), N = d.notas || [], porEst = (s) => N.filter((x) => x.estado === s).sort((a, b) => (a.data < b.data ? -1 : 1)), nota = (x) => item(x.cliente, x.obs || `${x.numero ? `NFS-e ${x.numero} · ` : ''}${x.servico} · ${reais(x.valor)}`, dm(x.data), x.estado === 'corrigir' ? 'u' : 'l', lig(x.link, 'Abrir nota'));
  const risco = (x) => item(x.t, x.s, x.perto ? 'Prazo ' + dm(x.perto) : x.q, x.perto ? 'u' : 'l');
  const em = porEst('emitir'), co = porEst('corrigir'), cf = porEst('confirmar'), ok = porEst('emitida').reverse(), soma = (l) => l.reduce((s, x) => s + x.valor, 0);
  const saidas = S.receita.map((x, i) => (S.imposto[i]?.valor || 0) + (S.custos[i]?.valor || 0) + (S.retiradas[i]?.valor || 0)), max = Math.max(1, ...S.caixa.map((x) => Math.abs(x.valor)));
  const top = (x) => x.extra === 'destaque';
  return `${d.links.filter(top).map(tarja).join('')}<div class="kpi q">${c(d.caixa, 'Em caixa')}${c(d.receita, 'Recebido no ano')}${kpi('Falta receber', d.receber ? reais(soma(perto)) : 'n/d', 'até ' + dm(lim) + ', só o combinado')}${kpi('Notas para resolver', d.notas ? em.length + co.length : 'n/d', d.notas ? `${reais(soma(em))} para emitir${co.length ? ` e ${co.length} para corrigir` : ''}` : 'não consegui ler', em.length + co.length ? 'cai' : '')}</div>
  ${S.receita.length ? cxa('Entrou e saiu, mês a mês', colunas(S.receita.map((x) => x.mes), S.receita.map((x) => x.valor), saidas, 'Entrou', 'Saiu'), 'Saídas: imposto, custos e a sua retirada') : ''}
  <div class="g ga"><div class="col">${cxa('Falta receber', d.receber ? lista(perto.map(rec), 'Nada para receber.') + dobra(`Depois de ${dm(lim)} (${resto.length})`, resto.map(rec)) + dobra(`Ainda em conversa, fora da conta (${cen.length})`, cen.map((x) => item(x.cliente, `${x.parcela} · ${reais(x.valor)}`, x.data ? dm(x.data) : 'sem data'))) : '<p class="vazio">Não consegui ler esta parte.</p>', reais(soma(perto)))}
  ${cxa('Notas fiscais', d.notas ? lista([...co, ...em].slice(0, 6).map(nota), 'Todas emitidas.') + dobra(`Ver as outras (${Math.max(0, em.length + co.length - 6)})`, [...co, ...em].slice(6).map(nota)) + dobra(`Outubro: confirmar se já foram pedidas (${cf.length})`, cf.map(nota)) + dobra(`Já emitidas (${ok.length})`, ok.map(nota)) : '<p class="vazio">Não consegui ler esta parte.</p>', 'Data em que o dinheiro entrou')}</div>
  <div class="col">${S.caixa.length ? cxa('Caixa nos próximos meses', `<div class="cxs">${S.caixa.map((x) => `<div><span>${mesNome(x.mes).slice(0, 3)}</span><div class="zero"><i class="${x.valor < 0 ? 'neg' : ''}" style="width:${Math.abs(x.valor) / max * 50}%"></i></div><b class="${x.valor < 0 ? 'cai' : ''}">${reais(x.valor)}</b></div>`).join('')}</div><p class="sub dica">Conta só os contratos fechados. Renovação e proposta em conversa ficam de fora.</p>`, 'No fim de cada mês') : ''}
  ${d.cenarios.length ? cxa('Cenários de 2027', lista(d.cenarios.map((x) => item(x.titulo, x.texto, x.extra, /^-/.test(x.extra) ? 'u' : 'o')), ''), 'Caixa em dezembro') : ''}
  ${d.riscos.length ? cxa('Pontos de atenção', lista(d.riscos.slice(0, 3).map(risco), '') + dobra(`Ver os outros (${d.riscos.length - 3})`, d.riscos.slice(3).map(risco)), 'Prioridade alta ou prazo próximo') : ''}${linksArea(d.links.filter((x) => !top(x)))}</div></div>`;
}
/* ---------- Planejamento 2027 ----------
   Tudo vem da aba Painel, cliente plano2027. Decisão tomada: trocar o tipo para decidida; encontro feito: encontrofeito. */
const PLANO = 'plano2027', decisoes = () => [...doPainel(PLANO, 'decisao'), ...doPainel(PLANO, 'decidida')];
function grafico(l) {
  const v = l.map((x) => String(x.texto).split(';').map(Number)).filter((x) => x.length === 12 && x.every(Number.isFinite)); if (!v.length) return '';
  const P = 40000, hi = Math.ceil(Math.max(0, ...v.flat()) / P) * P, lo = Math.floor(Math.min(0, ...v.flat()) / P) * P, X = (i) => 62 + i * 31, Y = (n) => 12 + ((hi - n) / ((hi - lo) || 1)) * 170, g = [];
  for (let n = hi; n >= lo; n -= P) g.push(`<line class="${n ? '' : 'z'}" x1="62" x2="403" y1="${Y(n)}" y2="${Y(n)}"/><text x="56" y="${Y(n) + 4}" text-anchor="end">${n ? n / 1000 + ' mil' : '0'}</text>`);
  return `<svg class="linhas" viewBox="0 0 420 208" role="img" aria-label="Caixa mês a mês em cada cenário">${g.join('')}${MES.map((m, i) => `<text x="${X(i)}" y="204" text-anchor="middle">${m.slice(0, 3)}</text>`).join('')}${v.map((s, i) => `<polyline class="c${i}" points="${s.map((n, j) => X(j) + ',' + Y(n).toFixed(1)).join(' ')}"/>`).join('')}</svg>`;
}
/* Tráfego pago: o mesmo painel serve a área da Mari e a aba do cliente que tiver linhas 'trafego' na planilha. */
function tTrafego(id) {
  const p = (t) => doPainel(id, t), c = p('trafego')[0]; if (!c) return esperaPonte() || cxa('Tráfego pago', '<p class="vazio">Nenhuma campanha na planilha.</p>');
  const T = new Map(); for (const x of p('ttabela')) T.set(x.titulo, [...(T.get(x.titulo) || []), String(x.texto).split(';')]);
  const tab = ([t, [cab, ...ls]]) => cxa(e(t), `<div class="rola"><table><thead><tr>${cab.map((x) => `<th scope="col">${e(x)}</th>`).join('')}</tr></thead><tbody>${ls.map((l) => `<tr>${l.map((x) => `<td>${e(x).replace(/R\$ /g, 'R$$&nbsp;')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  const li = (t) => lista(p(t).map((x) => item(x.titulo, x.texto)), 'Nada ainda.');
  return `<section class="cx"><div class="cab"><h2>${e(c.titulo)}</h2><span>${/^\d{4}-\d\d-\d\d$/.test(c.extra) ? 'Lido em ' + dm(c.extra) : ''}</span></div><p class="sub">${e(c.texto)}</p>${lig(c.link, 'Abrir relatório')}</section>
  <div class="kpi q traf">${p('tnumero').map((x) => kpi(e(x.titulo), e(x.texto), e(x.extra))).join('')}</div>
  <div class="g ga"><div class="col">${[...T].map(tab).join('')}</div><div class="col">${cxa('O que os números dizem', li('tleitura'))}${cxa('Próximos passos', li('tproximo'))}</div></div>`;
}
function tPlano(a) {
  const p = (t) => doPainel(PLANO, t), D = p('decisao').sort((x, y) => (x.extra < y.extra ? -1 : 1)), ok = p('decidida'), C = p('cenario'), E = p('encontro'), feitos = p('encontrofeito'), S = p('sugestao'), cx = a?.dados?.caixa, hoje = iso(mais(0));
  if (!decisoes().length && !C.length) return '<section class="cx"><p class="vazio">O plano ainda não está na planilha.</p></section>';
  const dia = (x) => (/^\d{4}-\d\d-\d\d$/.test(x.extra) ? dm(x.extra) : x.extra), linha = (x, cor = 'l') => item(x.titulo, x.texto, dia(x), cor);
  return `<div class="kpi q">${cx ? kpi('Em caixa', e(cx.valor), e(cx.sub || cx.nome)) : kpi('Em caixa', a?.erro ? 'n/d' : 'Lendo…', a?.erro ? 'não consegui ler' : 'do painel financeiro')}${p('numero').map((x) => kpi(e(x.titulo), e(x.texto), e(x.extra))).join('')}${kpi('Decisões tomadas', `${ok.length} de ${decisoes().length}`, D[0] ? 'a próxima é até ' + dia(D[0]) : 'tudo decidido')}</div>
  <div class="g ga plano"><div class="col">${C.length ? cxa('Caixa ao longo de 2027', `${grafico(C)}<ul>${C.map((x, i) => { const n = Number(String(x.texto).split(';').pop()); return `<li class="li"><i class="pt c${i}"></i><div><b>${e(x.titulo)}</b></div><b class="${n < 0 ? 'cai' : ''}">${reais(n)}</b></li>`; }).join('')}</ul>`, 'Saldo em dezembro') : ''}
  ${cxa('Metas por área', lista([...p('meta').map((x) => linha(x, 'o')), ...S.map((x) => linha(x))], 'Nenhuma meta ainda.') + (S.length ? '<p class="sub dica">Ainda são sugestões. Viram metas depois do seu sim.</p>' : ''))}
  ${cxa('O ano por temporada', lista(p('temporada').map((x) => linha(x)), 'Sem temporadas.'))}</div>
  <div class="col">${cxa('Decisões que destravam o plano', lista(D.map((x, i) => linha(x, !i || x.extra < hoje ? 'u' : 'l')), 'Tudo decidido.') + dobra(`Já decididas (${ok.length})`, ok.map((x) => linha(x, 'o'))), D.length + ' em aberto')}
  ${cxa('Encontros da consultoria', lista([...E].map((x, i) => linha(x, i ? 'l' : 'u')), 'Todos feitos.') + dobra(`Já feitos (${feitos.length})`, feitos.map((x) => linha(x, 'o'))), '45 minutos cada')}
  ${linksArea(p('link'))}</div></div>`;
}
/* ---------- Gestão ---------- */
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
function tGestao(d) {
  const hoje = iso(mais(0)), lim = iso(mais(8)), T = d.cartoes.map((c) => ({ ...c, dia: c.prazo ? iso(new Date(c.prazo)) : '' })).sort((a, b) => ((a.dia || '9') < (b.dia || '9') ? -1 : (a.dia || '9') > (b.dia || '9') ? 1 : 0));
  /* a data escrita no fim do título repete a do cartão: sai da tela, fica no Trello */
  const nome = (c) => { const n = c.nome.replace(/^[^A-Za-zÀ-ú0-9]+/, ''); return c.dia ? n.replace(/\s·\s(até\s)?(hoje|(seg|ter|qua|qui|sex|sáb|dom)\s)?\s?\d\d\/\d\d$/i, '') : n; };
  const passos = (c) => (c.itens ? `${c.prontos} de ${pl(c.itens, 'item', 'itens')}` : ''), li = (c, tag, cr) => item(nome(c), [c.lista, passos(c)].filter(Boolean).join(' · '), tag, cr, lig(c.url));
  const M = T.filter((c) => c.grupo === 'mari' && !c.feito), atr = M.filter((c) => c.dia && c.dia < hoje), hj = M.filter((c) => c.dia === hoje), prox = M.filter((c) => c.dia > hoje && c.dia <= lim), dep = M.filter((c) => c.dia > lim), sem = M.filter((c) => !c.dia);
  const cliente = T.filter((c) => c.grupo === 'cliente'), cobrar = cliente.filter((c) => !c.feito && c.dia && c.dia <= hoje), marcos = T.filter((c) => c.grupo === 'marco' && !c.feito);
  const espera = (c) => item(nome(c), passos(c), c.feito || !c.dia ? '' : c.dia === hoje ? 'Hoje' : dm(c.dia), !c.feito && c.dia && c.dia <= hoje ? 'u' : 'l', lig(c.url));
  const bloco = (t, l, f) => (l.length ? `<h3>${t}</h3>${lista(l.slice(0, 5).map(f), '')}${dobra(`Ver mais ${l.length - 5} de ${t.toLowerCase()}`, l.slice(5).map(f))}` : '');
  const dias = [...new Set(prox.map((c) => c.dia))].map((x) => bloco(`${DIAS[new Date(x + 'T12:00:00').getDay()]}, ${dm(x)}`, prox.filter((c) => c.dia === x), (c) => li(c))).join('');
  return `<div class="kpi q">${kpi('Atrasados', atr.length, atr.length ? 'o mais antigo é de ' + dm(atr[0].dia) : 'tudo em dia', atr.length ? 'cai' : '')}${kpi('Para hoje', hj.length, hj.length ? 'vencem hoje' : 'nada vence hoje')}${kpi('Próximos dias', prox.length, 'até ' + dm(lim))}${kpi('Com o cliente', cliente.length, cobrar.length ? pl(cobrar.length, 'para cobrar agora', 'para cobrar agora') : 'aguardando retorno', cobrar.length ? 'cai' : '')}</div>
  <div class="g ga gst"><div class="col">${atr.length || hj.length ? cxa('Resolver primeiro', bloco('Atrasados', atr, (c) => li(c, dm(c.dia), 'u')) + bloco('Hoje', hj, (c) => li(c, 'Hoje', 'u'))) : ''}
  ${cxa('Próximos dias', (dias || '<p class="vazio">Nada com prazo até ' + dm(lim) + '.</p>') + dobra(`Depois de ${dm(lim)} (${dep.length})`, dep.map((c) => li(c, dm(c.dia)))) + dobra(`Sem data (${sem.length})`, sem.map((c) => li(c))))}</div>
  <div class="col">${cxa('Aguardando cliente', lista([...cobrar, ...cliente.filter((c) => !cobrar.includes(c))].map(espera), 'Ninguém para esperar.'), 'A data é a de cobrar')}
  ${marcos.length ? cxa('Datas e marcos', lista(marcos.map((c) => item(nome(c), passos(c), c.dia ? dm(c.dia) : '', c.dia && c.dia < hoje ? 'u' : 'l', lig(c.url))), ''), 'Fora da conta de prazos') : ''}</div></div>`;
}
const FUNIL = ['Lead novo', 'Em conversa', 'Proposta enviada', 'Negociação / contrato'];
function tCRM(d) {
  const hoje = iso(mais(0)), et = (x) => FUNIL.findIndex((f) => semAcento(x.etapa).startsWith(semAcento(f).slice(0, 8))), ativo = (x) => /^cliente ativo/i.test(x.etapa), minha = (x) => /mari/i.test(x.quem);
  const dias = (x) => (x.ultima ? Math.round((new Date(hoje) - new Date(x.ultima)) / 864e5) : null), quando = (x) => { const n = dias(x); return n === null ? '' : n <= 0 ? 'hoje' : pl(n, 'dia', 'dias') + ' sem conversa'; };
  const nome = (x) => (x.empresa && x.empresa !== x.nome ? `${x.nome ? x.nome + ' · ' : ''}${x.empresa}` : x.nome), bts = (x) => (x.fone ? lig('https://wa.me/' + x.fone, 'Conversa') : '') + lig(x.cartao, 'Trello');
  const li = (x) => item(nome(x), x.proximo || x.resumo, quando(x), (dias(x) || 0) > 14 ? 'u' : 'l', bts(x)), ord = (a, b) => ((a.ultima || '9') < (b.ultima || '9') ? -1 : 1);
  const L = d.contatos, f = L.filter((x) => et(x) >= 0), vez = f.filter(minha).sort(ord), at = L.filter(ativo), atv = at.filter((x) => minha(x) && x.proximo).sort(ord), dep = L.filter((x) => /follow|parado/i.test(x.etapa) && !/arquivado/i.test(x.etapa)), per = L.filter((x) => /^perdido/i.test(x.etapa));
  return `<div class="kpi q">${kpi('No funil', f.length, 'do contato à negociação')}${kpi('Esperando você', vez.length, 'conversas do funil', vez.length ? 'cai' : '')}${kpi('Clientes ativos', at.length, 'segundo o Trello')}${kpi('Para retomar', dep.length, 'follow-up e parados')}</div>
  ${d.semTrello ? '<p class="aviso">Não consegui ler o Trello. As etapas abaixo são as da planilha.</p>' : ''}
  ${cxa('Esperando você', lista(vez.map(li), 'Ninguém esperando você.'), 'Quem está há mais tempo primeiro')}
  <div class="et">${FUNIL.map((n, i) => { const l = f.filter((x) => et(x) === i); return `<section class="cx"><h2>${n}<span>${l.length}</span></h2>${l.map((x) => `<div class="ct"><b>${e(nome(x))}</b><small>${e([x.servico, x.valor].filter(Boolean).join(' · '))}</small>${minha(x) ? '<span class="tag u">Sua vez</span>' : x.quem ? `<span class="tag l">Com ${e(x.quem)}</span>` : ''}</div>`).join('') || '<p class="vazio">Ninguém aqui.</p>'}</section>`; }).join('')}</div>
  <div class="g ga"><div class="col">${cxa('Clientes ativos: o que falta de você', lista(atv.map(li), 'Nada pendente.') + dobra(`Todos os clientes ativos (${at.length})`, at.map(li)))}</div>
  <div class="col">${cxa('Para retomar', lista(dep.slice(0, 4).map(li), 'Ninguém para retomar.') + dobra(`Ver os outros (${Math.max(0, dep.length - 4)})`, dep.slice(4).map(li)))}${per.length ? cxa('Por que não fecharam', dobra(`Ver ${pl(per.length, 'contato perdido', 'contatos perdidos')}`, per.map((x) => item(nome(x), x.resumo)))) : ''}${linksArea(d.links)}</div></div>
  <p class="sub dica">Etapas lidas do Trello agora. Conversas e próximos passos vêm da planilha${d.atualizado ? `, atualizada até ${dm(d.atualizado)}` : ''}.${d.difere ? ` ${pl(d.difere, 'contato está', 'contatos estão')} em etapa diferente na planilha: vale a do Trello.` : ''}</p>`;
}
/* ---------- Contratos ---------- */
/* datas da aba: dd/mm/aaaa, mm/aaaa ou aaaa. Os nomes de parceria vêm da planilha, nunca daqui */
const dataCt = (s) => { const p = String(s || '').split('/'); return p.length === 2 ? `${(MES[p[0] - 1] || '').slice(0, 3)} ${p[1]}` : p.join('/'); };
const ordCt = (s) => String(s || '').split('/').reverse().join('-');
const periodo = (a, b, aberto) => (!a && !b ? '' : b && dataCt(a) === dataCt(b) ? dataCt(a) : a && b ? `${dataCt(a)} a ${dataCt(b)}` : a ? (aberto ? `desde ${dataCt(a)}` : `${dataCt(a)}, fim a confirmar`) : `até ${dataCt(b)}`);
const buscaCt = () => {
  const q = semAcento(est.buscaCt || '').trim(); let n = 0;
  document.querySelectorAll('.grupo-ct').forEach((g) => { let v = 0; g.querySelectorAll('.ctt').forEach((x) => { x.hidden = !!q && !x.dataset.q.includes(q); if (!x.hidden) v++; }); g.hidden = !v; n += v; });
  const s = document.getElementById('nct'); if (s) s.textContent = n ? pl(n, 'contrato', 'contratos') : 'Nenhum contrato com esse nome neste filtro.';
};
function tContratos(d) {
  const I = d.itens, semDoc = (x) => /^sem contrato/i.test(x.assinatura), so = (x) => /^só /i.test(x.parceria), nomes = [...new Set(I.map((x) => x.parceria))].sort((a, b) => /^só /i.test(a) - /^só /i.test(b));
  const S = { todos: ['Todos', () => true], ativos: ['Ativos', (x) => x.situacao === 'Ativo'], fim: ['Encerrados', (x) => /^(encerrado|cancelado)/i.test(x.situacao)], nao: ['Não fechados', (x) => /^(minuta|não)/i.test(x.situacao)], sem: ['Sem contrato achado', semDoc] };
  const [p0, s0] = String(est.filtro || '').split('|'), ps = nomes[p0] ? p0 : 't', ss = S[s0] ? s0 : 'todos', daP = (p) => (x) => p === 't' || x.parceria === nomes[p], L = I.filter(daP(ps)).filter(S[ss][1]);
  const bt = (p, s, t, n, on) => `<button class="op ${on ? 'on' : ''}" aria-pressed="${on}" data-filtro="${p}|${s}">${e(t)} (${n})</button>`, din = (v) => e(String(v || '').replace(/,00$/, ''));
  const cel = (t, v, c = '') => `<span class="${c}"><small>${t}</small>${v || '<i>não informado</i>'}</span>`;
  const um = (x) => {
    const at = x.situacao === 'Ativo', fato = periodo(x.inicio_real, x.fim_real, at), nunca = /^não fechado/i.test(x.situacao), depois = /^minuta/i.test(x.situacao) || (at && !x.inicio_real && ordCt(x.inicio_previsto) > iso(mais(0)).slice(0, 7));
    return `<details class="ctt" data-q="${e(semAcento([x.cliente, x.servico].join(' ')))}"><summary><div class="nm"><b>${e(x.cliente)}</b><small>${e(x.servico)}</small><div class="tgs"><span class="tag ${so(x) ? 'l' : 'a'}">${e(x.parceria)}</span><span class="tag ${at ? 'o' : /^encerrado/i.test(x.situacao) ? 'l' : 'u'}">${e(x.situacao)}</span></div></div>
    ${cel('Valor mensal', x.mensal ? din(x.mensal) : '<i>não é mensal</i>')}${cel('Valor total', din(x.total))}${cel('No contrato', e(x.inicio_previsto && !x.fim_previsto ? 'início em ' + dataCt(x.inicio_previsto) : periodo(x.inicio_previsto, x.fim_previsto)) || (semDoc(x) ? '<i>sem contrato</i>' : ''))}${cel('De fato', nunca ? '<i>não aconteceu</i>' : depois ? '<i>ainda não começou</i>' : fato ? e(fato) + (x.certeza === 'Estimado' ? ' <em>estimado</em>' : '') : at ? 'em andamento' : '<i>a confirmar</i>')}</summary>
    <div class="dt">${x.resumo ? `<p class="rs">${e(x.resumo)}</p>` : ''}${x.assinatura ? `<p><b>Assinatura:</b> ${e(x.assinatura)}.</p>` : ''}${x.como_sei ? `<p><b>Como sei as datas:</b> ${e(x.como_sei)}.</p>` : ''}${x.observacao ? `<p><b>Observação:</b> ${e(x.observacao)}</p>` : ''}${lig(x.link, /autentique/i.test(x.link) ? 'Abrir o contrato no Autentique' : 'Abrir o contrato no Drive')}</div></details>`;
  };
  const quando = (x) => ordCt(x.inicio_real || x.inicio_previsto), ano = (x) => (x.situacao === 'Ativo' ? 'Ativos agora' : /^minuta/i.test(x.situacao) ? 'Aguardando fechar' : quando(x).slice(0, 4) || 'Sem data'), G = {};
  [...L].sort((a, b) => (quando(a) < quando(b) ? 1 : -1)).forEach((x) => { (G[ano(x)] = G[ano(x)] || []).push(x); });
  const peso = (k) => (k === 'Ativos agora' ? '9999' : k === 'Aguardando fechar' ? '9998' : /^\d/.test(k) ? k : '0'), ks = Object.keys(G).sort((a, b) => (peso(a) < peso(b) ? 1 : -1));
  setTimeout(buscaCt);
  return `<div class="kpi q">${kpi('Trabalhos no histórico', I.length, `${I.filter((x) => !semDoc(x)).length} com contrato e ${I.filter(semDoc).length} sem`)}${nomes.map((n) => kpi(e(n), I.filter((x) => x.parceria === n).length, `${I.filter((x) => x.parceria === n && x.situacao === 'Ativo').length} ativos agora`)).join('')}${kpi('Ativos agora', I.filter(S.ativos[1]).length, 'contrato ou entrega em aberto')}</div>
  <div class="fct"><div class="tabs" role="group" aria-label="De quem era">${bt('t', ss, 'Todos', I.filter(S[ss][1]).length, ps === 't')}${nomes.map((n, i) => bt(i, ss, n, I.filter(daP(i)).filter(S[ss][1]).length, ps === String(i))).join('')}</div>
  <div class="tabs" role="group" aria-label="Situação">${Object.entries(S).map(([k, [t, f]]) => bt(ps, k, t, I.filter(daP(ps)).filter(f).length, k === ss)).join('')}</div>
  <label class="oculto" for="bct">Procurar cliente</label><input id="bct" type="search" placeholder="Procurar cliente ou serviço" value="${e(est.buscaCt || '')}"><span class="sub" id="nct" role="status"></span></div>
  ${ks.map((k) => `<section class="cx grupo-ct"><div class="cab"><h2>${e(k)}</h2><span>${G[k].length}</span></div>${G[k].map(um).join('')}</section>`).join('')}
  <p class="sub dica">"De fato" vem dos recebimentos, do planner e dos arquivos do Drive. "Estimado" quer dizer que só achei sinais, como a data do último arquivo. Para corrigir, edite a aba Contratos da planilha da Central e toque em Atualizar.</p>`;
}
/* últimas 8 semanas, de segunda a domingo */
function tSemanas(d) {
  const S = d.semanas || {}, h0 = new Date((d.hoje || iso(mais(0))) + 'T12:00:00'); h0.setDate(h0.getDate() - (h0.getDay() + 6) % 7);
  const l = Array.from({ length: 8 }, (_, i) => { const a = new Date(h0), b = new Date(h0); a.setDate(a.getDate() - 7 * i); b.setDate(b.getDate() - 7 * i + 6); const [f, p] = S[iso(a)] || [0, 0]; return { a: iso(a), b: iso(b), f, p, tem: !!S[iso(a)] }; }), topo = Math.max(REF_SEMANA, ...l.map((x) => x.f + x.p));
  return cxa('Suas horas por semana', `<div class="leg"><span><i class="s1"></i>Trabalhadas</span><span><i class="s3"></i>Planejadas para os próximos dias</span></div><div class="prs sems">${l.map((x, i) => `<div class="pr"><div><b>${i ? `${dm(x.a)} a ${dm(x.b)}` : 'Esta semana'}</b>${i ? '' : `<small>${dm(x.a)} a ${dm(x.b)}</small>`}</div><div class="hb" tabindex="0" data-dica="${x.f}h trabalhadas${x.p ? `, ${x.p}h planejadas` : ''}"><i class="s1" style="width:${x.f / topo * 100}%"></i><i class="s3" style="width:${x.p / topo * 100}%"></i></div><span class="hh">${x.tem ? x.f + 'h' : '0h'}</span><span class="tag l">${x.tem ? (x.p ? `mais ${x.p}h` : 'fechada') : 'sem anotação'}</span></div>`).join('')}</div>${d.media ? `<p class="media"><b>Média de ${d.media.valor}h por semana neste mês</b><span>${d.media.horas}h em ${pl(d.media.semanas, 'semana trabalhada', 'semanas trabalhadas')}</span></p>` : ''}<p class="sub dica">A conta do valor da sua hora usa 100h por mês, perto de ${REF_SEMANA}h por semana.</p>`, 'Só trabalho');
}
const REF_SEMANA = 23;
function tProdutividade(d) {
  const todos = [...new Set(d.projetos.flatMap((p) => Object.keys(p.m)))].sort(), tem = (m, i) => d.projetos.some((p) => (p.m[m] || [])[i] > 0), duas = todos.filter((m) => tem(m, 0) && tem(m, 1)), comH = todos.filter((m) => tem(m, 0) || tem(m, 1));
  const per = est.periodo && comH.includes(est.periodo) ? est.periodo : 'duas', ms = per === 'duas' ? (duas.length ? duas : comH) : [per];
  const P = d.projetos.map((p) => { const s = [0, 1, 2].map((i) => ms.reduce((t, m) => t + ((p.m[m] || [])[i] || 0), 0)); return { ...p, a: s[0], b: s[1], h: s[0] + s[1], r: s[2] }; });
  const cl = P.filter((p) => p.tipo === 'cliente' && p.h).sort((a, b) => b.h - a.h), soma = (l, k) => l.reduce((t, p) => t + p[k], 0), sem = P.find((p) => p.id === 'sem') || { h: 0 }, neg = P.filter((p) => p.tipo === 'negocio' && p.h), tot = soma(cl, 'h') + soma(neg, 'h') + sem.h, max = Math.max(1, ...cl.map((p) => p.h)), pagos = cl.filter((p) => p.r);
  const orfa = soma(P.filter((p) => p.tipo === 'cliente' && !p.h), 'r') + ms.reduce((t, m) => t + (d.outras[m] || 0), 0), ph = (p) => p.r / p.h, corR = (v) => (!d.tabela ? 'l' : v >= d.tabela ? 'o' : 'u');
  const barra = (p) => `<div class="hb" tabindex="0" data-dica="Mari ${p.a}h, Letícia ${p.b}h"><i class="s1" style="width:${p.a / max * 100}%"></i><i class="s2" style="width:${p.b / max * 100}%"></i></div>`, rot = ms.length > 1 ? `${mesNome(ms[0])} a ${mesNome(ms.at(-1))}` : mesNome(ms[0] || '');
  return `<div class="tabs" role="group" aria-label="Período"><button class="op ${per === 'duas' ? 'on' : ''}" data-per="duas">${duas.length > 1 ? `${mesNome(duas[0])} a ${mesNome(duas.at(-1))}` : 'Tudo'}</button>${comH.map((m) => `<button class="op ${per === m ? 'on' : ''}" data-per="${m}">${mesNome(m)}</button>`).join('')}</div>
  <div class="kpi q">${kpi('Horas anotadas', tot + 'h', `${soma(P, 'a')}h suas e ${soma(P, 'b')}h da Letícia`)}${kpi('Média por hora', pagos.length ? reais(soma(pagos, 'r') / soma(pagos, 'h')) : 'n/d', d.tabela ? `sua hora vale ${reais(d.tabela)}` : 'só projetos com receita')}${kpi('Sem projeto anotado', sem.h + 'h', tot ? Math.round(sem.h / tot * 100) + '% do total' : '', sem.h / (tot || 1) > 0.1 ? 'cai' : '')}${kpi('Vendas e organização', soma(neg, 'h') + 'h', neg.map((p) => `${p.h}h ${p.id === 'bni' ? 'BNI e propostas' : 'internas'}`).join(', '))}</div>
  ${tSemanas(d)}
  ${cxa('Horas e valor por hora de cada projeto', `${LEG('Mari', 'Letícia')}<div class="prs">${cl.map((p) => `<div class="pr"><div><b>${e(p.nome)}</b><small>${p.r ? reais(p.r) + ' recebidos' : e(p.obs || 'Nada recebido no período')}</small></div>${barra(p)}<span class="hh">${p.h}h</span><span class="tag ${p.r ? corR(ph(p)) : 'l'}">${p.r ? reais(ph(p)) + '/h' : 'sem receita'}</span></div>`).join('') || '<p class="vazio">Nenhuma hora neste período.</p>'}</div>`, rot)}
  <div class="g ga"><div class="col">${cxa('Como ler', `<ul class="ler"><li>Valor por hora é o que entrou no período dividido pelas horas das duas. Quem paga por trimestre ou parcelado oscila de um mês para o outro.</li><li>As suas horas são blocos planejados, não cronometrados.</li><li>${sem.h ? `${sem.h}h estão sem o nome do cliente, então o valor por hora real é menor que o mostrado.` : 'Todas as horas têm projeto.'}</li>${orfa ? `<li>${reais(orfa)} entraram de projetos sem hora anotada.</li>` : ''}</ul>`)}</div>
  <div class="col">${d.soltas.length ? cxa('Horas sem projeto', lista(d.soltas.map(([t, n]) => item(t, '', n + 'h')), ''), 'Em todo o período') : ''}${linksArea(d.links)}</div></div>
  <p class="sub dica">${d.falhas.length ? `Não consegui ler: ${e(d.falhas.join(', '))}. ` : ''}${d.fim.planner ? `Planner lido até ${dm(d.fim.planner)}. ` : ''}${d.fim.mari ? `Seu timesheet vai até ${dm(d.fim.mari)}` : ''}${d.fim.leticia ? ` e o da Letícia até ${dm(d.fim.leticia)}.` : ''}${est.ts?.erro ? ` Não consegui copiar o planner para a planilha: ${e(est.ts.erro)}` : est.ts?.copiadas ? ` Planilha antiga em dia com o planner (${pl(est.ts.copiadas, 'hora copiada', 'horas copiadas')}).` : ''}</p>`;
}
const icone = (k) => `<svg class="icm" viewBox="0 0 24 24" aria-hidden="true">${(ICONES[k] || ICONES.marca)[1]}</svg>`;
function saudacao() { const h = new Date().getHours(); return `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, Mari`; }
const hojeExtenso = () => { const d = new Date(); return `${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}`; };
const mesLongo = (m) => { const i = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].indexOf(String(m).slice(0, 3)); return i < 0 ? '' : MES[i]; };
function tMeta(m) { return `<section class="me"><span class="mi">${icone(m.icone)}</span><b>${e(m.frase)}</b><small>${[e(m.andamento), m.prazo ? 'até ' + dm(m.prazo) + '/' + m.prazo.slice(0, 4) : ''].filter(Boolean).join(' · ')}</small><div class="barra" role="img" aria-label="${e(m.pct)}% feito"><i style="width:${Number(m.pct) || 0}%"></i></div><button class="lk" data-meta="${e(m.id)}">Editar</button></section>`; }
function tEntrada() {
  const x = est.entrada, n = x?.numeros || {}, esp = est.erroEntrada ? 'n/d' : 'Lendo…', v = (a) => (x ? (a === '' || a === null || a === undefined ? 'n/d' : e(a)) : esp);
  const num = (t, a, s) => `<div><span>${t}</span><strong>${a}</strong><small>${s}</small></div>`;
  const falta = CLIENTES.flatMap((c) => postsDe(c.id)).filter((p) => naSemana(p) && p.status !== 'aprovado').length;
  const area = (t, s, u) => { const f = u && u[0] !== '#'; return u ? `<a href="${e(u)}" ${f ? 'target="_blank" rel="noopener"' : ''}><b>${t}${f ? ' ↗' : ''}</b><span>${s}</span></a>` : `<div><b>${t}</b><span>${s}</span></div>`; };
  const L = x?.links || {}, qt = (q, um, varios, zero) => (x ? (q === null ? 'n/d' : q ? pl(q, um, varios) : zero) : esp);
  return `<div class="ent"><div class="marca"><i class="logo">${ESTRELA}</i>StudioLuz</div><header class="top"><div><h1>${saudacao()}</h1><p class="sub">${hojeExtenso()}</p></div></header>
  ${est.erroEntrada ? `<p class="aviso" role="status">Não consegui ler os números: ${e(est.erroEntrada)} <button class="lk" data-a="recarregar">Tentar de novo</button></p>` : ''}
  <section class="num" aria-label="Números da empresa">${num('Valor da sua hora', x && !n.hora ? 'A definir' : v(n.hora), x && !n.hora ? 'falta aprovar a conta' : 'mínimo para cobrar')}${num('Suas horas na semana', x ? (n.semana ? n.semana.feitas + 'h' : 'n/d') : esp, est.media ? `média de ${est.media.valor}h em ${MES[new Date().getMonth()]}` : 'trabalhadas até hoje')}${num('Último faturamento', v(n.faturado), mesLongo(n.faturadoMes))}${num(x ? 'Previsto em ' + mesLongo(n.previstoMes) : 'Previsto', v(n.previsto), 'só o que está combinado')}${num('Clientes ativos', v(n.clientes), 'segundo o Trello')}</section>
  <nav class="ars" aria-label="Áreas">${area('Social Media', carregando() ? 'Buscando os apps…' : falta ? pl(falta, 'post sem aprovação', 'posts sem aprovação') : 'Tudo aprovado na semana', '#social')}${area('Gestão', qt(x?.prazos, 'prazo até ' + dm(iso(mais(8))), 'prazos até ' + dm(iso(mais(8))) + ', com atrasados', 'Nada com prazo até ' + dm(iso(mais(8)))), '#gestao')}${area('Planejamento 2027', est.ponte ? `${doPainel(PLANO, 'decidida').length} de ${pl(decisoes().length, 'decisão tomada', 'decisões tomadas')}` : 'Metas, caixa e decisões', '#planejamento')}${area('Tráfego pago', (doPainel('trafego', 'tnumero')[0] || {}).texto ? `${e(doPainel('trafego', 'tnumero')[0].texto)} por seguidor` : 'Testes com anúncios', '#trafego')}${area('Rebrand', x?.rebrand ? `${x.rebrand.vistas} de ${pl(x.rebrand.total, 'decisão tomada', 'decisões tomadas')}` : 'Sua marca nova até 25 de janeiro', '#rebrand')}${area('Estudos', x ? (x.rebrand && x.trilha ? `${x.trilha.vistas} de ${pl(x.trilha.total, 'aula vista', 'aulas vistas')}` : 'Aulas e áudios') : esp, '#trilha')}${area('Infoprodutos', 'Karla e Juliana', '#infoprodutos')}${area('Financeiro', 'Caixa, notas e a receber', '#financeiro')}${area('CRM', qt(x?.crm, 'conversa esperando você', 'conversas esperando você', 'Ninguém esperando você'), '#crm')}${area('Contratos', 'Histórico, valores e datas de fato', '#contratos')}${area('Produtividade', 'Horas e valor por projeto', '#produtividade')}${area('Caixa de ideias', x?.caixa ? pl(x.caixa, 'ideia para olhar', 'ideias para olhar') : 'Mande áudio, texto ou print', '#caixa')}${area('Gravações', x?.gravou ? 'Hoje já está feito' : 'Uma ideia para gravar hoje', '#gravacoes')}</nav>
  ${x?.atalhos?.length ? `<nav class="ata" aria-label="Atalhos">${x.atalhos.map((a) => lig(a.link, a.titulo)).join('')}</nav>` : ''}
  ${est.ponte ? tRefs() : ''}
  <div class="cab"><h2>Minhas metas</h2></div><div class="mur">${(x?.metas || []).map(tMeta).join('')}<button class="me nova" data-meta="nova" ${x ? '' : 'disabled'}><span class="mi">+</span><b>Nova meta</b><small>Escreva ou mande um áudio</small></button></div></div>`;
}
function tFormMeta() {
  if (est.meta.audio) { const G = est.grav?.id === 'meta' ? est.grav : null; return `<div class="veu" data-a="fecharMeta"></div><section class="gav fm" role="dialog" aria-modal="true" aria-label="Meta por áudio"><h1>Meta por áudio</h1><div class="rol"><p>Conte o que você quer alcançar e até quando. O Claude escreve a frase, define como medir e escolhe o ícone. Até lá, ela aparece como "Meta em preparo".</p><div class="acs gma">${G ? btGrav(G) : '<button class="bt" data-a="gravar">Gravar áudio</button>'}</div>${G?.erro ? `<p class="erro" role="alert">${e(G.erro)}</p>` : ''}</div><div class="pe"><button class="bt s" data-a="fecharMeta">Cancelar</button></div></section>`; }
  const m = est.meta, op = (k) => `<label class="oi" title="${ICONES[k][0]}"><input type="radio" name="icone" value="${k}" ${k === (m.icone || 'marca') ? 'checked' : ''}>${icone(k)}<span>${ICONES[k][0]}</span></label>`;
  return `<div class="veu" data-a="fecharMeta"></div><form class="gav fm" id="fmeta" role="dialog" aria-modal="true" aria-label="Meta"><h1>${m.id ? 'Editar meta' : 'Nova meta'}</h1>${m.id ? '' : '<div class="porv"><b>Prefere falar?</b><p>Conte a meta em um áudio. O Claude escreve a frase, define como medir e escolhe o ícone.</p><button type="button" class="bt" data-a="metaPorAudio">Mandar um áudio</button></div>'}<div class="rol">
  <label for="mf">Minha meta</label><input id="mf" name="frase" maxlength="120" required value="${e(m.frase)}">${m.auto ? '<p class="sub dica">O andamento desta meta é atualizado sozinho pelo app.</p>' : `<label for="ma">Como está agora</label><input id="ma" name="andamento" maxlength="120" placeholder="Exemplo: 2 de 4 etapas" value="${e(m.andamento)}">
  <label for="mp">Quanto já foi feito (%)</label><input id="mp" name="pct" type="number" min="0" max="100" value="${e(m.pct || 0)}">`}<label for="md">Prazo</label><input id="md" name="prazo" type="date" value="${e(m.prazo)}"><fieldset><legend>Ícone</legend>${Object.keys(ICONES).map(op).join('')}</fieldset></div>
  <p class="aviso" role="status"></p><div class="pe"><button class="bt">Salvar</button>${m.id ? '<button type="button" class="bt s" data-a="retirarMeta">Retirar</button>' : ''}<button type="button" class="bt s" data-a="fecharMeta">Cancelar</button></div></form>`;
}

/* ---------- telas ---------- */
const btIdeia = (x) => (x.recado && est.ponte ? `<button class="bt p" data-recado="${e(x.recado)}" data-cli="${x.c.id}" ${est.ocupada === x.recado ? 'disabled' : ''}>${est.ocupada === x.recado ? 'Salvando…' : 'Virar ideia'}</button>` : '');
const linha = (x) => `<li class="li">${avatar(x.c)}<div><b>${e(x.nome || x.c.nome)}: ${e(x.t)}</b><span class="s">${e(x.s)}</span></div>${x.q ? `<span class="tag ${x.q === 'Hoje' ? 'u' : 'l'}">${x.q}</span>` : ''}${btIdeia(x)}<a class="bt s p" href="${e(x.href)}" ${x.href[0] === '#' ? '' : 'target="_blank" rel="noopener"'}>Abrir</a></li>`;
function tInicio() {
  const pend = pendencias(), sem = CLIENTES.flatMap((c) => postsDe(c.id).filter(naSemana).map((p) => ({ c, p }))), falta = sem.filter((x) => x.p.status !== 'aprovado').length;
  const frase = carregando() ? 'Buscando os apps…' : falta ? `${pl(falta, 'post', 'posts')} nos próximos 7 dias ainda sem aprovação.` : 'Tudo aprovado nos próximos 7 dias.';
  return `<header class="top"><div><h1>Social Media</h1><p class="sub">${hojeExtenso()}. ${frase}</p></div>${botaoTrello()}</header>
  <nav class="cli" aria-label="Clientes">${CLIENTES.map((c) => {
    const x = est.dados[c.id], n = postsDe(c.id).filter((p) => naSemana(p) && p.status !== 'aprovado').length, sd = postsDe(c.id).filter((p) => !p.data).length;
    const leg = !c.repo ? c.aviso : !x ? 'carregando' : x.erro ? 'não carregou' : n ? pl(n, 'a aprovar', 'a aprovar') : sd ? sd + ' sem data' : 'em dia';
    return `<div class="c">${c.repo ? `<a class="ic" href="${urlApp(c)}" target="_blank" rel="noopener" aria-label="Abrir app de aprovação: ${e(c.nome)}">` : '<span class="ic">'}${avatar(c)}${n ? `<span class="n">${n}</span>` : ''}<b>${e(c.nome)}</b><small>${leg}</small>${c.repo ? '</a>' : '</span>'}<div class="ls">${c.repo ? `<a href="${urlApp(c)}" target="_blank" rel="noopener">App ↗</a>` : ''}<a href="#cliente/${c.id}">Painel</a></div></div>`;
  }).join('')}</nav>
  <div class="duas"><section class="cx"><div class="cab"><h2>Precisa de você</h2>${pend.length > 6 ? `<button class="lk" data-a="todas">${est.todas ? 'Ver menos' : `Ver todas (${pend.length})`}</button>` : ''}</div><ul>${(est.todas ? pend : pend.slice(0, 6)).map(linha).join('') || `<li class="vazio">${carregando() ? 'Carregando…' : 'Nada pendente agora.'}</li>`}</ul></section>
  <section class="cx alta"><div class="cab"><h2>Próximos posts</h2><div class="leg"><span><i class="az"></i>Falta aprovar</span><span><i class="ok"></i>Aprovado</span><span><i class="ur"></i>Com ajuste</span></div></div>${[0, 1, 2, 3, 4, 5, 6].map((i) => {
    const dia = mais(i), l = sem.filter((x) => x.p.data === iso(dia));
    return `<div class="dia"><div>${SEM[dia.getDay()]}<b>${dia.getDate()}</b></div><div class="ps">${l.map((x) => `<a class="p" href="${urlApp(x.c)}" target="_blank" rel="noopener" title="${e(x.c.nome)}: ${e(x.p.titulo)} (${cor(x.p)[1]})"><img src="${e(midia(x.c, x.p.capa))}" alt="${e(x.c.nome)}: ${e(x.p.titulo)}. ${cor(x.p)[1]}" loading="lazy"><i class="${cor(x.p)[0]}"></i>${avatar(x.c)}</a>`).join('') || '<span class="sub">Sem post</span>'}</div></div>`;
  }).join('')}</section>
  <section class="cx"><div class="cab"><h2>Acontecimentos</h2><span>Do quadro Gestão no Trello</span></div>${tAcont()}</section></div>`;
}
function tAcont() {
  if (est.erroPonte === 'desligada') return '<p class="vazio">Aparece aqui quando o Trello for conectado.</p>';
  if (est.erroPonte) return `<p class="vazio">Não consegui ler o Trello: ${e(est.erroPonte)}</p>`;
  if (!est.ponte) return '<p class="vazio">Carregando…</p>';
  const l = est.ponte.acontecimentos.map((a) => ({ ...a, cs: clientesNoTexto(a.nome) })).filter((a) => a.cs.length);
  return `<ul>${l.map((a) => `<li class="li">${avatar(a.cs[0])}<div><b>${e(a.nome)}</b><span class="s">${e(a.lista)}${a.prazo ? ', até ' + dm(a.prazo.slice(0, 10)) : ''}</span></div><a class="bt s p" href="${e(a.url)}" target="_blank" rel="noopener">Abrir</a></li>`).join('') || '<li class="vazio">Nenhum cartão de cliente aberto.</li>'}</ul>`;
}
const ABAS = [['', 'Visão geral'], ['resultados', 'Resultados'], ['posts', 'Posts'], ['ideias', 'Ideias']];
const esperaPonte = () => (est.ponte ? '' : `<p class="vazio">${est.erroPonte ? 'Não consegui ler a planilha: ' + e(est.erroPonte) : 'Carregando…'}</p>`);
function tCliente(c, aba) {
  const x = est.dados[c.id];
  return `<header class="top"><div class="quem">${avatar(c)}<div><h1>${e(c.nome)}</h1><p class="sub">${x?.perfil?.usuario ? `@${e(x.perfil.usuario)} · ${e(x.perfil.seguidores)} seguidores` : ''}</p></div></div>${c.repo ? `<a class="bt" href="${urlApp(c)}" target="_blank" rel="noopener">Abrir app de aprovação</a>` : ''}</header>
  <nav class="tabs" aria-label="Partes do painel">${[...ABAS, ...(doPainel(c.id, 'trafego').length ? [['trafego', 'Tráfego pago']] : [])].map(([k, n]) => `<a href="#cliente/${c.id}${k ? '/' + k : ''}" ${k === aba ? 'class="on" aria-current="page"' : ''}>${n}${k === 'ideias' && ideiasDe(c.id, 'nova').length ? ` (${ideiasDe(c.id, 'nova').length})` : ''}</a>`).join('')}</nav>
  ${aba === 'resultados' ? tResultados(c) : aba === 'posts' ? tPosts(c) : aba === 'ideias' ? tIdeias(c) : aba === 'trafego' ? tTrafego(c.id) : tGeral(c)}`;
}
const aviso = (x) => `<li class="li"><div><b>${e(x.t)}</b><span class="s">${e(x.s)}</span></div>${x.q ? `<span class="tag ${x.q === 'Hoje' || x.q === 'Amanhã' ? 'u' : 'l'}">${x.q}</span>` : ''}${btIdeia(x)}${x.href !== '#cliente/' + x.c.id ? `<a class="bt s p" href="${e(x.href)}" ${x.href[0] === '#' ? '' : 'target="_blank" rel="noopener"'}>Abrir</a>` : ''}</li>`;
function lk(x) { const u = seguro(x.link); return `<div class="lkli"><div><b>${e(x.titulo)}</b><small>${e(x.texto)}</small></div>${u && x.extra !== 'interno' && x.tipo !== 'contrato' ? `<button class="bt s p" data-copia="${e(u)}">Copiar link</button>` : ''}${u ? `<a class="bt s p" href="${e(u)}" target="_blank" rel="noopener">Abrir</a>` : ''}</div>`; }
const futuros = (c) => postsDe(c.id).filter((p) => p.data && p.data >= iso(mais(0))).sort((a, b) => (a.data < b.data ? -1 : 1));
function linhaPost(c, p) { const g = agendamento(c, p); return `<div class="pp"><img src="${e(midia(c, p.capa))}" alt="" loading="lazy"><div><b>${e(p.titulo)}</b><small>${dm(p.data)} · ${cor(p)[1]}</small></div>${g ? `<span class="tag ${g[0]}">${g[1]}</span>` : ''}</div>`; }
const lido = (c) => { const m = metaDe(c.id); return m?.titulo === 'conectado' ? `<span>Meta lido em ${dm(m.texto)}</span>` : ''; };
function tEstrategia(c) {
  const l = doPainel(c.id, 'estrategia');
  if (est.editando === c.id) return `<section class="cx es"><div class="cab"><h2>Estratégia em resumo</h2></div>${l.map((x, i) => `<label for="es${i}">${e(x.titulo)}</label><textarea id="es${i}" data-es="${e(x.titulo)}" rows="3" maxlength="600">${e(x.texto)}</textarea>`).join('')}<div class="pe"><button class="bt" data-a="salvarEstrategia">Salvar</button><button class="bt s" data-a="cancelar">Cancelar</button></div></section>`;
  return `<section class="cx es"><div class="cab"><h2>Estratégia em resumo</h2>${l.length ? '<button class="lk" data-a="editar">Editar</button>' : ''}</div>${esperaPonte() || l.map((x) => `<p><b>${e(x.titulo)}</b><span>${e(x.texto)}</span></p>`).join('') || '<p class="vazio">Ainda sem resumo.</p>'}</section>`;
}
function tGeral(c) {
  const pend = pendencias(c.id), novas = ideiasDe(c.id, 'nova'), fut = futuros(c);
  const app = c.repo ? [{ titulo: 'App de aprovação', texto: 'Para o cliente', link: urlApp(c) }] : [];
  return `<div class="g"><div class="col"><section class="cx"><div class="cab"><h2>Avisos</h2></div><ul>${pend.map(aviso).join('') || `<li class="vazio">${est.ponte ? 'Nada pendente agora.' : 'Carregando…'}</li>`}</ul></section>
  <section class="cx"><div class="cab"><h2>Ideias para aprovar</h2>${novas.length > 3 ? `<a class="lk" href="#cliente/${c.id}/ideias">Ver todas (${novas.length})</a>` : ''}</div>${esperaPonte() || novas.slice(0, 3).map(tIdeia).join('') || '<p class="vazio">Nenhuma ideia nova.</p>'}</section>
  ${c.repo ? `<section class="cx"><div class="cab"><h2>Próximos posts</h2>${lido(c)}</div>${fut.slice(0, 5).map((p) => linhaPost(c, p)).join('') || '<p class="vazio">Sem posts à frente.</p>'}</section>` : ''}</div>
  <div class="col">${tEstrategia(c)}<section class="cx"><div class="cab"><h2>Links úteis</h2></div>${[...doPainel(c.id, 'contrato'), ...app, ...doPainel(c.id, 'link')].map(lk).join('') || esperaPonte()}</section></div></div>`;
}
function tIdeia(i) {
  const u = seguro(i.link), oc = est.ocupada === i.id ? 'disabled' : '';
  const bts = i.situacao === 'aprovada' ? `<span class="tag o">Em produção</span>${seguro(i.cartao) ? `<a class="bt s p" href="${e(i.cartao)}" target="_blank" rel="noopener">Ver no Trello</a>` : ''}`
    : i.situacao === 'descartada' ? `<button class="bt s p" data-ideia="${e(i.id)}" data-sit="nova" ${oc}>Trazer de volta</button>`
      : `<button class="bt p" data-ideia="${e(i.id)}" data-sit="aprovada" ${oc}>${oc ? 'Enviando…' : 'Aprovar'}</button><button class="bt s p" data-ideia="${e(i.id)}" data-sit="descartada" ${oc}>Descartar</button>`;
  return `<div class="id"><span class="tag l">${e(i.formato)}</span><b>${e(i.titulo)}</b><p>${e(i.texto)}</p><div class="acs">${bts}<small>${u ? `<a href="${e(u)}" target="_blank" rel="noopener">${e(i.fonte)} ↗</a>` : e(i.fonte)}</small></div></div>`;
}
/* radar da semana: datas (extra = dia), concorrentes e pautas em alta (ideias com id radar-...). Tudo vem da planilha, com fonte */
const ehRadar = (i) => i.id.startsWith('radar-');
function linkRadar(x, q) { const u = seguro(x.link); return `<div class="lkli"><div><b>${e(x.titulo)}</b><small>${e(x.texto)}</small></div>${q ? `<span class="tag l">${q}</span>` : ''}${u ? `<a class="bt s p" href="${e(u)}" target="_blank" rel="noopener">${q ? 'Fonte' : 'Ver post'}</a>` : ''}</div>`; }
function tRadar(c) {
  const hoje = iso(mais(0)), fim = iso(mais(45)), lidoEm = doPainel(c.id, 'radar')[0]?.texto, nota = lidoEm ? `Lido em ${dm(lidoEm)}` : '';
  const datas = doPainel(c.id, 'data').filter((x) => x.extra >= hoje && x.extra <= fim).sort((a, b) => (a.extra < b.extra ? -1 : 1)), conc = doPainel(c.id, 'concorrente');
  const bloco = (t, l, f) => (l.length ? `<section class="cx"><div class="cab"><h2>${t}</h2><span>${nota}</span></div>${l.map(f).join('')}</section>` : '');
  return bloco('Datas próximas', datas, (x) => linkRadar(x, dm(x.extra))) + bloco('O que rendeu nos concorrentes', conc, (x) => linkRadar(x));
}
function tIdeias(c) {
  const lado = tRadar(c), bloco = (sit, t, v, filtro = () => true) => { const l = ideiasDe(c.id, sit).filter(filtro); return l.length || v ? `<section class="cx"><div class="cab"><h2>${t}</h2><span>${l.length || ''}</span></div>${l.map(tIdeia).join('') || `<p class="vazio">${v}</p>`}</section>` : ''; };
  return esperaPonte() || `<p class="sub dica">Ao aprovar, a ideia vira um cartão em Próximas Demandas, no Trello. Quando ficar pronta, entra como stand-by no app do cliente.</p><div class="${lado ? 'g' : ''}"><div class="col">${bloco('nova', 'Radar da semana: pautas em alta', '', ehRadar)}${bloco('nova', 'Para aprovar', 'Nenhuma ideia nova.', (i) => !ehRadar(i))}${bloco('aprovada', 'Em produção')}${bloco('descartada', 'Descartadas')}</div>${lado ? `<div class="col">${lado}</div>` : ''}</div>`;
}
function tResultados(c) {
  const m = metaDe(c.id), l = doPainel(c.id, 'metrica'), top = doPainel(c.id, 'top');
  if (!est.ponte) return esperaPonte();
  if (!m || m.titulo !== 'conectado') return `<section class="cx"><h2>Sem números por enquanto</h2><p class="vazio">${m?.titulo === 'conferir' ? 'O Meta pede a sua confirmação de identidade para abrir esta conta.' : 'Este perfil ainda não está no seu Meta Business Suite. Conecte a conta para ver as métricas e os agendados.'}</p><a class="bt" href="https://business.facebook.com/latest/home" target="_blank" rel="noopener">Abrir o Business Suite</a></section>`;
  return `<p class="sub dica">${e(doPainel(c.id, 'periodo')[0]?.texto || '')}</p><div class="kpi">${l.map((x) => { const v = x.extra, cai = v.startsWith('cai'); return `<div class="cx"><span>${e(x.titulo)}</span><strong>${e(x.texto)}</strong>${v ? `<small class="${cai ? 'cai' : 'sobe'}">${cai ? '↓' : '↑'} ${e(v.replace(/^(sobe|cai) /, ''))} ${cai ? 'a menos' : 'a mais'} que nos 30 dias anteriores</small>` : ''}</div>`; }).join('')}</div>
  <section class="cx"><div class="cab"><h2>Posts que mais performaram</h2><span>Últimos 90 dias</span></div>${top.map((x) => `<div class="lkli"><div><b>${e(x.titulo)}</b><small>${e(x.texto)}</small></div></div>`).join('') || '<p class="vazio">Sem dados.</p>'}</section>`;
}
function tPosts(c) {
  const ps = postsDe(c.id).filter((p) => !p.data || p.data >= iso(mais(0))).sort((a, b) => ((a.data || '9') < (b.data || '9') ? -1 : 1));
  return `<section class="cx"><div class="cab"><h2>Posts planejados</h2>${lido(c)}</div><div class="gr">${ps.map((p) => { const g = agendamento(c, p); return `<a href="${urlApp(c)}" target="_blank" rel="noopener"><img src="${e(midia(c, p.capa))}" alt="" loading="lazy"><b>${e(p.titulo)}</b><span>${p.data ? dm(p.data) : 'Sem data'} · ${e(p.tipo)}</span><span class="tag ${{ ok: 'o', ur: 'u', az: 'a' }[cor(p)[0]]}">${cor(p)[1]}</span>${g ? ` <span class="tag ${g[0]}">${g[1]}</span>` : ''}</a>`; }).join('') || '<p class="vazio">Sem posts à frente.</p>'}</div></section>`;
}
const botaoTrello = () => `<button class="bt" data-a="gaveta">Atualizar demandas Trello</button>`;
const pedidoTexto = (d) => `Cliente: ${d.c.nome}\nApp de aprovação: ${urlApp(d.c)}${d.prazo ? '\nPrimeiro post em ' + dm(d.prazo) : ''}\n\n${d.chave.startsWith('recado') ? 'Recado do cliente' : 'Pedidos do cliente'}:\n${d.pedidos.map((p, i) => `${i + 1}. ${p.texto}`).join('\n')}`;
function tGaveta() {
  const ds = demandas(); if (!est.marcados) est.marcados = new Set(ds.map((d) => d.chave));
  const n = ds.filter((d) => est.marcados.has(d.chave)).length, ligada = !!est.ponte;
  return `<div class="veu" data-a="fechar"></div><aside class="gav" role="dialog" aria-modal="true" aria-label="Atualizar demandas no Trello"><h1>Atualizar demandas no Trello</h1><p class="sub">Confira o que vai para o quadro Produção Social Media.</p>
  <div class="rol">${ds.map((d) => `<div class="li"><input type="checkbox" id="k-${e(d.chave)}" data-k="${e(d.chave)}" ${est.marcados.has(d.chave) ? 'checked' : ''}>${avatar(d.c)}<div><label for="k-${e(d.chave)}"><b>${e(d.titulo)}</b></label><span class="s">${e(d.sub)}</span>${d.chave.startsWith('ajustes') ? `<details><summary>Ver pedidos</summary><ol>${d.pedidos.map((p) => `<li>${e(p.texto)}</li>`).join('')}</ol></details>` : ''}<button class="lk cp" data-copia="${e(pedidoTexto(d))}" data-ok="Pedido copiado. Cole no chat.">Copiar pedido</button></div><button class="lk" data-ja="${e(d.chave)}" ${ligada ? '' : 'disabled'}>Já está lá</button></div>`).join('') || `<p class="vazio">${carregando() ? 'Carregando…' : 'Nenhum pedido novo para enviar.'}</p>`}
  <fieldset><legend>Lista de destino</legend>${LISTAS.map(([k, t]) => `<label class="op ${est.lista === k ? 'on' : ''}"><input type="radio" name="lista" value="${k}" ${est.lista === k ? 'checked' : ''}>${t}</label>`).join('')}</fieldset><p class="sub dica">Se o cartão de ajustes do cliente já foi criado por aqui e ainda está aberto, os pedidos novos entram nele e ele fica na lista em que está.</p></div>
  <p class="aviso" role="status">${e(est.aviso || (ligada ? '' : 'O Trello ainda não está conectado.'))}</p>
  <div class="pe"><button class="bt" data-a="enviar" ${n && ligada && !est.enviando ? '' : 'disabled'}>${est.enviando ? 'Enviando…' : `Enviar ${n} para o Trello`}</button><button class="bt s" data-a="fechar">Fechar</button></div></aside>`;
}
function tEntrar() { return `<form class="entra"><i class="logo">${ESTRELA}</i><h1>Central StudioLuz</h1><label for="cod">Código de acesso</label><input id="cod" type="password" autocomplete="current-password" required><p class="aviso" role="alert">${localStorage.getItem('central-codigo') ? 'Código errado. Tente de novo.' : ''}</p><button class="bt">Entrar</button></form>`; }

function desenhar() {
  if (est.erroPonte === 'codigo') { $app.innerHTML = tEntrar(); document.getElementById('cod').focus(); return; }
  const m = location.hash.match(/^#cliente\/(\w+)(?:\/(\w+))?/), c = m && cli(m[1]);
  if ((est.editando && document.querySelector('[data-es]')) || (est.meta && !est.meta.audio && document.getElementById('fmeta'))) return; /* não apaga o que ela está escrevendo */
  const rol = document.querySelector('.rol')?.scrollTop || 0, abertos = [...document.querySelectorAll('.gav details[open]')].map((d) => d.closest('.li').querySelector('input').dataset.k);
  const social = location.hash === '#social', ar = AREAS[location.hash.slice(1)] ? location.hash.slice(1) : '';
  if (ar && !c) {
    if (document.activeElement?.closest('#festudo,.ntar,#cxt')) return; /* não apaga o que ela está escrevendo */
    const abertas = [...document.querySelectorAll('details.mais[open] summary')].map((s) => s.textContent);
    $app.innerHTML = `<div class="app"><aside class="side"><a class="marca" href="#"><i class="logo">${ESTRELA}</i>StudioLuz</a><a class="nav" href="#social">Social Media</a>${Object.entries(AREAS).map(([k, n]) => `<a class="nav ${k === ar ? 'on' : ''}" href="#${k}">${n}</a>`).join('')}</aside><main>${tArea(ar)}</main></div>${est.nota ? `<p class="nota" role="status">${e(est.nota)}</p>` : ''}`;
    document.querySelectorAll('details.mais').forEach((d) => { if (abertas.includes(d.querySelector('summary').textContent)) d.open = true; }); document.body.classList.remove('trava'); return;
  }
  if (!c && !social) { const rf = document.activeElement?.closest?.('#fref input'), cur = rf && [rf.id, rf.selectionStart], rg = document.querySelector('.refs details')?.open; $app.innerHTML = tEntrada() + (est.meta ? tFormMeta() : '') + (est.nota ? `<p class="nota" role="status">${e(est.nota)}</p>` : ''); document.body.classList.toggle('trava', !!est.meta); if (rg && document.querySelector('.refs details')) document.querySelector('.refs details').open = true; const vf = cur && document.getElementById(cur[0]); if (vf) { vf.focus(); vf.setSelectionRange(cur[1], cur[1]); } return; }
  $app.innerHTML = `<div class="app"><aside class="side"><a class="marca" href="#"><i class="logo">${ESTRELA}</i>StudioLuz</a><a class="nav ${c ? '' : 'on'}" href="#social">Social Media</a>${CLIENTES.map((x) => `<a class="nav ${c === x ? 'on' : ''}" href="#cliente/${x.id}">${e(x.nome)}</a>`).join('')}</aside><main>${c ? '<a class="volta" href="#social">← Social Media</a>' + tCliente(c, m[2] || '') : '<a class="volta" href="#">← Entrada</a>' + tInicio()}</main></div>${est.gaveta ? tGaveta() : ''}${est.nota ? `<p class="nota" role="status">${e(est.nota)}</p>` : ''}`;
  document.body.classList.toggle('trava', est.gaveta);
  if (est.gaveta) { document.querySelector('.rol').scrollTop = rol; abertos.forEach((k) => { const i = document.querySelector(`[data-k="${CSS.escape(k)}"]`); if (i) i.closest('.li').querySelector('details').open = true; }); }
}

/* ---------- ações ---------- */
async function enviar() {
  const itens = demandas().filter((d) => est.marcados.has(d.chave)).map(({ chave, titulo, prazo, pedidos, c }) => ({ chave, titulo, prazo, pedidos, app: urlApp(c) }));
  est.enviando = true; est.aviso = ''; desenhar();
  try { const r = await ponte('enviar', { itens, lista: est.lista }); est.ponte.enviados = r.enviados; est.aviso = r.falhas.length ? `Não entrou: ${r.falhas.join('; ')}. O que faltou continua na lista.` : `Pronto: ${pl(r.criados, 'cartão criado', 'cartões criados')} e ${pl(r.atualizados, 'atualizado', 'atualizados')}.`; est.marcados = null; }
  catch (x) { est.aviso = 'Não consegui confirmar o envio: ' + x.message + ' Atualize a página antes de tentar de novo.'; }
  est.enviando = false; desenhar();
}
async function jaEsta(k) {
  const d = demandas().find((x) => x.chave === k); if (!d) return;
  try { est.ponte.enviados = (await ponte('marcar', { chave: k, uids: d.pedidos.map((p) => p.uid) })).enviados; est.aviso = 'Marcado. Não vai aparecer de novo.'; } catch (x) { est.aviso = x.message; }
  desenhar();
}
let relogio;
function notar(t) { est.nota = t; desenhar(); clearTimeout(relogio); relogio = setTimeout(() => { est.nota = ''; desenhar(); }, 5000); }
async function decidir(id, situacao) {
  const i = est.ponte.ideias.find((x) => x.id === id); est.ocupada = id; desenhar();
  let t; try { est.ponte.ideias = (await ponte('ideia', { id, situacao, nome: cli(i.cliente).nome })).ideias; t = { aprovada: 'Aprovada. O cartão está em Próximas Demandas.', descartada: 'Descartada. Dá para trazer de volta na aba Ideias.', nova: 'A ideia voltou para aprovar.' }[situacao]; } catch (x) { t = 'Não deu certo: ' + x.message; }
  est.ocupada = ''; notar(t);
}
function abrirMeta(id) { est.meta = id === 'nova' ? {} : { ...est.entrada.metas.find((m) => m.id === id) }; desenhar(); document.getElementById('mf').focus(); }
function fecharMeta() { if (est.grav?.id === 'meta') return notar('Envie ou descarte o áudio primeiro.'); est.meta = null; document.getElementById('fmeta')?.remove(); desenhar(); }
async function salvarMeta(situacao) {
  const f = document.getElementById('fmeta'), d = Object.fromEntries(new FormData(f)), bs = f.querySelectorAll('.pe button'); bs.forEach((b) => { b.disabled = true; }); f.querySelector('.aviso').textContent = 'Salvando…';
  try { est.entrada.metas = (await ponteUma('meta', { ...d, id: est.meta.id, situacao })).metas; fecharMeta(); salvo(situacao === 'retirada' ? 'Meta retirada. Ela continua guardada na planilha.' : 'Meta salva.'); }
  catch (x) { bs.forEach((b) => { b.disabled = false; }); f.querySelector('.aviso').textContent = 'Não salvou: ' + x.message; }
}
async function virarIdeia(uid, id) {
  const c = cli(id), r = est.dados[id].recados.find((x) => x.uid === uid); est.ocupada = uid; desenhar();
  let t; try { const j = await ponte('virarIdeia', { uid, cliente: id, texto: r.texto, link: urlApp(c) }); est.ponte.ideias = j.ideias; est.ponte.enviados = j.enviados; t = `Virou ideia. Está em ${c.nome}, na aba Ideias.`; } catch (x) { t = 'Não deu certo: ' + x.message; }
  est.ocupada = ''; notar(t);
}
async function salvarEstrategia() {
  const id = est.editando, itens = [...document.querySelectorAll('[data-es]')].map((x) => ({ titulo: x.dataset.es, texto: x.value.trim() })), b = document.querySelector('[data-a=salvarEstrategia]');
  b.disabled = true; b.textContent = 'Salvando…';
  try { est.ponte.painel = (await ponte('estrategia', { cliente: id, itens })).painel; pararEdicao(); salvo('Estratégia salva.'); } catch (x) { b.disabled = false; b.textContent = 'Não salvou. Tentar de novo'; }
}
function pararEdicao() { est.editando = ''; document.querySelectorAll('[data-es]').forEach((x) => x.remove()); desenhar(); }
async function copiar(b) { try { await navigator.clipboard.writeText(b.dataset.copia); notar(b.dataset.ok || 'Link copiado.'); } catch { prompt('Copie o texto:', b.dataset.copia); } }
const fechar = () => { est.gaveta = false; est.aviso = ''; desenhar(); };
$app.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a],[data-ja],[data-ideia],[data-copia],[data-recado],[data-meta],[data-per],[data-aula],[data-trilha],[data-tira],[data-cx],[data-perfil],[data-filtro],[data-grava],[data-gv]'); if (!b || b.disabled) return;
  if (b.dataset.ja) return jaEsta(b.dataset.ja);
  if (b.dataset.copia) return copiar(b);
  if (b.dataset.cx) return est.ocupada ? null : marcarCaixa(b.dataset.cx, b.dataset.sit);
  if (b.dataset.grava) return est.ocupada ? null : marcarGravacao(b.dataset.grava, b.dataset.sit);
  if (b.dataset.gv) { est.pulo = +b.dataset.gv; est.mais = true; desenhar(); return scrollTo(0, 0); }
  if (b.dataset.perfil) { est.perfil = b.dataset.perfil; return desenhar(); }
  if (b.dataset.filtro) { est.filtro = b.dataset.filtro; return desenhar(); }
  if (b.dataset.tira) return mudarTarefa(b.dataset.tira, 'retirada');
  if (b.dataset.aula) { est.aula = b.dataset.aula; desenhar(); return scrollTo(0, 0); }
  if (b.dataset.trilha) { est.trilha = b.dataset.trilha; est.aula = ''; return desenhar(); }
  if (b.dataset.per) { est.periodo = b.dataset.per; return desenhar(); }
  if (b.dataset.meta) return abrirMeta(b.dataset.meta);
  if (b.dataset.recado) return est.ocupada ? null : virarIdeia(b.dataset.recado, b.dataset.cli);
  if (b.dataset.ideia) return est.ocupada ? null : decidir(b.dataset.ideia, b.dataset.sit);
  ({ gaveta: () => { est.gaveta = true; est.marcados = null; desenhar(); document.querySelector('.gav .bt.s').focus(); }, fechar: () => !est.enviando && fechar(), enviar, gravar, enviarAudio, largarAudio, pararAudio: () => est.grav.rec.stop(), ver: () => marcarAula('vista'), desver: () => marcarAula(''), lerArea: () => carregarArea(location.hash.slice(1), true), fecharMeta, metaPorAudio: () => { est.meta = { audio: true }; desenhar(); }, outra: () => { est.pulo = (est.pulo || 0) + 1; desenhar(); }, anterior: () => { est.pulo = (est.pulo || 0) - 1; desenhar(); }, maisUma: () => { est.mais = true; desenhar(); }, retirarMeta: () => salvarMeta('retirada'), recarregar: carregarEntrada, salvarEstrategia, cancelar: pararEdicao, editar: () => { est.editando = location.hash.split('/')[1]; desenhar(); }, todas: () => { est.todas = !est.todas; desenhar(); } })[b.dataset.a]();
});
$app.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.k) { est.marcados[t.checked ? 'add' : 'delete'](t.dataset.k); desenhar(); document.querySelector(`[data-k="${CSS.escape(t.dataset.k)}"]`).focus(); }
  if (t.dataset.tarefa) return mudarTarefa(t.dataset.tarefa, t.checked ? 'feita' : '');
  if (t.id === 'arqCaixa' && t.files.length) return enviarArquivos([...t.files]);
  if (t.id === 'arqAudio' && t.files[0]) { const f = t.files[0]; est.grav = { id: aulaAtual().id, s: 0 }; pronto(est.grav, f, f.name); }
  if (t.name === 'lista') { est.lista = t.value; desenhar(); }
});
$app.addEventListener('input', (ev) => { if (ev.target.id === 'cxt') rascunho(ev.target.value); if (ev.target.closest('#fref')) est.rf = { ...est.rf, [ev.target.name]: ev.target.value }; if (ev.target.id === 'bct') { est.buscaCt = ev.target.value; buscaCt(); } });
$app.addEventListener('submit', (ev) => { ev.preventDefault(); if (ev.target.id === 'fcaixa') return guardarTexto(); if (ev.target.id === 'fref') return guardarRef(); if (ev.target.id === 'fmeta') return salvarMeta('ativa'); if (ev.target.id === 'festudo') return novoEstudo(ev.target); if (ev.target.matches('.ntar')) return novaTarefa(ev.target); localStorage.setItem('central-codigo', document.getElementById('cod').value.trim()); est.erroPonte = ''; est.ponte = null; $app.innerHTML = '<p class="vazio" style="padding:40px">Entrando…</p>'; carregarPonte(); });
addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') return; if (est.meta) fecharMeta(); else if (est.gaveta && !est.enviando) fechar(); });
$app.addEventListener('click', (ev) => { if (ev.target.closest('a[href^="#"]') && pendente() && !confirm('O que você escreveu ainda não foi salvo. Sair mesmo assim?')) ev.preventDefault(); });
addEventListener('hashchange', (ev) => { scrollTo(0, 0); if (est.meta) fecharMeta(); if (est.editando) pararEdicao(); else desenhar(); if (est.grav) notar('Falta enviar o áudio. Ele continua aberto na tela em que você gravou.'); else if (est.rasc?.trim() && ev.oldURL.endsWith('#caixa')) notar('O texto da Caixa ficou guardado como rascunho. Falta enviar.'); });
try { est.rasc = localStorage.getItem('central-rascunho') || ''; } catch { /* sem armazenamento */ }
desenhar(); if (localStorage.getItem('central-codigo')) carregarEntrada(); carregarPonte();
