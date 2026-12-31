// Despensa: o que o casal tem em casa. Lista fixa por categoria (escrita pelo Eduardo) + ingredientes extras do casal.
// Coleção "despensa": um documento por ingrediente { nome, cat, tem, custom?, por, em }. Sal, água, óleo e açúcar são sempre considerados em casa.
import { collection, doc, onSnapshot, setDoc, query, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
export const semAcento = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const SEMPRE = ["Sal", "Água", "Óleo", "Açúcar"];
const ic = (d) => `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const CATEGORIAS = [
  { id: "horti", nome: "Hortifruti", icone: ic('<path d="M7 9c-3 3-3 8 0 11 3 2 7-2 9-6-2-3-6-6-9-5z"/><path d="M14 8c1-2 1-4 1-5"/><path d="M14 8c2-1 4-1 6-1"/>'),
    itens: ["Cebola", "Alho", "Tomate", "Batata", "Cenoura", "Limão", "Alface", "Banana", "Abobrinha", "Alho-poró", "Pimentão", "Brócolis", "Couve", "Milho", "Mandioca", "Abóbora", "Maçã", "Laranja", "Cheiro-verde"] },
  { id: "carnes", nome: "Carnes e ovos", icone: ic('<path d="M15 3c4 0 6 3 6 6s-3 6-6 6l-3-1-5 5a2.5 2.5 0 1 1-3-3l5-5-1-3c0-3 3-5 7-5z"/>'),
    itens: ["Ovos", "Frango", "Carne moída", "Bacon", "Linguiça", "Bife", "Presunto", "Peixe", "Camarão", "Salsicha"] },
  { id: "lat", nome: "Laticínios", icone: ic('<path d="M8 3h8l1 4v13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7z"/><path d="M7 7h10"/><path d="M7 13h10"/>'),
    itens: ["Leite", "Manteiga", "Queijo mussarela", "Creme de leite", "Requeijão", "Iogurte", "Leite condensado", "Queijo ralado", "Queijo minas"] },
  { id: "merc", nome: "Mercearia", icone: ic('<path d="M12 21V8"/><path d="M12 11c-3 0-4-2-4-4 3 0 4 2 4 4z"/><path d="M12 11c3 0 4-2 4-4-3 0-4 2-4 4z"/><path d="M12 16c-3 0-4-2-4-4 3 0 4 2 4 4z"/><path d="M12 16c3 0 4-2 4-4-3 0-4 2-4 4z"/><path d="M12 8c-1-2-1-4 0-5 1 1 1 3 0 5z"/>'),
    itens: ["Arroz", "Feijão", "Macarrão", "Farinha de trigo", "Molho de tomate", "Atum", "Aveia", "Fermento", "Chocolate em pó", "Pão", "Café", "Farinha de mandioca", "Milho verde (lata)", "Azeite", "Vinagre", "Maionese", "Molho shoyu"] },
  { id: "temp", nome: "Temperos", icone: ic('<path d="M15 4c3 0 5 2 5 4 0 3-3 5-7 6l-6 5a3 3 0 0 1-3-3l5-6c1-4 3-6 6-6z"/><path d="M9 14l1 1"/>'),
    itens: ["Pimenta-do-reino", "Orégano", "Colorau", "Cominho", "Páprica", "Louro", "Canela", "Noz-moscada", "Salsinha seca", "Caldo de legumes"] }
];

let ctx = null, unsub = null, docs = new Map(), catAberta = null;
export const sabe = (nome) => SEMPRE.some((s) => semAcento(s) === semAcento(nome)) || docs.get(slug(nome))?.tem === true;
export function guardarNaDespensa(nome) { // usado pela lista de compras: o comprado vai para a despensa
  const id = slug(nome), antes = docs.get(id);
  const cat = antes?.cat || (CATEGORIAS.find((c) => c.itens.some((i) => slug(i) === id)) || {}).id || "merc";
  const custom = antes?.custom === true || !CATEGORIAS.some((c) => c.itens.some((i) => slug(i) === id));
  const nomeFinal = antes?.nome || CATEGORIAS.flatMap((c) => c.itens).find((i) => slug(i) === id) || nome;
  return marcar(nomeFinal, true, cat, custom);
}
export const marcados = () => [...docs.values()].filter((d) => d.tem).map((d) => d.nome);

function itensDaCategoria(cat) {
  const base = CATEGORIAS.find((c) => c.id === cat).itens.map((n) => ({ nome: n, tem: docs.get(slug(n))?.tem === true }));
  const nomes = new Set(base.map((i) => slug(i.nome)));
  const extra = [...docs.values()].filter((d) => d.custom && d.cat === cat && !nomes.has(slug(d.nome))).map((d) => ({ nome: d.nome, tem: !!d.tem, custom: true }));
  return [...base, ...extra];
}
const contagem = (cat) => { const l = itensDaCategoria(cat); return { n: l.filter((i) => i.tem).length, t: l.length }; };

export function iniciarDespensa(c) {
  ctx = c; pararDespensa();
  unsub = onSnapshot(query(collection(ctx.db, "despensa")), (snap) => {
    docs = new Map(snap.docs.map((d) => [d.id, d.data()]));
    if (!$("p-receitas").hidden) desenharReceitas();
    if (ctx.mudou) ctx.mudou();
    if (!$("v-dcat").hidden) desenharCategoria();
  }, () => ctx.aviso("Não consegui ler a despensa."));
}
export function pararDespensa() { if (unsub) { unsub(); unsub = null; } docs = new Map(); }
export const dadosDespensa = () => ({ despensa: [...docs.entries()].map(([id, d]) => ({ id, ...d, em: undefined })) });

export function desenharReceitas() {
  $("r-lista").innerHTML = CATEGORIAS.map((c, i) => {
    const { n, t } = contagem(c.id);
    return `<button type="button" class="cartao ${i % 2 === 0 ? "y" : "k"}" data-cat="${c.id}">
      <span class="ib">${c.icone}</span>
      <span class="tx"><b>${c.nome}</b><small>${n} de ${t} marcados</small></span>
      <span class="ir"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span>
    </button>`;
  }).join("");
}

function desenharCategoria() {
  const cat = CATEGORIAS.find((c) => c.id === catAberta); if (!cat) return;
  const q = semAcento($("dc-busca").value.trim());
  const todos = itensDaCategoria(cat.id);
  const lista = q ? todos.filter((i) => semAcento(i.nome).includes(q)) : todos;
  const { n, t } = contagem(cat.id);
  $("dc-nome").textContent = cat.nome;
  $("dc-cont").textContent = `${n} de ${t}`;
  const existe = todos.some((i) => slug(i.nome) === slug($("dc-busca").value));
  $("dc-itens").innerHTML = lista.map((i) => `<button type="button" class="ing${i.tem ? " on" : ""}" data-n="${esc(i.nome)}" aria-pressed="${i.tem}">${esc(i.nome)}</button>`).join("")
    || `<p class="nota">Nenhum ingrediente com esse nome.</p>`;
  const txt = $("dc-busca").value.trim();
  $("dc-novo").hidden = !txt || existe || SEMPRE.some((s) => slug(s) === slug(txt));
  $("dc-novo").textContent = `Adicionar “${txt}”`;
}

async function marcar(nome, tem, cat, custom) {
  const id = slug(nome); if (!id) return;
  const eu = (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;
  const antes = docs.get(id);
  docs.set(id, { ...(antes || {}), nome, cat, tem, ...(custom ? { custom: true } : {}) }); // aparece na hora
  if (!$("v-dcat").hidden) desenharCategoria();
  try {
    await setDoc(doc(ctx.db, "despensa", id), { nome, cat, tem, ...(custom ? { custom: true } : {}), por: eu, em: serverTimestamp() }, { merge: true });
  } catch { ctx.aviso("Não consegui salvar. Confira a internet."); }
}

export function ligarTelasDespensa() {
  $("r-lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    catAberta = b.dataset.cat; $("dc-busca").value = ""; desenharCategoria(); ctx.mostrar("dcat");
  });
  $("dc-itens").addEventListener("click", (e) => {
    const b = e.target.closest(".ing"); if (!b) return;
    const nome = b.dataset.n, atual = docs.get(slug(nome));
    marcar(nome, !(atual?.tem === true), catAberta, atual?.custom === true);
  });
  $("dc-busca").addEventListener("input", desenharCategoria);
  $("dc-novo").addEventListener("click", () => {
    const nome = $("dc-busca").value.trim().replace(/\s+/g, " ");
    if (!nome) return;
    const fmt = nome.charAt(0).toUpperCase() + nome.slice(1);
    marcar(fmt, true, catAberta, true); $("dc-busca").value = ""; desenharCategoria();
  });
}
