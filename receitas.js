// Receitas: o que dá para fazer com o que tem na despensa + lista de compras do casal (coleção "compras").
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { RECEITAS } from "./receitas-dados.js";
import { sabe, slug, semAcento, guardarNaDespensa, desenharReceitas as desenharDespensa } from "./despensa.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SETA = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
const FALTA_POUCO = 5;

let ctx = null, unsub = null, compras = new Map(), aba = "despensa", aberta = null;

const faltam = (r) => r.ing.filter((i) => !i.gosto && !sabe(i.d));
const grupos = () => {
  const l = RECEITAS.map((r) => ({ r, f: faltam(r) }));
  return {
    agora: l.filter((x) => x.f.length === 0),
    pouco: l.filter((x) => x.f.length > 0 && x.f.length <= FALTA_POUCO).sort((a, b) => a.f.length - b.f.length),
    muitas: l.filter((x) => x.f.length > FALTA_POUCO).sort((a, b) => a.f.length - b.f.length)
  };
};

export function iniciarReceitas(c) {
  ctx = c; pararReceitas();
  unsub = onSnapshot(query(collection(ctx.db, "compras")), (snap) => {
    compras = new Map(snap.docs.map((d) => [d.id, d.data()]));
    atualizar();
  }, () => ctx.aviso("Não consegui ler a lista de compras."));
}
export function pararReceitas() { if (unsub) { unsub(); unsub = null; } compras = new Map(); }
export const dadosReceitas = () => ({ compras: [...compras.entries()].map(([id, d]) => ({ id, ...d, em: undefined })) });

export function atualizar() { // chamado quando a despensa ou a lista mudam
  const g = grupos();
  ctx.resumo(g.agora.length ? `${g.agora.length} para fazer agora` : `${RECEITAS.length} ${RECEITAS.length === 1 ? "receita" : "receitas"}`);
  if (!$("p-receitas").hidden) desenharAba();
  if (!$("v-receita").hidden && aberta) desenharReceita();
}

function cartao(x, i) {
  const { r, f } = x;
  const sub = f.length === 0 ? "Tem tudo em casa" : f.length === 1 ? "Falta 1 ingrediente" : `Faltam ${f.length} ingredientes`;
  return `<button type="button" class="cartao ${i % 2 === 0 ? "y" : "k"}" data-rec="${r.id}">
    <span class="tx"><b>${esc(r.nome)}</b><small>${sub}</small></span><span class="ir">${SETA}</span></button>`;
}
function desenharReceitasAba() {
  const g = grupos();
  const bloco = (tit, lista) => lista.length ? `<h2 class="sec">${tit}</h2>` + lista.map(cartao).join("") : "";
  const html = bloco("Pode fazer agora", g.agora) + bloco("Falta pouco", g.pouco) + bloco("Faltam várias coisas", g.muitas);
  $("r-rec").innerHTML = html || `<p class="nota">Nenhuma receita cadastrada ainda.</p>`;
}
function desenharCompras() {
  const itens = [...compras.entries()].map(([id, d]) => ({ id, ...d })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  $("r-compras-lista").innerHTML = itens.map((i) =>
    `<button type="button" class="ing compra" data-id="${esc(i.id)}" data-n="${esc(i.nome)}">${esc(i.nome)}${i.receita ? `<small> · ${esc(i.receita)}</small>` : ""}</button>`).join("")
    || `<p class="nota">A lista está vazia. Em uma receita, toque em “Adicionar o que falta à lista”.</p>`;
  $("r-compras-sub").textContent = itens.length ? "Toque no que já comprou: vai para a Despensa." : "";
}
function desenharAba() {
  $("r-despensa").hidden = aba !== "despensa";
  $("r-rec").hidden = aba !== "receitas";
  $("r-compras").hidden = aba !== "compras";
  document.querySelectorAll("#r-abas .chip").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  $("r-nota").textContent = aba === "despensa" ? "Marque o que vocês têm em casa. Sal, água, óleo e açúcar já contam como sempre em casa." : "";
  $("r-nota").hidden = aba !== "despensa";
  if (aba === "despensa") desenharDespensa();
  if (aba === "receitas") desenharReceitasAba();
  if (aba === "compras") desenharCompras();
}
export function abrirReceitas() { desenharAba(); }

function desenharReceita() {
  const r = RECEITAS.find((x) => x.id === aberta); if (!r) return;
  const f = faltam(r);
  $("rc-nome").textContent = r.nome;
  $("rc-fonte").textContent = r.fonte;
  $("rc-estado").textContent = f.length === 0 ? "Tem tudo em casa" : f.length === 1 ? "Falta 1 ingrediente" : `Faltam ${f.length} ingredientes`;
  $("rc-ing").innerHTML = r.ing.map((i) => {
    const tem = i.gosto ? null : sabe(i.d);
    return `<div class="linha-ing ${tem === false ? "falta" : ""}"><span class="mk-i">${tem === false ? "✕" : tem ? "✓" : "•"}</span><span class="tx"><b>${esc(i.n)}</b><small>${esc(i.q)}${i.gosto ? " · opcional" : ""}</small></span></div>`;
  }).join("");
  $("rc-passos").innerHTML = r.passos.length
    ? `<h2 class="sec">Modo de preparo</h2><ol class="passos">${r.passos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>`
    : `<h2 class="sec">Modo de preparo</h2><p class="nota">O modo de preparo está no post original.</p>`;
  $("rc-post").href = r.link; $("rc-post").hidden = !r.link;
  const jaNaLista = f.filter((i) => compras.has(slug(i.d))).length;
  $("rc-comprar").hidden = f.length === 0;
  $("rc-comprar").textContent = jaNaLista === f.length && f.length ? "Já está tudo na lista de compras" : "Adicionar o que falta à lista";
}

export function ligarTelasReceitas() {
  $("r-abas").addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    aba = b.dataset.aba; desenharAba();
  });
  $("r-rec").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rec]"); if (!b) return;
    aberta = b.dataset.rec; desenharReceita(); ctx.mostrar("receita");
  });
  $("rc-comprar").addEventListener("click", async () => {
    const r = RECEITAS.find((x) => x.id === aberta); if (!r) return;
    const eu = (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;
    const novos = faltam(r).filter((i) => !compras.has(slug(i.d)));
    try {
      await Promise.all(novos.map((i) => setDoc(doc(ctx.db, "compras", slug(i.d)), { nome: i.d, receita: r.nome, por: eu, em: serverTimestamp() })));
      ctx.aviso(novos.length ? "Adicionei à lista de compras." : "Já estava tudo na lista.");
    } catch { ctx.aviso("Não consegui salvar. Confira a internet."); }
  });
  $("r-compras-lista").addEventListener("click", async (e) => {
    const b = e.target.closest(".compra"); if (!b) return;
    try { await guardarNaDespensa(b.dataset.n); await deleteDoc(doc(ctx.db, "compras", b.dataset.id)); ctx.aviso("Guardei na Despensa."); }
    catch { ctx.aviso("Não consegui salvar. Confira a internet."); }
  });
  $("r-compras-add").addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = $("r-compras-txt").value.trim().replace(/\s+/g, " "); if (!t) return;
    const nome = t.charAt(0).toUpperCase() + t.slice(1);
    const eu = (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;
    $("r-compras-txt").value = "";
    try { await setDoc(doc(ctx.db, "compras", slug(nome)), { nome, por: eu, em: serverTimestamp() }); }
    catch { ctx.aviso("Não consegui salvar. Confira a internet."); }
  });
}
