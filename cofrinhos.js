// Cofrinhos: dinheiro que o casal junta para um objetivo (viagem, reserva…).
// O app só acompanha os valores; não guarda dinheiro de verdade.
// Coleções: "metas" (o cofrinho) e "movimentos" (cada valor guardado ou retirado). Valores em centavos.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const COR = { amarelo: "#FDC913", coral: "#FF8A6B", azul: "#7CB8FF", verde: "#86D69B", lilas: "#C7A8FF" };
const ICONES = ["🐷", "✈️", "🏖️", "🏍️", "🏠", "🚗", "🎁", "💍", "🎓", "⭐"];
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const isoData = (iso) => { const [y, m, d] = (iso || "").split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };
const dataBR = (iso, ano) => { const d = isoData(iso); return d ? d.toLocaleDateString("pt-BR", ano ? { day: "2-digit", month: "short", year: "numeric" } : { day: "2-digit", month: "short" }).replace(/\./g, "") : ""; };
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now());
const centavos = (txt) => { const n = Number(String(txt).trim().replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const reais = (c) => (c / 100).toFixed(2).replace(".", ",");

let ctx = null, metas = [], movs = [], unsubM = null, unsubV = null;
let aberta = null;                 // id do cofrinho aberto
let fMeta = null, fCor = "amarelo", fIcone = "🐷";   // formulário do cofrinho
let fMov = { tipo: "guardar", por: "A" };            // formulário de valor

const nome = (l) => (Object.values(ctx.pessoas).find((p) => p.inicial === l) || { nome: "?" }).nome;
const euLetra = () => (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;

/* ---------- cálculos ---------- */
function resumo(m) {
  const mv = movs.filter((x) => x.metaId === m.id);
  const guardado = { A: 0, N: 0 }; let retirado = 0, rendimento = 0;
  for (const x of mv) { if (x.tipo === "guardar") guardado[x.por] = (guardado[x.por] || 0) + x.valor; else if (x.tipo === "rendimento") rendimento += x.valor; else retirado += x.valor; }
  const total = guardado.A + guardado.N + rendimento - retirado;
  const pct = m.alvo > 0 ? Math.max(0, Math.min(100, Math.round(total / m.alvo * 100))) : 0;
  const falta = Math.max(0, m.alvo - total);
  let prazoTxt = "";
  if (total >= m.alvo) prazoTxt = "Meta batida! 🎉";
  else if (m.prazo) {
    const d = isoData(m.prazo), hoje = isoData(hojeISO());
    if (d < hoje) prazoTxt = `Prazo venceu em ${dataBR(m.prazo, true)}`;
    else {
      const meses = Math.max(1, Math.ceil((d - hoje) / (30.44 * 864e5)));
      prazoTxt = `Até ${dataBR(m.prazo, true)}: guardar ${brl(Math.ceil(falta / meses))} por mês`;
    }
  }
  return { mv, guardado, retirado, rendimento, total, pct, falta, prazoTxt };
}

/* ---------- ouvir o banco ---------- */
export function iniciarCofrinhos(c) {
  ctx = c; pararCofrinhos();
  unsubM = onSnapshot(query(collection(ctx.db, "metas")), (s) => { metas = s.docs.map((d) => ({ id: d.id, ...d.data() })); mudou(); }, () => ctx.aviso("Não consegui carregar os cofrinhos."));
  unsubV = onSnapshot(query(collection(ctx.db, "movimentos")), (s) => { movs = s.docs.map((d) => ({ id: d.id, ...d.data() })); mudou(); });
}
export function pararCofrinhos() { unsubM?.(); unsubV?.(); unsubM = unsubV = null; metas = []; movs = []; aberta = null; }
function mudou() {
  ctx.redesenhar();
  if (aberta && !$("v-meta").hidden) { if (metas.some((m) => m.id === aberta)) desenharMeta(); else ctx.voltar(); }
}

/* ---------- lista (aba "Cofrinhos" em Contas) ---------- */
function cartao(m) {
  const r = resumo(m), cor = COR[m.cor] || COR.amarelo;
  return `<button type="button" class="cof ${m.concluida ? "feito" : ""}" data-meta="${m.id}">
    <span class="ic" style="background:${cor}">${esc(m.icone || "🐷")}</span>
    <span class="tx"><b>${esc(m.nome)}</b>
      <span class="prog"><i style="width:${r.pct}%;background:${cor}"></i></span>
      <small>${brl(Math.max(0, r.total))} de ${brl(m.alvo)} · ${r.pct}%</small>
      ${r.prazoTxt && !m.concluida ? `<small class="pz">${esc(r.prazoTxt)}</small>` : ""}</span></button>`;
}
export function htmlCofrinhos() {
  if (!metas.length) return `<p class="vazio">Nenhum cofrinho ainda. Toque no + para criar o primeiro, como uma viagem.</p>`;
  const andamento = metas.filter((m) => !m.concluida).sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
  const prontos = metas.filter((m) => m.concluida).sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
  return (andamento.length ? `<div class="glista">${andamento.map(cartao).join("")}</div>` : `<p class="vazio">Todos os cofrinhos foram concluídos.</p>`)
    + (prontos.length ? `<h3 class="rot">Concluídos</h3><div class="glista">${prontos.map(cartao).join("")}</div>` : "");
}

/* ---------- detalhe do cofrinho ---------- */
export function abrirMeta(id) { aberta = id; desenharMeta(); ctx.mostrar("meta"); }
function desenharMeta() {
  const m = metas.find((x) => x.id === aberta); if (!m) return;
  const r = resumo(m), cor = COR[m.cor] || COR.amarelo;
  $("m-nome").textContent = `${m.icone || "🐷"} ${m.nome}`;
  $("m-total").textContent = brl(Math.max(0, r.total));
  $("m-sub").textContent = `de ${brl(m.alvo)} · ${r.pct}%`;
  $("m-barra").style.width = r.pct + "%"; $("m-barra").style.background = cor;
  $("m-prazo").textContent = r.total >= m.alvo ? "Meta batida! 🎉" : [r.prazoTxt, `Faltam ${brl(r.falta)}`].filter(Boolean).join(" · ");
  $("m-obs").textContent = m.obs || ""; $("m-obs").hidden = !m.obs;
  $("m-quem").innerHTML = ["A", "N"].map((l) => `<div class="linha"><span class="quem">${l}</span><span class="tx"><b>${esc(nome(l))} guardou</b></span><b>${brl(r.guardado[l] || 0)}</b></div>`).join("")
    + (r.rendimento ? `<div class="linha"><span class="quem rend">%</span><span class="tx"><b>Rendimentos</b></span><b>${brl(r.rendimento)}</b></div>` : "")
    + (r.retirado ? `<div class="linha"><span class="quem ret">−</span><span class="tx"><b>Retirado</b></span><b>${brl(r.retirado)}</b></div>` : "");
  $("m-concluir").textContent = m.concluida ? "Reabrir cofrinho" : "Marcar como concluído";
  const hist = r.mv.sort((a, b) => (b.data || "").localeCompare(a.data || "") || ms(b.criadoEm) - ms(a.criadoEm));
  $("m-hist").innerHTML = hist.length ? hist.map((x) => `<button type="button" class="mv" data-mv="${x.id}">
      <span class="seta ${x.tipo}">${x.tipo === "guardar" ? "↑" : x.tipo === "rendimento" ? "%" : "↓"}</span>
      <span class="tx"><b>${x.tipo === "rendimento" ? "Rendimento" : (x.tipo === "guardar" ? "Guardou" : "Retirou") + " · " + esc(nome(x.por))}</b><small>${esc(dataBR(x.data, true))}${x.motivo ? " · " + esc(x.motivo) : ""}</small></span>
      <b class="${x.tipo}">${x.tipo === "retirar" ? "−" : "+"}${brl(x.valor)}</b></button>`).join("")
    : `<p class="vazio">Ainda sem movimentos. Toque em “Guardar” para o primeiro.</p>`;
}

/* ---------- formulário do cofrinho ---------- */
export function abrirFormMeta(id) {
  const m = id ? metas.find((x) => x.id === id) : null;
  fMeta = { id: id || doc(collection(ctx.db, "metas")).id, nova: !m };
  $("f-titulo").textContent = m ? "Editar cofrinho" : "Novo cofrinho";
  $("f-nome").value = m?.nome || ""; $("f-alvo").value = m ? reais(m.alvo) : "";
  $("f-prazo").value = m?.prazo || ""; $("f-obs").value = m?.obs || "";
  fCor = m?.cor || "amarelo"; fIcone = m?.icone || "🐷";
  $("f-apagar").hidden = !m; $("f-erro").hidden = true; marcarFormMeta();
  ctx.mostrar("metaform");
  if (!m) setTimeout(() => $("f-nome").focus(), 50);
}
function marcarFormMeta() {
  $("f-cores").innerHTML = Object.entries(COR).map(([k, v]) => `<button type="button" class="bola ${k === fCor ? "on" : ""}" data-cor="${k}" aria-label="${k}" style="background:${v}"></button>`).join("");
  $("f-icones").innerHTML = ICONES.map((i) => `<button type="button" class="ico ${i === fIcone ? "on" : ""}" data-ico="${i}" aria-label="Ícone ${i}">${i}</button>`).join("");
}
async function salvarMeta() {
  const erro = (t) => { const e = $("f-erro"); e.textContent = t; e.hidden = false; };
  const nomeM = $("f-nome").value.trim(), alvo = centavos($("f-alvo").value);
  if (!nomeM) return erro("Dê um nome ao cofrinho. Exemplo: Viagem.");
  if (!Number.isFinite(alvo) || alvo <= 0) return erro("Escreva quanto querem juntar. Exemplo: 8000");
  if (alvo > 100000000000) return erro("Esse valor está grande demais. Confira.");
  const dados = { nome: nomeM, alvo, prazo: $("f-prazo").value || "", cor: fCor, icone: fIcone, obs: $("f-obs").value.trim().slice(0, 300) };
  $("f-salvar").disabled = true;
  try {
    const ref = doc(ctx.db, "metas", fMeta.id);
    if (fMeta.nova) { await setDoc(ref, { ...dados, concluida: false, criadoEm: serverTimestamp(), autor: ctx.usuario().email }); ctx.voltar(); }
    else { await updateDoc(ref, dados); abrirMeta(fMeta.id); }
  } catch { erro("Não consegui salvar agora. Confira a internet e tente de novo."); }
  finally { $("f-salvar").disabled = false; }
}
async function apagarMeta() {
  const m = metas.find((x) => x.id === fMeta.id); if (!m) return;
  const n = movs.filter((x) => x.metaId === m.id).length;
  if (!confirm(`Apagar o cofrinho “${m.nome}” e seus ${n} movimento(s)? Não dá para desfazer.`)) return;
  const lote = writeBatch(ctx.db);
  movs.filter((x) => x.metaId === m.id).forEach((x) => lote.delete(doc(ctx.db, "movimentos", x.id)));
  lote.delete(doc(ctx.db, "metas", m.id));
  aberta = null; await lote.commit(); ctx.voltar();
}

/* ---------- formulário de valor (guardar / retirar) ---------- */
function abrirMov(tipo) {
  fMov = { tipo, por: euLetra() };
  $("v-titulo2").textContent = tipo === "guardar" ? "Guardar dinheiro" : tipo === "rendimento" ? "Lançar rendimento" : "Retirar dinheiro";
  $("v-quem-bloco").hidden = tipo === "rendimento";
  $("v-valor-rot").textContent = tipo === "rendimento" ? "Quanto rendeu (R$)" : "Quanto (R$)";
  $("v-valor").value = ""; $("v-data").value = hojeISO(); $("v-motivo").value = "";
  $("v-motivo-rot").textContent = tipo === "retirar" ? "Motivo da retirada" : "Observação (opcional)";
  $("v-motivo").placeholder = tipo === "rendimento" ? "Ex.: Rendimento de dezembro" : "";
  $("v-erro").hidden = true; marcarMov(); ctx.mostrar("mov");
  setTimeout(() => $("v-valor").focus(), 50);
}
function marcarMov() {
  document.querySelectorAll("#v-quem button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.q === fMov.por)));
}
async function salvarMov() {
  const erro = (t) => { const e = $("v-erro"); e.textContent = t; e.hidden = false; };
  const valor = centavos($("v-valor").value), motivo = $("v-motivo").value.trim();
  if (!Number.isFinite(valor) || valor <= 0) return erro("Escreva um valor maior que zero. Exemplo: 250,00");
  if (valor > 100000000000) return erro("Esse valor está grande demais. Confira.");
  const m = metas.find((x) => x.id === aberta);
  if (fMov.tipo === "retirar") {
    if (!motivo) return erro("Escreva o motivo da retirada.");
    if (valor > Math.max(0, resumo(m).total)) return erro("Não dá para retirar mais do que o que está guardado.");
  }
  $("v-salvar").disabled = true;
  try {
    await setDoc(doc(collection(ctx.db, "movimentos")), {
      metaId: aberta, tipo: fMov.tipo, por: fMov.tipo === "rendimento" ? "" : fMov.por, valor, data: $("v-data").value || hojeISO(), motivo: motivo.slice(0, 120),
      criadoEm: serverTimestamp(), autor: ctx.usuario().email
    });
    desenharMeta(); ctx.mostrar("meta");
  } catch { erro("Não consegui salvar agora. Confira a internet e tente de novo."); }
  finally { $("v-salvar").disabled = false; }
}

/* ---------- ligações ---------- */
export function ligarTelasCofrinhos() {
  $("m-voltar").addEventListener("click", () => { aberta = null; ctx.voltar(); });
  $("m-guardar").addEventListener("click", () => abrirMov("guardar"));
  $("m-retirar").addEventListener("click", () => abrirMov("retirar"));
  $("m-rendimento").addEventListener("click", () => abrirMov("rendimento"));
  $("m-editar").addEventListener("click", () => abrirFormMeta(aberta));
  $("m-concluir").addEventListener("click", async () => {
    const m = metas.find((x) => x.id === aberta);
    await updateDoc(doc(ctx.db, "metas", aberta), { concluida: !m.concluida });
    ctx.aviso(m.concluida ? "Cofrinho reaberto." : "Cofrinho concluído.");
  });
  $("m-hist").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-mv]"); if (!b) return;
    const x = movs.find((v) => v.id === b.dataset.mv);
    if (x && confirm(`Apagar este movimento de ${brl(x.valor)}? Não dá para desfazer.`)) await deleteDoc(doc(ctx.db, "movimentos", x.id));
  });
  $("f-voltar").addEventListener("click", () => (fMeta.nova ? ctx.voltar() : abrirMeta(fMeta.id)));
  $("f-salvar").addEventListener("click", salvarMeta);
  $("f-apagar").addEventListener("click", apagarMeta);
  $("f-cores").addEventListener("click", (e) => { const b = e.target.closest("[data-cor]"); if (b) { fCor = b.dataset.cor; marcarFormMeta(); } });
  $("f-icones").addEventListener("click", (e) => { const b = e.target.closest("[data-ico]"); if (b) { fIcone = b.dataset.ico; marcarFormMeta(); } });
  $("v-voltar").addEventListener("click", () => ctx.mostrar("meta"));
  $("v-salvar").addEventListener("click", salvarMov);
  $("v-quem").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) { fMov.por = b.dataset.q; marcarMov(); } });
}

export const dadosCofrinhos = () => ({
  cofrinhos: metas.map((m) => ({ ...m, criadoEm: m.criadoEm?.toDate?.().toISOString?.() || null })),
  movimentos: movs.map((x) => ({ ...x, criadoEm: x.criadoEm?.toDate?.().toISOString?.() || null }))
});
