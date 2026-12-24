// Contas a pagar: uma conta com valor total (ex.: sofá, viagem) e pagamentos livres.
// Cada pagamento é um gasto comum (coleção "gastos") com o campo contaId; assim ele entra no saldo e no acerto.
// Coleção própria: "contasPagar" (nome, total em centavos, obs). Pago e falta são calculados dos gastos.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now());
const dataBR = (iso) => { const [y, m, d] = (iso || "").split("-").map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "") : ""; };
const centavos = (txt) => { const n = Number(String(txt).trim().replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const reais = (c) => (c / 100).toFixed(2).replace(".", ",");

let ctx = null, acc = null, contas = [], unsub = null, aberta = null, fConta = null;
const nome = (l) => (Object.values(ctx.pessoas).find((p) => p.inicial === l) || { nome: "?" }).nome;

export function iniciarPagar(c, a) {
  ctx = c; acc = a; pararPagar();
  unsub = onSnapshot(query(collection(ctx.db, "contasPagar")), (snap) => {
    contas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    acc.redesenhar();
    if (aberta && !$("v-conta").hidden) { if (contas.some((x) => x.id === aberta)) desenharConta(); else ctx.voltar(); }
  });
}
export function pararPagar() { unsub?.(); unsub = null; contas = []; aberta = null; }
export function pagamentosDe(id) { return acc.gastos().filter((g) => g.contaId === id); }
function situacao(cp) {
  const pago = pagamentosDe(cp.id).reduce((s, g) => s + g.valor, 0);
  const falta = cp.total - pago;
  return { pago, falta, pct: cp.total > 0 ? Math.max(0, Math.min(100, Math.round((pago / cp.total) * 100))) : 0, quitada: falta <= 0 };
}
export function faltaTotal() { return contas.map((c) => situacao(c)).filter((s) => !s.quitada).reduce((t, s) => t + s.falta, 0); }

/* ---------- lista (aba "A pagar") ---------- */
function cartao(cp) {
  const s = situacao(cp);
  return `<button type="button" class="cof ${s.quitada ? "feito" : ""}" data-conta="${cp.id}">
    <span class="ic" style="background:#FDC913">🧾</span>
    <span class="tx"><b>${esc(cp.nome)}</b>
      <span class="prog"><i style="width:${s.pct}%;background:#FDC913"></i></span>
      <small>${s.quitada ? `Quitada · ${brl(cp.total)}` : `Pago ${brl(s.pago)} de ${brl(cp.total)}`}</small>
      ${s.quitada ? "" : `<small class="pz">Falta ${brl(s.falta)}</small>`}</span></button>`;
}
export function htmlPagar() {
  if (!contas.length) return `<p class="vazio">Nenhuma conta a pagar ainda. Toque no + para criar a primeira, como um sofá ou uma viagem. Depois é só lançar os pagamentos.</p>`;
  const por = (a, b) => ms(b.criadoEm) - ms(a.criadoEm);
  const and = contas.filter((c) => !situacao(c).quitada).sort(por), ok = contas.filter((c) => situacao(c).quitada).sort(por);
  return (and.length ? `<div class="glista">${and.map(cartao).join("")}</div>` : `<p class="vazio">Todas as contas estão quitadas.</p>`)
    + (ok.length ? `<h3 class="rot">Quitadas</h3><div class="glista">${ok.map(cartao).join("")}</div>` : "");
}

/* ---------- detalhe ---------- */
export function abrirConta(id) { aberta = id; desenharConta(); ctx.mostrar("conta"); }
function desenharConta() {
  const cp = contas.find((x) => x.id === aberta); if (!cp) return;
  const s = situacao(cp);
  $("q-nome").textContent = cp.nome;
  $("q-falta").textContent = s.quitada ? (s.falta < 0 ? `+${brl(-s.falta)}` : "Quitada") : brl(s.falta);
  $("q-rot").textContent = s.quitada ? (s.falta < 0 ? "Pago a mais" : "Nada mais a pagar") : "Falta pagar";
  $("q-sub").textContent = `Total ${brl(cp.total)} · já pago ${brl(s.pago)} · ${s.pct}%`;
  $("q-barra").style.width = s.pct + "%";
  $("q-obs").textContent = cp.obs || ""; $("q-obs").hidden = !cp.obs;
  const ps = pagamentosDe(cp.id).sort((a, b) => (b.data || "").localeCompare(a.data || "") || ms(b.criadoEm) - ms(a.criadoEm));
  $("q-hist").innerHTML = ps.length ? ps.map((g) => `<button type="button" class="gr" data-gid="${g.id}">
      <span class="quem">${esc(g.pagoPor)}</span>
      <span class="tx"><b>${esc(nome(g.pagoPor))} pagou</b><small>${esc(dataBR(g.data))} · ${g.acertoId ? "já acertado" : "em aberto"}</small></span>
      <span class="vl"><b>${brl(g.valor)}</b></span></button>`).join("")
    : `<p class="vazio">Nenhum pagamento ainda. Toque em “Lançar pagamento”.</p>`;
}

/* ---------- formulário da conta ---------- */
export function abrirFormConta(id) {
  const cp = id ? contas.find((x) => x.id === id) : null;
  fConta = { id: id || doc(collection(ctx.db, "contasPagar")).id, nova: !cp };
  $("z-titulo").textContent = cp ? "Editar conta" : "Nova conta a pagar";
  $("z-nome").value = cp?.nome || ""; $("z-total").value = cp ? reais(cp.total) : ""; $("z-obs").value = cp?.obs || "";
  $("z-apagar").hidden = !cp; $("z-erro").hidden = true;
  ctx.mostrar("contaform");
  if (!cp) setTimeout(() => $("z-nome").focus(), 50);
}
async function salvarConta() {
  const erro = (t) => { const e = $("z-erro"); e.textContent = t; e.hidden = false; };
  const n = $("z-nome").value.trim(), total = centavos($("z-total").value);
  if (!n) return erro("Dê um nome à conta. Exemplo: Sofá.");
  if (!Number.isFinite(total) || total <= 0) return erro("Escreva o valor total. Exemplo: 2500");
  if (total > 100000000000) return erro("Esse valor está grande demais. Confira.");
  const dados = { nome: n, total, obs: $("z-obs").value.trim().slice(0, 300) };
  $("z-salvar").disabled = true;
  try {
    const ref = doc(ctx.db, "contasPagar", fConta.id);
    if (fConta.nova) await setDoc(ref, { ...dados, criadoEm: serverTimestamp(), autor: ctx.usuario().email });
    else await updateDoc(ref, dados);
    abrirConta(fConta.id);
  } catch { erro("Não consegui salvar agora. Confira a internet e tente de novo."); }
  finally { $("z-salvar").disabled = false; }
}
async function apagarConta() {
  const cp = contas.find((x) => x.id === fConta.id); if (!cp) return;
  const ps = pagamentosDe(cp.id);
  if (!confirm(`Apagar a conta “${cp.nome}”?${ps.length ? ` Os ${ps.length} pagamento(s) já lançados continuam como gastos comuns.` : ""}`)) return;
  try {
    const lote = writeBatch(ctx.db);
    ps.forEach((g) => lote.update(doc(ctx.db, "gastos", g.id), { contaId: "" }));
    lote.delete(doc(ctx.db, "contasPagar", cp.id));
    await lote.commit(); aberta = null; ctx.voltar();
  } catch { ctx.aviso("Não consegui apagar agora."); }
}

/* ---------- ligações ---------- */
export function ligarTelasPagar() {
  $("q-voltar").addEventListener("click", () => ctx.voltar());
  $("q-editar").addEventListener("click", () => abrirFormConta(aberta));
  $("q-lancar").addEventListener("click", () => { const cp = contas.find((x) => x.id === aberta); if (cp) acc.novoPagamento(cp); });
  $("q-hist").addEventListener("click", (e) => { const b = e.target.closest("[data-gid]"); if (b) acc.editarGasto(b.dataset.gid); });
  $("z-voltar").addEventListener("click", () => (fConta.nova ? ctx.voltar() : abrirConta(fConta.id)));
  $("z-salvar").addEventListener("click", salvarConta);
  $("z-apagar").addEventListener("click", apagarConta);
}
export const dadosPagar = () => ({ contasPagar: contas.map((c) => ({ ...c, criadoEm: c.criadoEm?.toDate?.().toISOString?.() || null })) });
