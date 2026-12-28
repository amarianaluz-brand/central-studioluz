/* Central StudioLuz: início, painel administrativo por cliente (estratégia, links, contrato, métricas, ideias) e envio ao Trello.
   Tudo o que é reservado vem da planilha pela ponte, só com o código.
   PONTE_URL é o Apps Script (Drive e Trello). Nenhuma chave fica neste arquivo: ele é público. */
const PONTE_URL = 'https://script.google.com/macros/s/AKfycby_DeMmAdXhYZwl5XdK_4mn5DWdhaKkdd4yOP2Zx61FPd4q38tpIQzJPSXDBuYA4Ty03w/exec';
const est = { dados: {}, ponte: null, erroPonte: '', gaveta: false, marcados: null, lista: 'dia', enviando: false, aviso: '' };
const $app = document.getElementById('app');
const SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const LISTAS = [['dia', 'Demandas do dia'], ['semana', 'Demandas Semana'], ['proximas', 'Próximas Demandas']];
const ESTRELA = '<svg viewBox="200 0 640 710" fill="#fff" aria-hidden="true"><path d="M476 0h83c0 150-60 260-160 335-30-20-65-38-102-47C420 235 476 130 476 0ZM576 107c45 115 130 200 256 200v94c-135 0-235-70-298-182 20-34 34-70 42-112ZM202 307c140 0 245 75 298 181-20 34-34 70-42 115-45-115-130-202-256-202ZM637 373c32 22 65 38 101 47-120 50-179 155-179 288h-83c0-150 60-260 161-335Z"/></svg>';

const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mais = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const dm = (s) => s.slice(8) + '/' + s.slice(5, 7);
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
async function ponte(acao, extra = {}) {
  const r = await fetch(PONTE_URL, { method: 'POST', body: JSON.stringify({ codigo: localStorage.getItem('central-codigo') || '', acao, ...extra }) });
  const j = await r.json(); if (!j.ok) throw new Error(j.erro || 'A ponte não respondeu.'); return j;
}
async function carregarEntrada() {
  try { est.entrada = (await ponte('entrada')).entrada; est.erroEntrada = ''; } catch (x) { est.erroEntrada = x.message; }
  desenhar();
}
async function carregarPonte() {
  if (!PONTE_URL && !window.PONTE_TESTE) { est.erroPonte = 'desligada'; return desenhar(); }
  try { est.ponte = await ponte('painel'); est.erroPonte = ''; carregarEntrada(); }
  catch (x) { est.erroPonte = x.message; }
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
const icone = (k) => `<svg class="icm" viewBox="0 0 24 24" aria-hidden="true">${(ICONES[k] || ICONES.marca)[1]}</svg>`;
function saudacao() { const h = new Date().getHours(); return `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, Mari`; }
const hojeExtenso = () => { const d = new Date(); return `${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}`; };
const mesLongo = (m) => { const i = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].indexOf(String(m).slice(0, 3)); return i < 0 ? '' : MES[i]; };
function tMeta(m) { return `<section class="me"><span class="mi">${icone(m.icone)}</span><b>${e(m.frase)}</b><small>${[e(m.andamento), m.prazo ? 'até ' + dm(m.prazo) + '/' + m.prazo.slice(0, 4) : ''].filter(Boolean).join(' · ')}</small><div class="barra" role="img" aria-label="${e(m.pct)}% feito"><i style="width:${Number(m.pct) || 0}%"></i></div><button class="lk" data-meta="${e(m.id)}">Editar</button></section>`; }
function tEntrada() {
  const x = est.entrada, n = x?.numeros || {}, esp = est.erroEntrada ? 'n/d' : '…', v = (a) => (x ? (a === '' || a === null || a === undefined ? 'n/d' : e(a)) : esp);
  const num = (t, a, s) => `<div><span>${t}</span><strong>${a}</strong><small>${s}</small></div>`;
  const falta = CLIENTES.flatMap((c) => postsDe(c.id)).filter((p) => naSemana(p) && p.status !== 'aprovado').length;
  const area = (t, s, u) => { const f = u && u[0] !== '#'; return u ? `<a href="${e(u)}" ${f ? 'target="_blank" rel="noopener"' : ''}><b>${t}${f ? ' ↗' : ''}</b><span>${s}</span></a>` : `<div><b>${t}</b><span>${s}</span></div>`; };
  const L = x?.links || {}, qt = (q, um, varios, zero) => (x ? (q === null ? 'n/d' : q ? pl(q, um, varios) : zero) : esp);
  return `<div class="ent"><div class="marca"><i class="logo">${ESTRELA}</i>StudioLuz</div><header class="top"><div><h1>${saudacao()}</h1><p class="sub">${hojeExtenso()}</p></div></header>
  ${est.erroEntrada ? `<p class="aviso" role="status">Não consegui ler os números: ${e(est.erroEntrada)} <button class="lk" data-a="recarregar">Tentar de novo</button></p>` : ''}
  <section class="num" aria-label="Números da empresa">${num('Valor da sua hora', x && !n.hora ? 'A definir' : v(n.hora), x && !n.hora ? 'falta aprovar a conta' : 'mínimo para cobrar')}${num('Faturamento do último mês', v(n.faturado), mesLongo(n.faturadoMes))}${num('Previsto para o mês que vem', v(n.previsto), 'só o que está combinado')}${num('Clientes ativos', v(n.clientes), 'segundo o CRM')}</section>
  <nav class="ars" aria-label="Áreas">${area('Social Media', carregando() ? 'Buscando os apps…' : falta ? pl(falta, 'post sem aprovação', 'posts sem aprovação') : 'Tudo aprovado na semana', '#social')}${area('Gestão', qt(x?.prazos, 'prazo até ' + dm(iso(mais(8))), 'prazos até ' + dm(iso(mais(8))) + ', com atrasados', 'Nada com prazo até ' + dm(iso(mais(8)))), seguro(L.gestao))}${area('Minha trilha', 'Em preparo', '')}${area('Financeiro', 'Abre a planilha', seguro(L.financeiro))}${area('CRM', qt(x?.crm, 'conversa esperando você', 'conversas esperando você', 'Ninguém esperando você'), seguro(L.crm))}</nav>
  <div class="cab"><h2>Minhas metas</h2></div><div class="mur">${(x?.metas || []).map(tMeta).join('')}<button class="me nova" data-meta="nova" ${x ? '' : 'disabled'}><span class="mi">+</span><b>Nova meta</b><small>Uma frase, um ícone e um prazo</small></button></div></div>`;
}
function tFormMeta() {
  const m = est.meta, op = (k) => `<label class="oi" title="${ICONES[k][0]}"><input type="radio" name="icone" value="${k}" ${k === (m.icone || 'marca') ? 'checked' : ''}>${icone(k)}<span>${ICONES[k][0]}</span></label>`;
  return `<div class="veu" data-a="fecharMeta"></div><form class="gav fm" id="fmeta" role="dialog" aria-modal="true" aria-label="Meta"><h1>${m.id ? 'Editar meta' : 'Nova meta'}</h1><div class="rol">
  <label for="mf">Minha meta</label><input id="mf" name="frase" maxlength="120" required value="${e(m.frase)}"><label for="ma">Como está agora</label><input id="ma" name="andamento" maxlength="120" placeholder="Exemplo: 2 de 4 etapas" value="${e(m.andamento)}">
  <label for="mp">Quanto já foi feito (%)</label><input id="mp" name="pct" type="number" min="0" max="100" value="${e(m.pct || 0)}"><label for="md">Prazo</label><input id="md" name="prazo" type="date" value="${e(m.prazo)}"><fieldset><legend>Ícone</legend>${Object.keys(ICONES).map(op).join('')}</fieldset></div>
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
  <nav class="tabs" aria-label="Partes do painel">${ABAS.map(([k, n]) => `<a href="#cliente/${c.id}${k ? '/' + k : ''}" ${k === aba ? 'class="on" aria-current="page"' : ''}>${n}${k === 'ideias' && ideiasDe(c.id, 'nova').length ? ` (${ideiasDe(c.id, 'nova').length})` : ''}</a>`).join('')}</nav>
  ${aba === 'resultados' ? tResultados(c) : aba === 'posts' ? tPosts(c) : aba === 'ideias' ? tIdeias(c) : tGeral(c)}`;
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
function tGaveta() {
  const ds = demandas(); if (!est.marcados) est.marcados = new Set(ds.map((d) => d.chave));
  const n = ds.filter((d) => est.marcados.has(d.chave)).length, ligada = !!est.ponte;
  return `<div class="veu" data-a="fechar"></div><aside class="gav" role="dialog" aria-modal="true" aria-label="Atualizar demandas no Trello"><h1>Atualizar demandas no Trello</h1><p class="sub">Confira o que vai para o quadro Produção Social Media.</p>
  <div class="rol">${ds.map((d) => `<div class="li"><input type="checkbox" id="k-${e(d.chave)}" data-k="${e(d.chave)}" ${est.marcados.has(d.chave) ? 'checked' : ''}>${avatar(d.c)}<div><label for="k-${e(d.chave)}"><b>${e(d.titulo)}</b></label><span class="s">${e(d.sub)}</span>${d.chave.startsWith('ajustes') ? `<details><summary>Ver pedidos</summary><ol>${d.pedidos.map((p) => `<li>${e(p.texto)}</li>`).join('')}</ol></details>` : ''}</div><button class="lk" data-ja="${e(d.chave)}" ${ligada ? '' : 'disabled'}>Já está lá</button></div>`).join('') || `<p class="vazio">${carregando() ? 'Carregando…' : 'Nenhum pedido novo para enviar.'}</p>`}
  <fieldset><legend>Lista de destino</legend>${LISTAS.map(([k, t]) => `<label class="op ${est.lista === k ? 'on' : ''}"><input type="radio" name="lista" value="${k}" ${est.lista === k ? 'checked' : ''}>${t}</label>`).join('')}</fieldset><p class="sub dica">Se o cartão de ajustes do cliente já foi criado por aqui e ainda está aberto, os pedidos novos entram nele e ele fica na lista em que está.</p></div>
  <p class="aviso" role="status">${e(est.aviso || (ligada ? '' : 'O Trello ainda não está conectado.'))}</p>
  <div class="pe"><button class="bt" data-a="enviar" ${n && ligada && !est.enviando ? '' : 'disabled'}>${est.enviando ? 'Enviando…' : `Enviar ${n} para o Trello`}</button><button class="bt s" data-a="fechar">Fechar</button></div></aside>`;
}
function tEntrar() { return `<form class="entra"><i class="logo">${ESTRELA}</i><h1>Central StudioLuz</h1><label for="cod">Código de acesso</label><input id="cod" type="password" autocomplete="current-password" required><p class="aviso" role="alert">${localStorage.getItem('central-codigo') ? 'Código errado. Tente de novo.' : ''}</p><button class="bt">Entrar</button></form>`; }

function desenhar() {
  if (est.erroPonte === 'codigo') { $app.innerHTML = tEntrar(); document.getElementById('cod').focus(); return; }
  const m = location.hash.match(/^#cliente\/(\w+)(?:\/(\w+))?/), c = m && cli(m[1]);
  if ((est.editando && document.querySelector('[data-es]')) || (est.meta && document.getElementById('fmeta'))) return; /* não apaga o que ela está escrevendo */
  const rol = document.querySelector('.rol')?.scrollTop || 0, abertos = [...document.querySelectorAll('.gav details[open]')].map((d) => d.closest('.li').querySelector('input').dataset.k);
  const social = location.hash === '#social';
  if (!c && !social) { $app.innerHTML = tEntrada() + (est.meta ? tFormMeta() : '') + (est.nota ? `<p class="nota" role="status">${e(est.nota)}</p>` : ''); document.body.classList.toggle('trava', !!est.meta); return; }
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
function fecharMeta() { est.meta = null; document.getElementById('fmeta')?.remove(); desenhar(); }
async function salvarMeta(situacao) {
  const f = document.getElementById('fmeta'), d = Object.fromEntries(new FormData(f)), bs = f.querySelectorAll('.pe button'); bs.forEach((b) => { b.disabled = true; }); f.querySelector('.aviso').textContent = 'Salvando…';
  try { est.entrada.metas = (await ponte('meta', { ...d, id: est.meta.id, situacao })).metas; fecharMeta(); notar(situacao === 'retirada' ? 'Meta retirada. Ela continua guardada na planilha.' : 'Meta salva.'); }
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
  try { est.ponte.painel = (await ponte('estrategia', { cliente: id, itens })).painel; pararEdicao(); notar('Estratégia salva.'); } catch (x) { b.disabled = false; b.textContent = 'Não salvou. Tentar de novo'; }
}
function pararEdicao() { est.editando = ''; document.querySelectorAll('[data-es]').forEach((x) => x.remove()); desenhar(); }
async function copiar(b) { try { await navigator.clipboard.writeText(b.dataset.copia); notar('Link copiado.'); } catch { prompt('Copie o link:', b.dataset.copia); } }
const fechar = () => { est.gaveta = false; est.aviso = ''; desenhar(); };
$app.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a],[data-ja],[data-ideia],[data-copia],[data-recado],[data-meta]'); if (!b || b.disabled) return;
  if (b.dataset.ja) return jaEsta(b.dataset.ja);
  if (b.dataset.copia) return copiar(b);
  if (b.dataset.meta) return abrirMeta(b.dataset.meta);
  if (b.dataset.recado) return est.ocupada ? null : virarIdeia(b.dataset.recado, b.dataset.cli);
  if (b.dataset.ideia) return est.ocupada ? null : decidir(b.dataset.ideia, b.dataset.sit);
  ({ gaveta: () => { est.gaveta = true; est.marcados = null; desenhar(); document.querySelector('.gav .bt.s').focus(); }, fechar: () => !est.enviando && fechar(), enviar, fecharMeta, retirarMeta: () => salvarMeta('retirada'), recarregar: carregarEntrada, salvarEstrategia, cancelar: pararEdicao, editar: () => { est.editando = location.hash.split('/')[1]; desenhar(); }, todas: () => { est.todas = !est.todas; desenhar(); } })[b.dataset.a]();
});
$app.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.k) { est.marcados[t.checked ? 'add' : 'delete'](t.dataset.k); desenhar(); document.querySelector(`[data-k="${CSS.escape(t.dataset.k)}"]`).focus(); }
  if (t.name === 'lista') { est.lista = t.value; desenhar(); }
});
$app.addEventListener('submit', (ev) => { ev.preventDefault(); if (ev.target.id === 'fmeta') return salvarMeta('ativa'); localStorage.setItem('central-codigo', document.getElementById('cod').value.trim()); est.erroPonte = ''; est.ponte = null; $app.innerHTML = '<p class="vazio" style="padding:40px">Entrando…</p>'; carregarPonte(); });
addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') return; if (est.meta) fecharMeta(); else if (est.gaveta && !est.enviando) fechar(); });
addEventListener('hashchange', () => { scrollTo(0, 0); if (est.meta) fecharMeta(); if (est.editando) pararEdicao(); else desenhar(); });
desenhar(); carregarPonte(); CLIENTES.forEach(carregarCliente);
