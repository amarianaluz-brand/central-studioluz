/* Central StudioLuz, Fase 1: início, posts e pedidos por cliente, envio ao Trello.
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
async function carregarPonte() {
  if (!PONTE_URL && !window.PONTE_TESTE) { est.erroPonte = 'desligada'; return desenhar(); }
  try { est.ponte = await ponte('painel'); est.erroPonte = ''; }
  catch (x) { est.erroPonte = x.message; }
  desenhar();
}
const carregando = () => CLIENTES.some((c) => c.repo && !est.dados[c.id]);

/* ---------- o que aparece ---------- */
const postsDe = (id) => (est.dados[id]?.posts || []);
const naSemana = (p) => p.data && p.data >= iso(mais(0)) && p.data <= iso(mais(6));
function pendencias(so) {
  const hoje = iso(mais(0)), amanha = iso(mais(1)), l = [];
  const quando = (d) => (d === hoje ? 'Hoje' : d === amanha ? 'Amanhã' : d ? dm(d) : '');
  for (const c of CLIENTES.filter((x) => !so || x.id === so)) {
    const abertos = postsDe(c.id).filter((p) => !p.data || p.data >= hoje), longe = [];
    for (const p of abertos) {
      const n = p.pedidos.length;
      if (naSemana(p) && p.status !== 'aprovado') l.push({ c, d: p.data, t: n ? `${pl(n, 'pedido', 'pedidos')} em "${p.titulo}"` : `"${p.titulo}" sem aprovação`, s: n ? resumo(p.pedidos.at(-1)) : 'Ninguém aprovou nem pediu ajuste', q: quando(p.data), href: urlApp(c) });
      else if (n && p.status !== 'aprovado') longe.push(p);
      else if (n && p.pedidos.some((a) => a.tipo === 'opcao')) l.push({ c, d: p.data || '9', t: `Escolha em "${p.titulo}"`, s: resumo(p.pedidos.filter((a) => a.tipo === 'opcao').at(-1)), q: quando(p.data), href: urlApp(c) });
    }
    if (longe.length) l.push({ c, d: '8', t: `${pl(longe.reduce((s, p) => s + p.pedidos.length, 0), 'pedido', 'pedidos')} em ${pl(longe.length, 'post', 'posts')} mais à frente`, s: longe.slice(0, 2).map((p) => p.titulo).join(', ') + (longe.length > 2 ? '…' : ''), q: '', href: '#cliente/' + c.id });
    for (const r of (est.dados[c.id]?.recados || []).filter((r) => !tratado(r.uid))) l.push({ c, d: '7' + (r.carimbo || ''), t: `Recado de ${r.autor || 'cliente'}`, s: resumo(r), q: '', href: urlApp(c) });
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

/* ---------- telas ---------- */
const linha = (x) => `<li class="li">${avatar(x.c)}<div><b>${e(x.c.nome)}: ${e(x.t)}</b><span class="s">${e(x.s)}</span></div>${x.q ? `<span class="tag ${x.q === 'Hoje' ? 'u' : 'l'}">${x.q}</span>` : ''}<a class="bt s p" href="${e(x.href)}" ${x.href[0] === '#' ? '' : 'target="_blank" rel="noopener"'}>Abrir</a></li>`;
function tInicio() {
  const pend = pendencias(), sem = CLIENTES.flatMap((c) => postsDe(c.id).filter(naSemana).map((p) => ({ c, p }))), falta = sem.filter((x) => x.p.status !== 'aprovado').length;
  const h = new Date().getHours(), d = new Date();
  const frase = carregando() ? 'Buscando os apps…' : falta ? `${pl(falta, 'post', 'posts')} nos próximos 7 dias ainda sem aprovação.` : 'Tudo aprovado nos próximos 7 dias.';
  return `<header class="top"><div><h1>${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, Mari</h1><p class="sub">${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}. ${frase}</p></div>${botaoTrello()}</header>
  <nav class="cli" aria-label="Clientes">${CLIENTES.map((c) => {
    const x = est.dados[c.id], n = postsDe(c.id).filter((p) => naSemana(p) && p.status !== 'aprovado').length, sd = postsDe(c.id).filter((p) => !p.data).length;
    const leg = !c.repo ? c.aviso : !x ? 'carregando' : x.erro ? 'não carregou' : n ? pl(n, 'a aprovar', 'a aprovar') : sd ? sd + ' sem data' : 'em dia';
    return `<div class="c">${c.repo ? `<a class="ic" href="${urlApp(c)}" target="_blank" rel="noopener" aria-label="Abrir app de aprovação: ${e(c.nome)}">` : '<span class="ic">'}${avatar(c)}${n ? `<span class="n">${n}</span>` : ''}<b>${e(c.nome)}</b><small>${leg}</small>${c.repo ? '</a>' : '</span>'}${c.repo ? `<div class="ls"><a href="${urlApp(c)}" target="_blank" rel="noopener">App ↗</a><a href="#cliente/${c.id}">Posts</a></div>` : ''}</div>`;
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
function tCliente(c) {
  const x = est.dados[c.id], ps = postsDe(c.id).filter((p) => !p.data || p.data >= iso(mais(0))).sort((a, b) => ((a.data || '9') < (b.data || '9') ? -1 : 1)), pend = pendencias(c.id);
  return `<header class="top"><div class="quem">${avatar(c)}<div><h1>${e(c.nome)}</h1><p class="sub">${x?.perfil?.usuario ? `@${e(x.perfil.usuario)} · ${e(x.perfil.seguidores)} seguidores` : ''}</p></div></div><a class="bt" href="${urlApp(c)}" target="_blank" rel="noopener">Abrir app de aprovação</a></header>
  <section class="cx" style="margin-bottom:20px"><div class="cab"><h2>Precisa de você</h2></div><ul>${pend.map(linha).join('') || '<li class="vazio">Nada pendente agora.</li>'}</ul></section>
  <section class="cx"><div class="cab"><h2>Posts planejados</h2><span>${ps.length}</span></div><div class="gr">${ps.map((p) => `<a href="${urlApp(c)}" target="_blank" rel="noopener"><img src="${e(midia(c, p.capa))}" alt="" loading="lazy"><b>${e(p.titulo)}</b><span>${p.data ? dm(p.data) : 'Sem data'} · ${e(p.tipo)}</span><span class="tag ${{ ok: 'o', ur: 'u', az: 'a' }[cor(p)[0]]}">${cor(p)[1]}</span></a>`).join('') || '<p class="vazio">Sem posts à frente.</p>'}</div></section>`;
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
  const m = location.hash.match(/^#cliente\/(\w+)/), c = m && cli(m[1]);
  const rol = document.querySelector('.rol')?.scrollTop || 0, abertos = [...document.querySelectorAll('.gav details[open]')].map((d) => d.closest('.li').querySelector('input').dataset.k);
  $app.innerHTML = `<div class="app"><aside class="side"><a class="marca" href="#"><i class="logo">${ESTRELA}</i>Central</a><a class="nav ${c ? '' : 'on'}" href="#">Início</a>${CLIENTES.filter((x) => x.repo).map((x) => `<a class="nav ${c === x ? 'on' : ''}" href="#cliente/${x.id}">${e(x.nome)}</a>`).join('')}</aside><main>${c && c.repo ? '<a class="volta" href="#">← Início</a>' + tCliente(c) : tInicio()}</main></div>${est.gaveta ? tGaveta() : ''}`;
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
const fechar = () => { est.gaveta = false; est.aviso = ''; desenhar(); };
$app.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a],[data-ja]'); if (!b || b.disabled) return;
  if (b.dataset.ja) return jaEsta(b.dataset.ja);
  ({ gaveta: () => { est.gaveta = true; est.marcados = null; desenhar(); document.querySelector('.gav .bt.s').focus(); }, fechar: () => !est.enviando && fechar(), enviar, todas: () => { est.todas = !est.todas; desenhar(); } })[b.dataset.a]();
});
$app.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.k) { est.marcados[t.checked ? 'add' : 'delete'](t.dataset.k); desenhar(); document.querySelector(`[data-k="${CSS.escape(t.dataset.k)}"]`).focus(); }
  if (t.name === 'lista') { est.lista = t.value; desenhar(); }
});
$app.addEventListener('submit', (ev) => { ev.preventDefault(); localStorage.setItem('central-codigo', document.getElementById('cod').value.trim()); est.erroPonte = ''; est.ponte = null; $app.innerHTML = '<p class="vazio" style="padding:40px">Entrando…</p>'; carregarPonte(); });
addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && est.gaveta && !est.enviando) fechar(); });
addEventListener('hashchange', () => { scrollTo(0, 0); desenhar(); });
desenhar(); carregarPonte(); CLIENTES.forEach(carregarCliente);
