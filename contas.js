// Divisor de contas do casal (Firestore: coleções "gastos" e "acertos").
// Valores sempre em centavos (número inteiro). "A" = Anderson, "N" = Nicole (iniciais de PESSOAS).
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { htmlCofrinhos, abrirMeta, abrirFormMeta } from "./cofrinhos.js";

const $ = (id) => document.getElementById(id);
const CATEGORIAS = ["Mercado", "Casa", "Comida fora", "Lazer", "Transporte", "Saúde", "Viagem", "Outros"];
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const dataBR = (iso) => { const [y, m, d] = (iso || "").split("-").map(Number); if (!y) return ""; return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", ""); };
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now());

import { iniciarPagar, pararPagar, htmlPagar, abrirConta, abrirFormConta, ligarTelasPagar, dadosPagar } from "./pagar.js";
import { htmlResumo, mesISO, moverMes } from "./resumo.js";

let mes = mesISO(new Date());
let ctx = null, gastos = [], acertos = [], unsubG = null, unsubA = null;
let aba = "aberto";
let edicao = null; // { id, nova }
let quemPagou = "A", divisao = "meio";

const nome = (l) => (Object.values(ctx.pessoas).find((p) => p.inicial === l) || { nome: "?" }).nome;
const euLetra = () => (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;
const outro = (l) => (l === "A" ? "N" : "A");

/* ---------- saldo ---------- */
const abertos = () => gastos.filter((g) => !g.acertoId);
const parciais = () => acertos.filter((a) => a.tipo === "parcial" && !a.fechadoPor);
function saldo() { // positivo: Nicole deve ao Anderson; negativo: Anderson deve à Nicole
  let net = 0;
  for (const p of parciais()) net += p.devedor === "N" ? -p.valor : p.valor; // quem devia pagou uma parte
  for (const g of abertos()) {
    if (g.pagoPor === "A") net += g.partes?.N || 0;
    else net -= g.partes?.A || 0;
  }
  return net;
}
function textoSaldo(net) {
  if (net === 0) return { titulo: "Tudo certo", sub: "Ninguém deve nada a ninguém." };
  const deve = net > 0 ? "N" : "A", recebe = outro(deve);
  return { titulo: brl(Math.abs(net)), sub: `${nome(deve)} deve a ${nome(recebe)}` };
}

// Recalcula o registro de um acerto depois de editar, restaurar ou apagar algo dentro dele.
// "troca": { id, novo } — gasto que mudou (novo = dados novos, ou null se foi apagado/restaurado); "parcialFora": id de pagamento parcial que saiu.
function dadosAcerto(acertoId, troca, parcialFora) {
  let net = 0, qtd = 0;
  for (const g of gastos.filter((x) => x.acertoId === acertoId)) {
    const u = troca && troca.id === g.id ? troca.novo : g;
    if (!u) continue;
    qtd++; net += u.pagoPor === "A" ? (u.partes?.N || 0) : -(u.partes?.A || 0);
  }
  for (const p of acertos.filter((x) => x.fechadoPor === acertoId && x.id !== parcialFora)) net += p.devedor === "N" ? -p.valor : p.valor;
  const resta = qtd + acertos.filter((x) => x.fechadoPor === acertoId && x.id !== parcialFora).length;
  return { vazio: resta === 0, dados: { valor: Math.abs(net), devedor: net === 0 ? "" : (net > 0 ? "N" : "A"), qtd } };
}
function gravarAcerto(lote, acertoId, troca, parcialFora) {
  const r = dadosAcerto(acertoId, troca, parcialFora);
  if (r.vazio) lote.delete(doc(ctx.db, "acertos", acertoId)); else lote.update(doc(ctx.db, "acertos", acertoId), r.dados);
}

/* ---------- banco em tempo real ---------- */
export function iniciarContas(c) {
  ctx = c; pararContas();
  iniciarPagar(c, { gastos: () => gastos, novoPagamento: (cp) => abrirForm(null, cp), editarGasto: (id) => abrirForm(id), redesenhar: () => desenharContas() });
  unsubG = onSnapshot(query(collection(ctx.db, "gastos")), (snap) => {
    gastos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    desenharContas();
    const t = textoSaldo(saldo()); ctx.resumo(saldo() === 0 ? t.titulo : `${t.sub} ${t.titulo}`);
  }, () => ctx.aviso("Não consegui carregar as contas."));
  unsubA = onSnapshot(query(collection(ctx.db, "acertos")), (snap) => {
    acertos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    desenharContas();
  });
}
export function pararContas() { pararPagar(); unsubG?.(); unsubA?.(); unsubG = unsubA = null; gastos = []; acertos = []; }

/* ---------- tela de contas ---------- */
function linhaGasto(g, clicavel) {
  const quem = nome(g.pagoPor);
  const parte = g.partes || {};
  const detalhe = g.pagoPor === "A" ? parte.N : parte.A;
  const sub = [g.categoria, dataBR(g.data)].filter(Boolean).join(" · ");
  return `<button type="button" class="gr" ${clicavel ? `data-id="${g.id}"` : "disabled"}>
    <span class="quem">${esc(g.pagoPor)}</span>
    <span class="tx"><b>${esc(g.descricao)}</b><small>${esc(sub ? sub + " · " : "")}${esc(quem)} pagou</small></span>
    <span class="vl"><b>${brl(g.valor)}</b><small>${detalhe ? `${esc(nome(outro(g.pagoPor)))} deve ${brl(detalhe)}` : "sem divisão"}</small></span></button>`;
}
function linhaParcial(p, clicavel, fechado) {
  const quando = new Date(ms(p.criadoEm)).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
  return `<button type="button" class="gr" ${clicavel ? (fechado ? `data-parcial-fechado="${p.id}"` : `data-parcial="${p.id}"`) : "disabled"}>
    <span class="quem ret">↓</span>
    <span class="tx"><b>${esc(nome(p.devedor))} pagou parte</b><small>${esc(quando)} · a ${esc(nome(outro(p.devedor)))}</small></span>
    <span class="vl"><b>${brl(p.valor)}</b></span></button>`;
}
const porData = (a, b) => (b.data || "").localeCompare(a.data || "") || ms(b.criadoEm) - ms(a.criadoEm);

export function desenharContas() {
  if (!ctx || !$("p-contas")) return;
  const net = saldo(), t = textoSaldo(net), ab = abertos().sort(porData);
  $("c-saldo-valor").textContent = t.titulo;
  $("c-saldo-sub").textContent = t.sub;
  $("c-acertar").disabled = ab.length === 0 && parciais().length === 0;
  $("c-acertar").hidden = ["cofrinhos", "pagar", "resumo"].includes(aba);
  document.querySelectorAll("#c-abas button").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  const el = $("c-lista");
  if (aba === "cofrinhos") {
    el.innerHTML = htmlCofrinhos();
  } else if (aba === "pagar") {
    el.innerHTML = htmlPagar();
  } else if (aba === "resumo") {
    el.innerHTML = htmlResumo({ gastos, acertos, mes, nome, saldoTxt: net === 0 ? "Tudo certo" : `${t.sub} ${t.titulo}` });
  } else if (aba === "aberto") {
    const pp = parciais().sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
    el.innerHTML = (pp.length ? `<h3 class="rot">Pagamentos já feitos</h3><div class="glista">${pp.map((p) => linhaParcial(p, true)).join("")}</div><h3 class="rot">Gastos em aberto</h3>` : "")
      + (ab.length ? `<div class="glista">${ab.map((g) => linhaGasto(g, true)).join("")}</div>`
      : `<p class="vazio">Nenhum gasto em aberto. Toque no + para lançar o primeiro.</p>`);
  } else {
    const grupos = acertos.filter((a) => a.tipo !== "parcial").sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
    el.innerHTML = grupos.length ? grupos.map((a) => {
      const gs = gastos.filter((g) => g.acertoId === a.id).sort(porData);
      const quando = new Date(ms(a.criadoEm)).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
      const res = a.valor ? `${nome(a.devedor)} pagou ${brl(a.valor)} a ${nome(outro(a.devedor))}` : "Sem diferença a pagar";
      return `<div class="rot-linha"><h3 class="rot">${esc(quando)} · ${esc(res)}</h3><button type="button" class="desf" data-desfazer="${a.id}">Desfazer acerto</button></div><div class="glista">${acertos.filter((p) => p.fechadoPor === a.id).map((p) => linhaParcial(p, true, true)).join("")}${gs.map((g) => linhaGasto(g, true)).join("")}</div>`;
    }).join("") : `<p class="vazio">Ainda não houve nenhum acerto.</p>`;
  }
  $("c-fab").hidden = aba === "acertados" || aba === "resumo";
}

let modoAcerto = "tudo", escolhidos = new Set();
const efeito = (g) => (g.pagoPor === "A" ? (g.partes?.N || 0) : -(g.partes?.A || 0)); // + Nicole deve; − Anderson deve
const netEscolhidos = () => abertos().filter((g) => escolhidos.has(g.id)).reduce((s, g) => s + efeito(g), 0);
function linhaEscolha(g) {
  const on = escolhidos.has(g.id), e = efeito(g);
  const sub = [g.categoria, dataBR(g.data)].filter(Boolean).join(" · ");
  const deve = e === 0 ? "sem divisão" : `${nome(e > 0 ? "N" : "A")} deve ${brl(Math.abs(e))}`;
  return `<button type="button" class="gr esc ${on ? "sel" : ""}" role="checkbox" aria-checked="${on}" data-esc="${g.id}">
    <span class="marca">${on ? "✓" : ""}</span>
    <span class="tx"><b>${esc(g.descricao)}</b><small>${esc(sub ? sub + " · " : "")}${esc(nome(g.pagoPor))} pagou ${brl(g.valor)}</small></span>
    <span class="vl"><small>${esc(deve)}</small></span></button>`;
}
function abrirAcerto() {
  const net = saldo(), t = textoSaldo(net);
  if (!abertos().length && !parciais().length) return;
  modoAcerto = "tudo"; escolhidos = new Set();
  $("a-situacao").textContent = net === 0 ? "Ninguém deve nada agora." : `${t.sub}: ${t.titulo}`;
  $("a-modo").hidden = false;
  $("a-valor").value = ""; $("a-erro").hidden = true;
  marcarAcerto(); ctx.mostrar("acerto");
}
function marcarAcerto() {
  const net = saldo();
  document.querySelectorAll("#a-modo button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.m === modoAcerto)));
  $("a-parte").hidden = modoAcerto !== "parte";
  $("a-escolher").hidden = modoAcerto !== "escolher";
  document.querySelector('#a-modo [data-m="parte"]').hidden = net === 0;
  if (modoAcerto === "escolher") $("a-lista").innerHTML = abertos().sort(porData).map(linhaEscolha).join("");
  $("a-ajuda").textContent = modoAcerto === "escolher"
    ? (escolhidos.size ? (netEscolhidos() === 0 ? `${escolhidos.size} gasto(s) marcado(s): um cobre o outro, ninguém paga nada. Eles vão para o histórico.`
        : `${escolhidos.size} gasto(s) marcado(s): ${nome(netEscolhidos() > 0 ? "N" : "A")} paga ${brl(Math.abs(netEscolhidos()))} a ${nome(netEscolhidos() > 0 ? "A" : "N")}. Os outros continuam em aberto.`) : "Toque nos gastos que querem quitar agora.")
    : modoAcerto === "tudo"
    ? (net === 0 ? `Vai arquivar ${abertos().length} gasto(s) no histórico.` : `${nome(net > 0 ? "N" : "A")} paga ${textoSaldo(net).titulo} a ${nome(net > 0 ? "A" : "N")} e os ${abertos().length} gasto(s) vão para o histórico.`)
    : `${nome(net > 0 ? "N" : "A")} paga só uma parte agora. Os gastos continuam em aberto e o saldo diminui.`;
  $("a-confirmar").textContent = modoAcerto === "tudo" ? "Acertar tudo" : modoAcerto === "escolher" ? "Quitar os marcados" : "Registrar pagamento";
}
async function confirmarAcerto() {
  const erro = (t) => { const e = $("a-erro"); e.textContent = t; e.hidden = false; };
  const net = saldo(), devedor = net > 0 ? "N" : "A";
  $("a-confirmar").disabled = true;
  try {
    if (modoAcerto === "parte") {
      const v = centavos($("a-valor").value);
      if (!Number.isFinite(v) || v <= 0) return erro("Escreva quanto foi pago. Exemplo: 50,00");
      if (v >= Math.abs(net)) return erro(`Esse valor é o total ou mais (${brl(Math.abs(net))}). Para pagar tudo, escolha “Tudo”.`);
      await setDoc(doc(collection(ctx.db, "acertos")), { tipo: "parcial", devedor, valor: v, fechadoPor: "", criadoEm: serverTimestamp(), por: ctx.usuario().email });
      ctx.aviso("Pagamento registrado."); ctx.voltar(); return;
    }
    if (modoAcerto === "escolher") {
      const sel = abertos().filter((g) => escolhidos.has(g.id));
      if (!sel.length) return erro("Marque pelo menos um gasto.");
      const n = netEscolhidos(), ref = doc(collection(ctx.db, "acertos")), lote = writeBatch(ctx.db);
      lote.set(ref, { tipo: "total", criadoEm: serverTimestamp(), por: ctx.usuario().email, valor: Math.abs(n), devedor: n === 0 ? "" : (n > 0 ? "N" : "A"), qtd: sel.length, escolhidos: true });
      sel.forEach((g) => lote.update(doc(ctx.db, "gastos", g.id), { acertoId: ref.id }));
      await lote.commit(); ctx.aviso("Gastos quitados."); ctx.voltar(); return;
    }
    const ab = abertos(), pp = parciais();
    const ref = doc(collection(ctx.db, "acertos"));
    const lote = writeBatch(ctx.db);
    lote.set(ref, { tipo: "total", criadoEm: serverTimestamp(), por: ctx.usuario().email, valor: Math.abs(net), devedor: net === 0 ? "" : devedor, qtd: ab.length });
    ab.forEach((g) => lote.update(doc(ctx.db, "gastos", g.id), { acertoId: ref.id }));
    pp.forEach((p) => lote.update(doc(ctx.db, "acertos", p.id), { fechadoPor: ref.id }));
    await lote.commit(); ctx.aviso("Contas acertadas."); ctx.voltar();
  } catch { erro("Não consegui agora. Confira a internet e tente de novo."); }
  finally { $("a-confirmar").disabled = false; }
}

/* ---------- formulário de gasto ---------- */
function centavos(txt) {
  const n = Number(String(txt).trim().replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
function lerPartes(valor) {
  if (divisao === "meio") { const metade = Math.floor(valor / 2), resto = valor - metade * 2; const p = { A: metade, N: metade }; p[quemPagou] += resto; return p; }
  if (divisao === "soA") return { A: valor, N: 0 };
  if (divisao === "soN") return { A: 0, N: valor };
  const a = centavos($("g-parteA").value);
  return { A: a, N: valor - a };
}
function marcarForm() {
  document.querySelectorAll("#g-quem button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.q === quemPagou)));
  document.querySelectorAll("#g-div button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.d === divisao)));
  $("g-outro").hidden = divisao !== "outro";
  const v = centavos($("g-valor").value);
  $("g-resumo").textContent = Number.isFinite(v) && v > 0 && (divisao !== "outro" || Number.isFinite(centavos($("g-parteA").value)))
    ? (() => { const p = lerPartes(v); return `Anderson: ${brl(p.A)} · Nicole: ${brl(p.N)}`; })() : "";
}
function abrirForm(id, conta) {
  const g = id ? gastos.find((x) => x.id === id) : null;
  edicao = { id: id || doc(collection(ctx.db, "gastos")).id, nova: !g, contaId: g?.contaId || conta?.id || "" };
  $("g-titulo").textContent = edicao.contaId ? (g ? "Editar pagamento" : "Novo pagamento") : (g ? "Editar gasto" : "Novo gasto");
  $("g-desc").value = g?.descricao || conta?.nome || "";
  $("g-valor").value = g ? (g.valor / 100).toFixed(2).replace(".", ",") : "";
  quemPagou = g?.pagoPor || euLetra();
  const p = g?.partes;
  divisao = !g ? "meio" : p.A === 0 ? "soN" : p.N === 0 ? "soA" : Math.abs(p.A - p.N) <= 1 ? "meio" : "outro";
  $("g-parteA").value = p ? (p.A / 100).toFixed(2).replace(".", ",") : "";
  $("g-cat").innerHTML = `<option value="">Sem categoria</option>` + CATEGORIAS.map((c) => `<option ${c === g?.categoria ? "selected" : ""}>${c}</option>`).join("");
  $("g-data").value = g?.data || hojeISO();
  $("g-apagar").hidden = !g; $("g-erro").hidden = true;
  $("g-restaurar").hidden = !g?.acertoId;
  marcarForm(); ctx.mostrar("gasto");
  if (!g) setTimeout(() => $("g-desc").focus(), 50);
}
async function salvarGasto() {
  const erro = (t) => { const e = $("g-erro"); e.textContent = t; e.hidden = false; };
  const descricao = $("g-desc").value.trim(), valor = centavos($("g-valor").value);
  if (!descricao) return erro("Escreva o que foi.");
  if (!Number.isFinite(valor) || valor <= 0) return erro("Escreva um valor maior que zero. Exemplo: 45,90");
  if (valor > 100000000) return erro("Esse valor está grande demais. Confira.");
  const partes = lerPartes(valor);
  if (!Number.isFinite(partes.A) || partes.A < 0 || partes.N < 0) return erro("A parte do Anderson precisa estar entre zero e o valor total.");
  const dados = { descricao, valor, pagoPor: quemPagou, partes, categoria: $("g-cat").value, data: $("g-data").value || hojeISO(), editadoEm: serverTimestamp() };
  $("g-salvar").disabled = true;
  try {
    const ref = doc(ctx.db, "gastos", edicao.id);
    if (edicao.nova) await setDoc(ref, { ...dados, criadoEm: serverTimestamp(), autor: ctx.usuario().email, acertoId: "", contaId: edicao.contaId });
    else {
      const g0 = gastos.find((x) => x.id === edicao.id);
      if (g0?.acertoId) { const lote = writeBatch(ctx.db); lote.update(ref, dados); gravarAcerto(lote, g0.acertoId, { id: g0.id, novo: { ...g0, ...dados } }); await lote.commit(); }
      else await updateDoc(ref, dados);
    }
    voltarDoForm();
  } catch { erro("Não consegui salvar agora. Confira a internet e tente de novo."); }
  finally { $("g-salvar").disabled = false; }
}

async function desfazerAcerto(id) {
  const a = acertos.find((x) => x.id === id); if (!a) return;
  const gs = gastos.filter((g) => g.acertoId === id), ps = acertos.filter((p) => p.fechadoPor === id);
  if (!confirm(`Desfazer este acerto? ${gs.length} gasto(s) e ${ps.length} pagamento(s) voltam para “Em aberto” e o saldo é recalculado.`)) return;
  try {
    const lote = writeBatch(ctx.db);
    gs.forEach((g) => lote.update(doc(ctx.db, "gastos", g.id), { acertoId: "" }));
    ps.forEach((p) => lote.update(doc(ctx.db, "acertos", p.id), { fechadoPor: "" }));
    lote.delete(doc(ctx.db, "acertos", id));
    await lote.commit(); ctx.aviso("Acerto desfeito."); aba = "aberto"; desenharContas();
  } catch { ctx.aviso("Não consegui agora. Tente de novo."); }
}
async function restaurarParcial(id) {
  const p = acertos.find((x) => x.id === id); if (!p) return;
  if (!confirm(`Voltar este pagamento de ${brl(p.valor)} para “Em aberto”? Para apagá-lo, toque nele lá.`)) return;
  try {
    const lote = writeBatch(ctx.db);
    lote.update(doc(ctx.db, "acertos", p.id), { fechadoPor: "" });
    gravarAcerto(lote, p.fechadoPor, null, p.id);
    await lote.commit(); ctx.aviso("Pagamento restaurado.");
  } catch { ctx.aviso("Não consegui agora. Tente de novo."); }
}
const voltarDoForm = () => (edicao?.contaId ? abrirConta(edicao.contaId) : ctx.voltar());

/* ---------- ligações ---------- */
export function ligarTelaContas() {
  ligarTelasPagar();
  $("c-fab").addEventListener("click", () => (aba === "cofrinhos" ? abrirFormMeta(null) : aba === "pagar" ? abrirFormConta(null) : abrirForm(null)));
  $("c-acertar").addEventListener("click", abrirAcerto);
  $("a-voltar").addEventListener("click", () => ctx.voltar());
  $("a-modo").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b) { modoAcerto = b.dataset.m; marcarAcerto(); } });
  $("a-confirmar").addEventListener("click", confirmarAcerto);
  $("a-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-esc]"); if (!b) return; const id = b.dataset.esc; escolhidos.has(id) ? escolhidos.delete(id) : escolhidos.add(id); marcarAcerto(); });
  $("c-abas").addEventListener("click", (e) => { const b = e.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; desenharContas(); } });
  $("c-lista").addEventListener("click", (e) => {
    const m = e.target.closest("[data-meta]"); if (m) { abrirMeta(m.dataset.meta); return; }
    const cp = e.target.closest("[data-conta]"); if (cp) { abrirConta(cp.dataset.conta); return; }
    const mm = e.target.closest("[data-mes]"); if (mm) { mes = moverMes(mes, Number(mm.dataset.mes)); desenharContas(); return; }
    const de = e.target.closest("[data-desfazer]");
    if (de) { desfazerAcerto(de.dataset.desfazer); return; }
    const pf = e.target.closest("[data-parcial-fechado]");
    if (pf) { restaurarParcial(pf.dataset.parcialFechado); return; }
    const pa = e.target.closest("[data-parcial]");
    if (pa) { const p = acertos.find((x) => x.id === pa.dataset.parcial); if (p && confirm(`Apagar este pagamento de ${brl(p.valor)}? O saldo volta a somar esse valor.`)) deleteDoc(doc(ctx.db, "acertos", p.id)); return; }
    const b = e.target.closest("[data-id]"); if (b) abrirForm(b.dataset.id);
  });
  $("g-voltar").addEventListener("click", voltarDoForm);
  $("g-salvar").addEventListener("click", salvarGasto);
  $("g-quem").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) { quemPagou = b.dataset.q; marcarForm(); } });
  $("g-div").addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) { divisao = b.dataset.d; marcarForm(); } });
  ["g-valor", "g-parteA"].forEach((id) => $(id).addEventListener("input", marcarForm));
  $("g-restaurar").addEventListener("click", async () => {
    const g0 = gastos.find((x) => x.id === edicao.id); if (!g0?.acertoId) return;
    if (!confirm("Voltar este gasto para “Em aberto”? Ele volta a contar no saldo.")) return;
    try {
      const lote = writeBatch(ctx.db);
      lote.update(doc(ctx.db, "gastos", g0.id), { acertoId: "" });
      gravarAcerto(lote, g0.acertoId, { id: g0.id, novo: null });
      await lote.commit(); ctx.aviso("Gasto restaurado."); voltarDoForm();
    } catch { ctx.aviso("Não consegui agora. Tente de novo."); }
  });
  $("g-apagar").addEventListener("click", async () => {
    if (!confirm("Apagar este gasto? Não dá para desfazer.")) return;
    const g0 = gastos.find((x) => x.id === edicao.id);
    if (g0?.acertoId) { const lote = writeBatch(ctx.db); lote.delete(doc(ctx.db, "gastos", g0.id)); gravarAcerto(lote, g0.acertoId, { id: g0.id, novo: null }); await lote.commit(); }
    else await deleteDoc(doc(ctx.db, "gastos", edicao.id));
    voltarDoForm();
  });
}

export const dadosContas = () => ({
  gastos: gastos.map((g) => ({ ...g, criadoEm: g.criadoEm?.toDate?.().toISOString?.() || null, editadoEm: g.editadoEm?.toDate?.().toISOString?.() || null })),
  ...dadosPagar(),
  acertos: acertos.map((a) => ({ ...a, criadoEm: a.criadoEm?.toDate?.().toISOString?.() || null }))
});
