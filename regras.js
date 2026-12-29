/* Central StudioLuz: clientes e regras de status. As regras copiam as dos apps de aprovação (statusDe, agendaDe). */
const BASE = 'https://amarianaluz-brand.github.io/';
const macro = (id) => `https://script.google.com/macros/s/${id}/exec?acoes=1`;
const CLIENTES = [
  { id: 'amanda', nome: 'Amanda', repo: 'posts-amanda', acoes: macro('AKfycbxcDi0TGR85kLGL5o6TzT7msQ3nVa5jcWCrwD9qk45ikGTUKOOA_6kEoQoh-uxspCUPVw'), apelidos: ['amanda'] },
  { id: 'gfa', nome: 'GFA', repo: 'posts-gfa', acoes: macro('AKfycbzCsaYiXVzK9oAHqxPlbsDd5iyo_2WHAaxVBrUosQ-qlCUH21SDRsohVptSh6MuV3vn6Q'), apelidos: ['gfa', 'gomes figueiredo'] },
  { id: 'octavio', nome: 'Octávio', pacote: true, repo: 'aravi-insta', acoes: macro('AKfycbwyqSgbgSqVrd5f2oxAfyBy_cFM6dx1wJksYfJGsRNZ6eALBV7duqsXXtv-MJZDh6uIVw'), apelidos: ['octavio', 'aravi'] },
  { id: 'sife', nome: 'Sife', repo: 'posts-sife', acoes: macro('AKfycbwv2sAQyzgBzF7mvRX7HKmD22e9IGGQnlLS3hNO1tgaLMMrH1uG-tbo1Hnlj9LdEv4'), apelidos: ['sife', 'sicella'] },
  { id: 'vitalicia', nome: 'Vitalícia', aviso: 'app sem link', apelidos: ['vitalicia'] },
  { id: 'risehall', nome: 'RiseHall', repo: 'posts-risehall', acoes: macro('AKfycbyfhyi03WGkltv3mEsfw9N7xANNscEdA7wql30jzchKnMBhJxQA-gX9gsoIyBKVcWmo'), apelidos: ['risehall', 'rise hall'] },
  { id: 'ankraz', nome: 'Ankraz', repo: 'posts-ankraz', acoes: macro('AKfycbzS3o8R_z9rtFJ652Uh7szzPEOuMQ66RPeCiL8SR44eXUwMuBdmHwWzo1EbR4p_dQAh'), apelidos: ['ankraz'] },
  { id: 'jca', nome: 'JCA', dias: 14, repo: 'posts-jca', acoes: macro('AKfycbwMYLKSu31uLJO4n3im-fDYvt1FCL33w_Nsmy7bVzqaIgH1M_VNg5tWKk8bhOYki4dbbg'), apelidos: ['jca'] },
  { id: 'studioluz', nome: 'StudioLuz', repo: 'posts-studioluz', acoes: macro('AKfycby1JNQbGw8z6lAjxao0MWyAqR8Ps_k45TO636QEA7T8W2LgOiq-QiJFrgWaju5s085cAQ'), apelidos: ['studioluz'] },
];
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clientesNoTexto = (t) => CLIENTES.filter((c) => c.apelidos.some((a) => new RegExp('(^|[^a-z0-9])' + a + '($|[^a-z0-9])').test(semAcento(t))));

/* a planilha dos apps aceita escrita de qualquer pessoa com o link: nada dela vale sem conferir o formato */
const dataCerta = (d) => (typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) ? d : null);
const uidCerto = (u) => typeof u === 'string' && /^[A-Za-z0-9][\w.:-]{0,79}$/.test(u);

/* junta o conteúdo do app com os pedidos da planilha e devolve os posts com data e status de verdade */
function montarCliente(D, cruas) {
  const todas = (Array.isArray(cruas) ? cruas : []).filter((a) => a && typeof a === 'object' && (a.uid === undefined || a.uid === '' || uidCerto(a.uid)));
  const anuladas = new Set(todas.filter((a) => a.tipo === 'desfazer').map((a) => a.alvo));
  const acoes = todas.filter((a) => a.tipo !== 'desfazer' && a.tipo !== 'teste' && !anuladas.has(a.uid) && !/__teste/.test(a.id + ' ' + (a.texto || '')));
  const mexe = (a, id) => a.id === id || (a.tipo === 'ordem' && a.datas && a.datas[id]);
  const noFeed = new Set((D.posts || []).map((p) => p.id));
  const posts = [...(D.posts || []), ...(D.standby || [])].map((p) => {
    const ag = acoes.filter((a) => mexe(a, p.id) && ['standby', 'data', 'puxar', 'feed', 'ordem'].includes(a.tipo)).pop();
    const lugar = !ag ? (noFeed.has(p.id) ? 'feed' : 'standby') : ag.tipo === 'standby' ? 'standby' : 'feed';
    const pedida = !ag ? p.data : ag.tipo === 'ordem' ? ag.datas[p.id] : ['data', 'puxar'].includes(ag.tipo) ? ag.dataIso : p.data;
    const data = dataCerta(pedida) || (pedida ? dataCerta(p.data) : null);
    const daVersao = acoes.filter((a) => a.id === p.id && a.versao === p.versao);
    const ult = daVersao.filter((a) => ['aprovar', 'ajuste', 'ajuste_roteiro'].includes(a.tipo)).pop();
    const status = lugar === 'standby' ? 'standby' : !ult ? p.status : ult.tipo === 'aprovar' ? 'aprovado' : 'ajuste_pedido';
    /* um ajuste fica em aberto até a versão do post subir */
    const pedidos = daVersao.filter((a) => ['ajuste', 'ajuste_roteiro', 'opcao', 'legenda'].includes(a.tipo));
    return { ...p, lugar, data, status, pedidos };
  });
  const recados = acoes.filter((a) => a.tipo === 'ideia' || (a.id === 'chat' && a.tipo === 'chat')).filter((a) => a.autor !== 'Mari' && String(a.texto || '').trim().length > 3);
  return { perfil: D.perfil || {}, posts: posts.filter((p) => p.lugar === 'feed'), recados };
}
if (typeof module !== 'undefined') module.exports = { CLIENTES, montarCliente, clientesNoTexto };
