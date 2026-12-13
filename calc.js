// Cálculos da previdência. Usado pelo app (index.html) e pelo teste (calc.test.js).

// Partes da conta real (aba "Cargill Prev"): Part Básica = o participante; Part Cargill = a empresa
const PARTES = [['part', 'Participante'], ['cgl', 'Cargill']];

// Modalidades da própria previdência para a simulação: [chave, nome, abreviação] (as da aba "Cargill Prev % Acumulado")
const MODS = [['sc', 'Super Conservador', 'S.Con.'], ['con', 'Conservador', 'Con.'], ['mod', 'Moderado', 'Mod.'],
  ['arr', 'Arrojado', 'Arr.'], ['sar', 'Super Arrojado', 'S.Arr.']];

// Saldo do mês de uma parte como na planilha: anterior com o % do mês + contribuição do mês.
// O app sugere este valor; o saldo do extrato pode ser digitado por cima (o % do extrato vem arredondado).
const saldoPrevisto = (anterior, taxa, aporte) => anterior * (1 + taxa / 100) + aporte;

const temAporte = m => PARTES.some(([p]) => m[p]);

// ini: {part, cgl} = saldo de cada parte antes do 1º mês
// meses: [{ym:'2026-03', part:{saldo, aporte, taxa}, cgl:{saldo, aporte, taxa}, pct:{sc, con, mod, arr, sar}}]
//   (taxa e pct em %, ex.: 0.85)
// Devolve um item por mês, do mais antigo para o mais novo (mesmas contas da aba "Cargill Prev"):
//   por parte e no total: lucro = saldo - saldo anterior - aporte;  rent = lucro / saldo anterior
//   sim[k] = saldo total que teria na modalidade k = anterior × (1 + %) + aporte total (mesmo saldo inicial e mesmos aportes)
//   acum / acumSim[k] = rentabilidade acumulada como na planilha: soma simples dos % mensais (não juros compostos)
function calcular(ini, meses) {
  const ant = { ...ini };
  const total = o => PARTES.reduce((s, [p]) => s + (o[p] || 0), 0);
  let acum = 0;
  const sim = {}, acumSim = {};
  MODS.forEach(([k]) => { sim[k] = total(ini); acumSim[k] = 0; });
  // mês só com os % da simulação (aporte ainda não lançado) fica de fora até ser lançado na aba Aporte
  return meses.filter(temAporte).sort((a, b) => a.ym.localeCompare(b.ym)).map(m => {
    const antTotal = total(ant), partes = {};
    PARTES.forEach(([p]) => {
      const { saldo = 0, aporte = 0, taxa = null } = m[p] || {};
      const lucro = saldo - (ant[p] || 0) - aporte;
      partes[p] = { saldo, aporte, taxa, lucro, rent: ant[p] ? lucro / ant[p] : 0 };
      ant[p] = saldo;
    });
    const soma = c => PARTES.reduce((s, [p]) => s + partes[p][c], 0);
    const saldo = soma('saldo'), aporte = soma('aporte'), lucro = soma('lucro');
    const rent = antTotal ? lucro / antTotal : 0;
    acum += rent;
    MODS.forEach(([k]) => {
      const p = (m.pct?.[k] ?? 0) / 100; // mês sem % lançado conta como 0%
      sim[k] = sim[k] * (1 + p) + aporte;
      acumSim[k] += p;
    });
    return { ...m, partes, saldo, aporte, lucro, rent, sim: { ...sim }, acum, acumSim: { ...acumSim } };
  });
}

// Acumulado por ano (soma dos % dos meses do ano), como o quadro "Acumulado por Ano" da planilha.
// linhas = saída de calcular(). Devolve [{ano, real, sim:{k: %}}], do ano mais antigo para o mais novo.
function porAno(linhas) {
  const anos = {};
  linhas.forEach(l => {
    const a = anos[l.ym.slice(0, 4)] ||= { ano: l.ym.slice(0, 4), real: 0, sim: Object.fromEntries(MODS.map(([k]) => [k, 0])) };
    a.real += l.rent;
    MODS.forEach(([k]) => { a.sim[k] += (l.pct?.[k] ?? 0) / 100; });
  });
  return Object.values(anos);
}

// --- Aba Financeiro: outros investimentos (cadastro livre) ---
// lancs: [{id, data:'AAAA-MM-DD', inv:'Nome', tipo:'aporte'|'saque'|'inicial', valor, pct}]  (valor em R$, pct = % de juros do lançamento)
// 'inicial' = valor que o investimento já tinha ao começar a lançar: entra no saldo, mas não conta como aporte (como o saldo inicial da previdência).
// Cada lançamento é lançado por valor OU por % (regra do usuário, 25/10/2026):
//  - só o valor: o % (cresc) = valor ÷ total anterior do investimento, só para mostrar;
//  - só o % (aporte com valor 0): o valor = total anterior × %, e conta como APORTE (escolha do usuário).
// Não há juros separados nos investimentos do cadastro (juros = 0). Saldo = anterior + aporte (ou − saque).
function financeiro(lancs) {
  const saldo = {};
  return [...lancs].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id).map(l => {
    const ant = saldo[l.inv] || 0;
    const valor = l.tipo === 'aporte' && !l.valor && l.pct ? ant * l.pct / 100 : l.valor;
    const mov = l.tipo === 'saque' ? -valor : valor; // saque entra negativo
    const aporte = l.tipo === 'inicial' ? 0 : mov;    // aportes − saques (o valor inicial fica de fora)
    const cresc = l.tipo === 'inicial' || !ant ? null : mov / ant * 100; // crescimento % sobre o total anterior
    saldo[l.inv] = ant + mov;
    return { ...l, ym: l.data.slice(0, 7), ant, valorCalc: valor, juros: 0, mov, aporte, cresc, variacao: mov, saldo: saldo[l.inv] };
  });
}

// --- Senha do app (igual à Carteira BDR): guarda só o hash (PBKDF2), nunca a senha ---
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); }; // em pedaços: o backup cifrado pode ser grande
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
async function hashSenha(senha, sal, iteracoes = 150000) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(sal), iterations: iteracoes }, chave, 256);
  return b64(new Uint8Array(bits));
}
// cria {sal, hash} para guardar
async function protegerSenha(senha) { const sal = b64(aleatorio(16)); return { sal, hash: await hashSenha(senha, sal) }; }
async function confereSenha(senha, g) { return !!g && await hashSenha(senha, g.sal) === g.hash; }
// código de recuperação: 12 letras/números sem os que se confundem (0/O, 1/I/L), ex.: 7K3P-9QXM-2B4T
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const gerarCodigo = () => [...aleatorio(12)].map(x => LETRAS[x % LETRAS.length]).join('').replace(/(.{4})(?!$)/g, '$1-');
const limpaCodigo = c => c.toUpperCase().replace(/[^A-Z0-9]/g, ''); // aceita com ou sem traços/espaços

// --- Backup protegido com a senha do app (igual à Carteira BDR) ---
// A chave do backup é tirada da senha com o mesmo PBKDF2 (hashSenha), mas com um sal próprio, diferente do da entrada.
// O arquivo leva o sal (para tirar a chave de novo a partir da senha) e é cifrado com AES-GCM de 256 bits.
const chaveAes = (chave, uso) => crypto.subtle.importKey('raw', deB64(chave), 'AES-GCM', false, [uso]);
async function cifrar(texto, chave) {
  const iv = aleatorio(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(chave, 'encrypt'), new TextEncoder().encode(texto));
  return { iv: b64(iv), dados: b64(new Uint8Array(c)) };
}
async function decifrar({ iv, dados }, chave) { // chave errada → erro (o AES-GCM confere a integridade)
  const t = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await chaveAes(chave, 'decrypt'), deB64(dados));
  return new TextDecoder().decode(t);
}

// --- Sincronização com o Google Drive ---
// A chave sai da senha do app com um sal fixo guardado no próprio arquivo de dados, então é a mesma em todos os
// aparelhos. O arquivo tem o formato do backup protegido, com "iteracoes", e por isso também abre pelo Restaurar comum.
const ITERACOES_SYNC = 600000;
const chaveSync = (senha, sal) => hashSenha(senha, sal, ITERACOES_SYNC);
const novoSal = () => b64(aleatorio(16));
async function cifrarComChave(dados, chave, sal) {
  return { prevJrProtegido: 1, sal, iteracoes: ITERACOES_SYNC, ...await cifrar(JSON.stringify(dados), chave) };
}
async function decifrarComChave(o, chave) {
  if (!o?.prevJrProtegido || o.iteracoes !== ITERACOES_SYNC) throw new Error('formato');
  return JSON.parse(await decifrar(o, chave));
}
// JSON com as chaves em ordem: a mesma informação dá sempre o mesmo texto, venha de onde vier
const canonico = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(c => [c, x[c]])) : x);
// assinatura curta (FNV-1a), para saber se os dados mudaram desde o último envio ou recebimento
function assinatura(texto) { let h = 2166136261; for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); } return texto.length + ':' + (h >>> 0).toString(36); }
// Compara um backup (antigo) com os dados atuais: quantos itens do backup faltam nos atuais e quantos existem nos dois
// com conteúdo diferente. Meses da previdência pelo mês (ym, com os % da Simulação); lançamentos do Financeiro pelo id;
// o saldo inicial conta como 1 item. Perfil, datas de backup e dados do Google ficam de fora.
function compararDados(antigo, atual) {
  let faltam = 0, diferentes = 0;
  for (const [lista, chave] of [['meses', m => m.ym], ['fin', l => l.id]]) {
    const agora = new Map((atual?.[lista] || []).map(x => [chave(x), canonico(x)]));
    for (const x of antigo?.[lista] || []) {
      if (!agora.has(chave(x))) faltam++;
      else if (agora.get(chave(x)) !== canonico(x)) diferentes++;
    }
  }
  const ini = d => canonico({ part: d?.saldoInicial?.part || 0, cgl: d?.saldoInicial?.cgl || 0 });
  if (ini(antigo) !== ini(atual)) diferentes++;
  return { faltam, diferentes };
}
const ehClienteGoogle = v => typeof v === 'string' && v.length <= 200 && /^[\w-]+\.apps\.googleusercontent\.com$/.test(v);
// db.google: ID do cliente do projeto no Google (vazio usa o do código) e data do último backup automático
const googleValido = g => g === undefined || (!!g && typeof g === 'object' && !Array.isArray(g)
  && (g.cliente === undefined || ehClienteGoogle(g.cliente))
  && (g.ultimoAutoEm === undefined || (typeof g.ultimoAutoEm === 'string' && g.ultimoAutoEm.length <= 40 && !isNaN(Date.parse(g.ultimoAutoEm)))));
// Barreira do Restaurar e do que chega do Drive: fora deste formato, nada substitui os dados.
const parteOk = x => x == null || (isFinite(x.saldo) && isFinite(x.aporte) && (x.taxa == null || isFinite(x.taxa)));
const backupValido = d => !!d && typeof d === 'object' && PARTES.every(([p]) => isFinite(d.saldoInicial?.[p])) && Array.isArray(d.meses)
  && d.meses.every(m => /^\d{4}-\d{2}$/.test(m.ym) && PARTES.every(([p]) => parteOk(m[p])) && Object.values(m.pct || {}).every(isFinite))
  && (d.fin == null || (Array.isArray(d.fin) && d.fin.every(l => /^\d{4}-\d{2}-\d{2}$/.test(l.data) && typeof l.inv === 'string' && l.inv
    && ['aporte', 'saque', 'inicial'].includes(l.tipo) && isFinite(l.valor) && isFinite(l.pct))))
  && googleValido(d.google);

// --- PDF A4 de verdade (texto em Helvetica, sem biblioteca) ---
// Desenho em pontos (A4 = 595,28 x 841,89), com y de baixo para cima como no PDF. Cada pagina e uma lista de
// operacoes (txt, lin, ret, circ) que viram o arquivo (pdfDeDesenho) ou imagens para o visualizador do app.
const A4 = [595.28, 841.89];
const LARG_HELV = (() => {
  const w = {}, asc = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~';
  const lw = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  [...asc].forEach((c, i) => { w[c] = lw[i]; });
  return w;
})();
// Largura do texto na Helvetica (negrito um pouco mais largo); letra acentuada mede como a sem acento.
function largTexto(t, tam, negrito) {
  return [...t].reduce((s, c) => s + (LARG_HELV[c] ?? LARG_HELV[c.normalize('NFD')[0]] ?? 600), 0) * tam / 1000 * (negrito ? 1.07 : 1);
}
function quebrarTexto(t, tam, max, negrito) {
  const linhas = [];
  let atual = '';
  for (const p of String(t).split(/\s+/).filter(Boolean)) {
    const tenta = atual ? atual + ' ' + p : p;
    if (largTexto(tenta, tam, negrito) <= max || !atual) atual = tenta; else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [''];
}
// Relatorio A4 no estilo resumo de pedido, usado por todos os "Exportar para PDF" (copiado do Controle Diário).
// R = { titulo, sub, quadro: [{ titulo, linhas: [{ e, d: [textos], negrito, cinza }] }] (1 a 3 colunas),
//       secoes: [{ titulo, total, itens: [{ sig, cor, titulo, linhas: [{ s, cinza }], pilulas: [{ s, fundo, cor }], valor: [textos], valorCor }] }],
//       vazio, totalFinal: { rotulo, valores: [textos] }, rodape, geradoEm }
// Nenhum item e cortado entre paginas, o titulo de uma secao vai junto com o primeiro item, e o quadro da secao
// fecha no fim da pagina e reabre na seguinte. Rodape com "Pagina X de Y".
const COR_PDF = { CINZA: '#565959', AZUL: '#007185', PRETO: '#0f1111', VERDE: '#15803d', VERMELHO: '#b42318' };
const PILULA = {
  pago: { fundo: '#dcf2e3', cor: '#15803d' }, aPagar: { fundo: '#fdecd2', cor: '#a15c07' }, atraso: { fundo: '#fde2e1', cor: '#b42318' },
  corp: { fundo: '#dbe7ff', cor: '#1d4ed8' }, neutra: { fundo: '#eceff1', cor: '#37474f' },
};
function relatorioA4(R) {
  const M = 40, LARG = A4[0] - 2 * M, RODAPE = M + 24, { CINZA, AZUL, PRETO } = COR_PDF;
  const dataBR = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  const paginas = [];
  let pg, y;
  const nova = () => { pg = []; paginas.push(pg); y = A4[1] - M; };
  const txt = (s, x, yy, tam, { negrito = false, cor = PRETO, dir = false } = {}) => pg.push({ t: 'txt', s, x: dir ? x - largTexto(s, tam, negrito) : x, y: yy, tam, negrito, cor });
  const lin = (x1, y1, x2, y2, cor = '#d5d9d9', esp = 0.6) => pg.push({ t: 'lin', x1, y1, x2, y2, cor, esp });
  const ret = (x, yy, w, h, { cor = '#d5d9d9', fundo = null, raio = 6 } = {}) => pg.push({ t: 'ret', x, y: yy, w, h, cor, fundo, raio });
  const corta = (s, tam, max, negrito) => { const l = quebrarTexto(s, tam, max, negrito)[0]; return l === String(s).replace(/\s+/g, ' ').trim() ? l : l + '…'; };
  const pilula = (p, x, yy) => { const w = largTexto(p.s, 7.5, true) + 10; ret(x, yy - 3, w, 11, { cor: p.fundo, fundo: p.fundo, raio: 5.5 }); txt(p.s, x + 5, yy, 7.5, { negrito: true, cor: p.cor }); return w + 4; };

  nova();
  txt(R.titulo, M, y - 16, 20, { negrito: true });
  y -= 34;
  if (R.sub) { txt(corta(R.sub, 10, LARG), M, y, 10, { cor: CINZA }); y -= 14; }
  // Quadro de ate tres colunas
  const Q = (R.quadro || []).filter((c) => c && c.linhas.length);
  if (Q.length) {
    const prop = Q.length === 3 ? [0.31, 0.31, 0.38] : Q.length === 2 ? [0.5, 0.5] : [1];
    const colW = prop.map((p) => (LARG - 24) * p);
    const colX = colW.map((_, i) => M + 12 + colW.slice(0, i).reduce((a, b) => a + b, 0));
    const alt = (c) => c.linhas.reduce((s, l) => s + Math.max(1, (l.d || []).length) * 13, 0);
    const altQ = Math.max(...Q.map(alt)) + 32;
    ret(M, y - altQ, LARG, altQ);
    const yc = y - 20;
    Q.forEach((c, i) => {
      const dirX = i === Q.length - 1 ? M + LARG - 12 : colX[i] + colW[i] - 14;
      txt(c.titulo, colX[i], yc, 10.5, { negrito: true });
      let yl = yc - 16;
      for (const l of c.linhas) {
        const d = l.d || [], tam = l.negrito ? 10 : 9.5, cor = l.cinza ? CINZA : PRETO;
        const largD = d.length ? Math.max(...d.map((s) => largTexto(s, tam, l.negrito))) + 8 : 0;
        txt(corta(l.e, tam, dirX - colX[i] - largD, l.negrito), colX[i], yl, tam, { negrito: l.negrito, cor });
        d.forEach((s, k) => txt(s, dirX, yl - k * 13, tam, { negrito: l.negrito, cor, dir: true }));
        yl -= Math.max(1, d.length) * 13;
      }
    });
    y -= altQ + 18;
  }
  // Secoes
  const xt = M + 54, largVal = (it) => Math.max(0, ...(it.valor || []).map((s) => largTexto(s, 10.5, true)));
  const medir = (it) => {
    const tit = quebrarTexto(it.titulo, 10, LARG - 80 - largVal(it) - 20);
    const nl = tit.length * 12.5 + (it.linhas || []).length * 12;
    return { tit, h: 14 + Math.max(nl, (it.valor || []).length * 13) + 16 };
  };
  let topo = null;
  const fecha = () => { if (topo !== null && topo - y > 1) ret(M, y, LARG, topo - y); topo = null; };
  const secoes = (R.secoes || []).filter((s) => s.itens.length);
  if (!secoes.length) txt(R.vazio || 'Nada para mostrar.', M, y - 10, 10, { cor: CINZA });
  for (const s of secoes) {
    if (y - 34 - medir(s.itens[0]).h < RODAPE) nova();
    topo = y;
    y -= 22;
    const largTot = s.total ? largTexto(s.total, 11, true) + 16 : 0;
    txt(corta(s.titulo, 12, LARG - 24 - largTot, true), M + 12, y, 12, { negrito: true });
    if (s.total) txt(s.total, M + LARG - 12, y, 11, { negrito: true, dir: true });
    y -= 8;
    s.itens.forEach((it, n) => {
      const { tit, h } = medir(it);
      if (y - h < RODAPE) { fecha(); nova(); topo = y; }
      const y0 = y - 14, sig = String(it.sig || '').slice(0, 3);
      pg.push({ t: 'circ', cx: M + 30, cy: y0 - 6, r: 13, cor: it.cor || '#475569' });
      const tamS = sig.length > 2 ? 7.5 : 9.5;
      txt(sig, M + 30 - largTexto(sig, tamS, true) / 2, y0 - 6 - tamS * 0.36, tamS, { negrito: true, cor: '#ffffff' });
      tit.forEach((l, i) => txt(l, xt, y0 - i * 12.5, 10, { cor: AZUL }));
      let yy = y0 - tit.length * 12.5;
      const maxL = LARG - 80 - largVal(it) - 10;
      for (const l of it.linhas || []) { txt(corta(l.s, 8.5, maxL), xt, yy, 8.5, { cor: l.cinza ? CINZA : PRETO }); yy -= 12; }
      if ((it.pilulas || []).length) { let xp = xt; for (const p of it.pilulas) xp += pilula(p, xp, yy - 1); } else yy += 4;
      (it.valor || []).forEach((v, i) => txt(v, M + LARG - 12, y0 - i * 13, 10.5, { negrito: true, dir: true, cor: it.valorCor || PRETO }));
      y = Math.min(yy, y0 - (it.valor || []).length * 13 + 4) - 10;
      if (n < s.itens.length - 1) lin(xt, y + 3, M + LARG - 12, y + 3, '#e3e6e6');
    });
    y -= 4;
    fecha();
    y -= 12;
  }
  if (R.totalFinal && secoes.length) {
    const vs = R.totalFinal.valores || [];
    if (y - 24 - vs.length * 14 < RODAPE) nova();
    lin(M, y, M + LARG, y, PRETO, 0.8);
    y -= 16;
    txt(R.totalFinal.rotulo, M, y, 11, { negrito: true });
    vs.forEach((s, i) => txt(s, M + LARG, y - i * 14, 11, { negrito: true, dir: true }));
  }
  paginas.forEach((p, i) => {
    pg = p;
    lin(M, M + 12, M + LARG, M + 12, '#e3e6e6');
    txt(corta(`Financeiro JR  ·  ${R.rodape || R.titulo}  ·  gerado em ${dataBR(R.geradoEm)}`, 8, LARG - 80), M, M, 8, { cor: CINZA });
    txt(`Página ${i + 1} de ${paginas.length}`, M + LARG, M, 8, { cor: CINZA, dir: true });
  });
  return paginas;
}
// Monta o arquivo PDF das paginas desenhadas. Texto em WinAnsi (cp1252), gravado em hexadecimal.
function pdfDeDesenho(paginas) {
  const CP = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
  const hex = (t) => '<' + [...t].map((c) => { const n = CP[c] ?? c.charCodeAt(0); return (n < 256 ? n : 63).toString(16).padStart(2, '0'); }).join('') + '>';
  const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
  const f = (n) => Number(n.toFixed(2));
  const op = (o) => {
    if (o.t === 'txt') return `BT /${o.negrito ? 'F2' : 'F1'} ${o.tam} Tf ${rgb(o.cor)} rg ${f(o.x)} ${f(o.y)} Td ${hex(o.s)} Tj ET`;
    if (o.t === 'lin') return `${rgb(o.cor)} RG ${o.esp} w ${f(o.x1)} ${f(o.y1)} m ${f(o.x2)} ${f(o.y2)} l S`;
    if (o.t === 'circ') {
      const { cx, cy, r } = o, k = r * 0.552;
      return `${rgb(o.cor)} rg ${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c ${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c f`;
    }
    const { x, y, w, h } = o, r = Math.min(o.raio, h / 2, w / 2), k = r * 0.552;
    const p = [`${f(x + r)} ${f(y)} m`, `${f(x + w - r)} ${f(y)} l`, `${f(x + w - r + k)} ${f(y)} ${f(x + w)} ${f(y + r - k)} ${f(x + w)} ${f(y + r)} c`, `${f(x + w)} ${f(y + h - r)} l`,
      `${f(x + w)} ${f(y + h - r + k)} ${f(x + w - r + k)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)} c`, `${f(x + r)} ${f(y + h)} l`, `${f(x + r - k)} ${f(y + h)} ${f(x)} ${f(y + h - r + k)} ${f(x)} ${f(y + h - r)} c`,
      `${f(x)} ${f(y + r)} l`, `${f(x)} ${f(y + r - k)} ${f(x + r - k)} ${f(y)} ${f(x + r)} ${f(y)} c h`].join(' ');
    return o.fundo ? `${rgb(o.fundo)} rg ${rgb(o.cor)} RG 0.6 w ${p} B` : `${rgb(o.cor)} RG 0.6 w ${p} S`;
  };
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const cat = add(''), pags = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = paginas.map((p) => {
    const corpo = p.map(op).join('\n');
    const c = add(`<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`);
    return add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
  objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  // Tudo e ASCII (o texto vai em hexadecimal), entao o tamanho em bytes e o numero de caracteres.
  let out = '%PDF-1.4\n';
  const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}

if (typeof module !== 'undefined') module.exports = { PARTES, MODS, saldoPrevisto, temAporte, calcular, porAno, financeiro,
  protegerSenha, confereSenha, gerarCodigo, limpaCodigo, hashSenha, cifrar, decifrar, b64, aleatorio,
  chaveSync, novoSal, cifrarComChave, decifrarComChave, canonico, assinatura, compararDados, ehClienteGoogle, googleValido, backupValido,
  A4, largTexto, quebrarTexto, relatorioA4, PILULA, COR_PDF, pdfDeDesenho };
