// Anotações compartilhadas em tempo real (Firestore: coleções "notas" e "pastas").
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const DIAS_LIXEIRA = 30;
const LIMITE_DESENHO = 600000; // caracteres; o Firestore aceita ~1 MB por nota
const CORES = { "": "Sem cor", amarelo: "#FDC913", coral: "#FF8A6B", azul: "#7CB8FF", verde: "#86D69B", lilas: "#C7A8FF" };
const TRACO_CORES = { auto: "", amarelo: "#FDC913", coral: "#FF6B57", azul: "#4DA3FF", verde: "#3DDC84" };
const OK_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "UL", "OL", "LI", "BR", "DIV", "P", "SPAN"]);

let ctx = null;            // { db, usuario(), pessoas, aviso, mostrar, irPara }
let notas = [], pastas = [];
let unsubN = null, unsubP = null;
let pastaAtiva = "todas";  // "todas" | id | "lixeira"
let visao = "cartoes";
let busca = "";

/* ---------- utilidades ---------- */
function limpar(html) {
  const d = new DOMParser().parseFromString("<body>" + html, "text/html");
  (function f(n) {
    [...n.childNodes].forEach((c) => {
      if (c.nodeType === 1) {
        f(c);
        if (!OK_TAGS.has(c.tagName)) c.replaceWith(...c.childNodes);
        else [...c.attributes].forEach((a) => c.removeAttribute(a.name));
      } else if (c.nodeType !== 3) c.remove();
    });
  })(d.body);
  return d.body.innerHTML;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const texto = (html) => { const d = document.createElement("div"); d.innerHTML = limpar(html || ""); return d.textContent.replace(/\s+/g, " ").trim(); };
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now());
function dataCurta(t) {
  const d = new Date(ms(t)), hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const ont = new Date(); ont.setDate(hoje.getDate() - 1);
  if (d.toDateString() === ont.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
}
const inicialDe = (email) => (ctx.pessoas[(email || "").toLowerCase()] || { inicial: "?" }).inicial;
const previa = (n) => {
  const t = texto(n.corpo);
  const itens = (n.itens || []).map((i) => (i.feito ? "☑ " : "☐ ") + i.t).join("  ");
  return [t, itens].filter(Boolean).join("  ·  ").slice(0, 140);
};
const MAX_DESENHOS = 10;
function lerDesenhos(n) {
  try {
    if (n?.desenhos) { const d = JSON.parse(n.desenhos); if (Array.isArray(d)) return d; }
    const t = JSON.parse(n?.tracos || "[]");
    return t.length ? [t] : [];
  } catch { return []; }
}
const temDesenho = (n) => (n.desenhos && n.desenhos !== "[]" && n.desenhos !== "[[]]") || (!n.desenhos && n.tracos && n.tracos !== "[]");
const IC = {
  foto: "", desenho: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M14 3l7 7-3 1-3.5 3.5.5 4.5-1.5 1.5-4-4-5 5-1-1 5-5-4-4L6 14l4.5.5L14 11z"/></svg>'
};

/* ---------- ouvir o banco em tempo real ---------- */
export function iniciarNotas(c) {
  ctx = c;
  try { visao = localStorage.getItem("visaoNotas") || "cartoes"; } catch {}
  pararNotas();
  unsubN = onSnapshot(query(collection(ctx.db, "notas")), (snap) => {
    notas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    limparLixeiraVelha();
    desenharNotas();
    ctx.contagem(notas.filter((n) => !n.lixeira).length);
    if (atual) atualizarDoRemoto();
  }, () => ctx.aviso("Não consegui carregar as anotações."));
  unsubP = onSnapshot(query(collection(ctx.db, "pastas")), (snap) => {
    pastas = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
    if (pastaAtiva !== "todas" && pastaAtiva !== "lixeira" && !pastas.some((p) => p.id === pastaAtiva)) pastaAtiva = "todas";
    desenharNotas();
  });
}
export function pararNotas() {
  unsubN?.(); unsubP?.(); unsubN = unsubP = null; notas = []; pastas = [];
}

// A lixeira guarda 30 dias; quem abrir o app depois disso apaga de vez (não há servidor para fazer isso).
function limparLixeiraVelha() {
  const limite = Date.now() - DIAS_LIXEIRA * 864e5;
  notas.filter((n) => n.lixeira && n.excluidaEm && ms(n.excluidaEm) < limite)
    .forEach((n) => deleteDoc(doc(ctx.db, "notas", n.id)).catch(() => {}));
}

/* ---------- lista ---------- */
function filtradas() {
  const q = busca.trim().toLowerCase();
  return notas
    .filter((n) => (pastaAtiva === "lixeira" ? !!n.lixeira : !n.lixeira && (pastaAtiva === "todas" || n.pasta === pastaAtiva)))
    .filter((n) => !q || (n.titulo || "").toLowerCase().includes(q) || previa(n).toLowerCase().includes(q))
    .sort((a, b) => (b.fixada ? 1 : 0) - (a.fixada ? 1 : 0) || ms(b.editadoEm) - ms(a.editadoEm));
}

function itemHtml(n) {
  const cor = CORES[n.cor || ""];
  const selos = [
    temDesenho(n) ? IC.desenho : "", (n.itens || []).length ? IC.check : "", n.fixada ? IC.pin : ""
  ].join("");
  const quem = `<span class="quem">${inicialDe(n.autor)}</span>`;
  const titulo = esc(n.titulo || "Sem título");
  if (visao === "lista") {
    return `<button type="button" class="lr" data-id="${n.id}"><i class="lb" style="background:${cor || "var(--linha)"}"></i>
      <span class="tx"><b>${titulo}</b><small>${esc(previa(n)) || "Nota vazia"}</small></span>
      <span class="meta"><small>${dataCurta(n.editadoEm)}</small><span class="mm">${selos}${quem}</span></span></button>`;
  }
  return `<button type="button" class="nc ${cor ? "colorida" : ""}" data-id="${n.id}" style="${cor ? `background:${cor};border-color:${cor}` : ""}">
      <b>${titulo}</b><span class="pv">${esc(previa(n)) || "Nota vazia"}</span>
      <span class="rod"><small>${dataCurta(n.editadoEm)}</small><span class="mm">${selos}${quem}</span></span></button>`;
}

export function desenharNotas() {
  if (!ctx || !$("p-notas")) return;
  const chips = [["todas", "Todas"], ...pastas.map((p) => [p.id, p.nome]), ["lixeira", "Lixeira"]];
  $("n-pastas").innerHTML = chips.map(([id, nome]) =>
    `<button type="button" class="chip ${pastaAtiva === id ? "on" : ""}" data-pasta="${id}">${esc(nome)}</button>`).join("") +
    `<button type="button" class="chip mais" data-pasta="__nova">+ Pasta</button>`;
  document.querySelectorAll("#n-visao button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === visao)));
  const lista = filtradas();
  const el = $("n-lista");
  el.className = visao === "lista" ? "nlista" : "ngrade";
  const fix = lista.filter((n) => n.fixada), resto = lista.filter((n) => !n.fixada);
  const bloco = (rot, arr) => arr.length ? (rot ? `<h3 class="rot">${rot}</h3>` : "") + `<div class="${visao === "lista" ? "nlista" : "ngrade"}">${arr.map(itemHtml).join("")}</div>` : "";
  el.className = "";
  el.innerHTML = lista.length
    ? bloco(fix.length && resto.length ? "Fixadas" : "", fix) + bloco(fix.length && resto.length ? "Outras" : "", resto)
    : `<p class="vazio">${pastaAtiva === "lixeira" ? "A lixeira está vazia." : busca ? "Nada encontrado." : "Nenhuma anotação aqui ainda. Toque no + para criar a primeira."}</p>`;
  $("n-acoes-lixeira").hidden = !(pastaAtiva === "lixeira" && lista.length);
  $("n-fab").hidden = pastaAtiva === "lixeira";
  $("n-pasta-menu").hidden = !(pastaAtiva !== "todas" && pastaAtiva !== "lixeira");
}

/* ---------- pastas ---------- */
async function novaPasta() {
  const nome = (prompt("Nome da nova pasta:") || "").trim();
  if (!nome) return;
  const ref = doc(collection(ctx.db, "pastas"));
  await setDoc(ref, { nome, criadoEm: serverTimestamp(), autor: ctx.usuario().email });
  pastaAtiva = ref.id; desenharNotas();
}
async function renomearPasta() {
  const p = pastas.find((x) => x.id === pastaAtiva); if (!p) return;
  const nome = (prompt("Novo nome da pasta:", p.nome) || "").trim();
  if (nome) await updateDoc(doc(ctx.db, "pastas", p.id), { nome });
}
async function apagarPasta() {
  const p = pastas.find((x) => x.id === pastaAtiva); if (!p) return;
  if (!confirm(`Apagar a pasta “${p.nome}”? As anotações dela não são apagadas: ficam sem pasta.`)) return;
  await Promise.all(notas.filter((n) => n.pasta === p.id).map((n) => updateDoc(doc(ctx.db, "notas", n.id), { pasta: "" })));
  await deleteDoc(doc(ctx.db, "pastas", p.id));
  pastaAtiva = "todas"; desenharNotas();
}

/* ---------- editor ---------- */
let atual = null;     // { id, criada }
let dirty = false, timer = null;
let itens = [], desenhos = [], ativo = 0, cor = "", pasta = "", fixada = false;
let ferramenta = "caneta", corTraco = "auto";

const estado = (t) => ($("e-estado").textContent = t);

function abrirEditor(id) {
  const n = id ? notas.find((x) => x.id === id) : null;
  atual = { id: id || doc(collection(ctx.db, "notas")).id, criada: !!n };
  dirty = false;
  $("e-titulo").value = n?.titulo || "";
  $("e-corpo").innerHTML = limpar(n?.corpo || "");
  itens = (n?.itens || []).map((i) => ({ ...i }));
  desenhos = lerDesenhos(n); ativo = 0;
  cor = n?.cor || ""; pasta = n?.pasta || ""; fixada = !!n?.fixada;
  const lixo = !!n?.lixeira;
  document.querySelector("#v-nota .fer").hidden = lixo;
  $("e-lixo-aviso").hidden = !lixo;
  $("e-titulo").readOnly = lixo; $("e-corpo").contentEditable = lixo ? "false" : "true";
  estado(n ? "Salvo" : "Nova anotação");
  desenharItens(); atualizarBarra(); renderDesenhos();
  ctx.mostrar("nota");
  if (!n) setTimeout(() => { if (!document.activeElement?.closest("#v-nota .editando")) $("e-titulo").focus(); }, 50);
}

function atualizarBarra() {
  $("e-pin").setAttribute("aria-pressed", String(fixada));
  $("e-pasta").innerHTML = `<option value="">Sem pasta</option>` + pastas.map((p) => `<option value="${p.id}" ${p.id === pasta ? "selected" : ""}>${esc(p.nome)}</option>`).join("");
  $("e-cores").innerHTML = Object.entries(CORES).map(([k, v]) =>
    `<button type="button" class="bola ${k === cor ? "on" : ""}" data-cor="${k}" aria-label="${k || "sem cor"}" style="${k ? `background:${v}` : ""}">${k === "" ? "×" : ""}</button>`).join("");
}

function agendar() {
  dirty = true; estado("Salvando…");
  clearTimeout(timer); timer = setTimeout(salvar, 700);
}
async function salvar() {
  if (!atual || !dirty) return;
  clearTimeout(timer);
  const t = JSON.stringify(desenhos);
  if (t.length > LIMITE_DESENHO) { estado("Desenho grande demais"); ctx.aviso("O desenho ficou grande demais para salvar. Apague alguns traços."); return; }
  const dados = {
    titulo: $("e-titulo").value.trim(), corpo: limpar($("e-corpo").innerHTML), itens, desenhos: t, tracos: "[]",
    cor, pasta, fixada, editadoEm: serverTimestamp(), editadoPor: ctx.usuario().email
  };
  const ref = doc(ctx.db, "notas", atual.id);
  dirty = false;
  try {
    if (!atual.criada) { await setDoc(ref, { ...dados, criadoEm: serverTimestamp(), autor: ctx.usuario().email, lixeira: false }); atual.criada = true; }
    else await updateDoc(ref, dados);
    if (!dirty) estado("Salvo");
  } catch { dirty = true; estado("Sem conexão: vou tentar de novo"); timer = setTimeout(salvar, 4000); }
}

function vazia() { return !$("e-titulo").value.trim() && !texto($("e-corpo").innerHTML) && !itens.some((i) => i.t.trim()) && !desenhos.some((d) => d.length); }

async function fecharEditor() {
  clearTimeout(timer);
  if (atual) {
    const nv = desenhos.filter((d) => d.length);
    if (nv.length !== desenhos.length) { desenhos = nv; if (atual.criada) dirty = true; }
    if (atual.criada && vazia()) { await deleteDoc(doc(ctx.db, "notas", atual.id)).catch(() => {}); }
    else if (dirty) await salvar();
  }
  atual = null; ctx.voltar();
}

// Se a outra pessoa mudou a nota enquanto ela está aberta (e eu não estou digitando), mostra a versão nova.
function atualizarDoRemoto() {
  const n = notas.find((x) => x.id === atual.id); if (!n) return;
  if (dirty || document.activeElement?.closest("#v-nota .editando")) return;
  if (n.editadoPor === ctx.usuario().email) return;
  $("e-titulo").value = n.titulo || ""; $("e-corpo").innerHTML = limpar(n.corpo || "");
  itens = (n.itens || []).map((i) => ({ ...i })); desenhos = lerDesenhos(n); ativo = Math.min(ativo, Math.max(0, desenhos.length - 1));
  cor = n.cor || ""; pasta = n.pasta || ""; fixada = !!n.fixada;
  desenharItens(); atualizarBarra(); renderDesenhos();
}

async function paraLixeira() {
  if (!atual.criada) { atual = null; ctx.voltar(); return; }
  clearTimeout(timer); dirty = false;
  await updateDoc(doc(ctx.db, "notas", atual.id), { lixeira: true, excluidaEm: serverTimestamp(), editadoEm: serverTimestamp(), editadoPor: ctx.usuario().email });
  atual = null; ctx.voltar(); ctx.aviso("Foi para a lixeira. Fica lá por 30 dias.");
}

/* checklist */
function desenharItens() {
  $("e-itens").hidden = !itens.length;
  $("e-itens").innerHTML = itens.map((i, k) =>
    `<div class="item" data-k="${k}"><input type="checkbox" ${i.feito ? "checked" : ""} aria-label="Feito">
     <input type="text" value="${esc(i.t)}" placeholder="Item" class="${i.feito ? "feito" : ""}" enterkeyhint="next">
     <button type="button" class="x" aria-label="Remover item">×</button></div>`).join("");
}

/* desenhos (vários por anotação) */
let desenhando = null;
const canvases = () => [...document.querySelectorAll("#e-desenhos canvas")];
function renderDesenhos() {
  const area = $("e-desenho-area"), box = $("e-desenhos");
  area.hidden = !desenhos.length;
  if (ativo >= desenhos.length) ativo = Math.max(0, desenhos.length - 1);
  box.innerHTML = desenhos.map((d, k) =>
    `<div class="dcard ${k === ativo ? "ativo" : ""}" data-k="${k}"><div class="dtopo"><span>Desenho ${k + 1}</span>
       <button type="button" class="x" aria-label="Apagar o desenho ${k + 1}">×</button></div>
       <div class="tela-desenho"><canvas aria-label="Área de desenho ${k + 1}: desenhe com o dedo"></canvas></div></div>`).join("");
  if (!desenhos.length) return;
  const w = box.clientWidth - 4 || 340, dpr = devicePixelRatio || 1;
  canvases().forEach((c) => {
    c.style.width = "100%"; c.style.height = Math.round(w * 0.8) + "px";
    c.width = Math.round(w * dpr); c.height = Math.round(w * 0.8 * dpr);
  });
  redesenharTudo();
}
const tinta = () => getComputedStyle(document.documentElement).getPropertyValue("--tinta").trim() || "#fff";
function redesenharUm(c, tr) {
  const g = c.getContext("2d"), k = c.width / 1000;
  g.clearRect(0, 0, c.width, c.height);
  g.lineCap = g.lineJoin = "round";
  for (const s of tr) {
    g.strokeStyle = s.c === "auto" ? tinta() : TRACO_CORES[s.c] || tinta();
    g.lineWidth = s.w * k; g.beginPath();
    const p = s.p;
    if (p.length === 2) { g.arc(p[0] * k, p[1] * k, s.w * k / 2, 0, 7); g.fillStyle = g.strokeStyle; g.fill(); continue; }
    g.moveTo(p[0] * k, p[1] * k);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * k, p[i + 1] * k);
    g.stroke();
  }
}
function redesenharTudo() { canvases().forEach((c, k) => desenhos[k] && redesenharUm(c, desenhos[k])); }
function ponto(e, c) {
  const r = c.getBoundingClientRect();
  return [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.width * 1000)];
}
function marcarAtivo(k) {
  ativo = k;
  document.querySelectorAll("#e-desenhos .dcard").forEach((d, i) => d.classList.toggle("ativo", i === k));
}
function apagarPerto(k, x, y) {
  const antes = desenhos[k].length;
  desenhos[k] = desenhos[k].filter((s) => { for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] - x, s.p[i + 1] - y) < 22) return false; return true; });
  if (desenhos[k].length !== antes) { redesenharTudo(); agendar(); }
}
function iniciarDesenho() {
  const box = $("e-desenhos");
  const canv = (e) => e.target.closest?.("canvas");
  box.addEventListener("pointerdown", (e) => {
    const c = canv(e); if (!c || $("e-titulo").readOnly) return;
    const k = canvases().indexOf(c); marcarAtivo(k);
    c.setPointerCapture(e.pointerId);
    const [x, y] = ponto(e, c);
    if (ferramenta === "borracha") { desenhando = { k, c, borracha: true }; apagarPerto(k, x, y); return; }
    const s = { c: corTraco, w: ferramenta === "marca" ? 14 : 4, p: [x, y] };
    desenhos[k].push(s); desenhando = { k, c, s }; redesenharTudo();
  });
  box.addEventListener("pointermove", (e) => {
    if (!desenhando) return;
    const [x, y] = ponto(e, desenhando.c);
    if (desenhando.borracha) { apagarPerto(desenhando.k, x, y); return; }
    const p = desenhando.s.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) return;
    p.push(x, y); redesenharTudo();
  });
  const fim = () => { if (desenhando && !desenhando.borracha) agendar(); desenhando = null; };
  box.addEventListener("pointerup", fim); box.addEventListener("pointercancel", fim);
  box.addEventListener("click", (e) => {
    const x = e.target.closest(".dtopo .x"); if (!x) return;
    const k = +x.closest(".dcard").dataset.k;
    if (desenhos[k].length && !confirm(`Apagar o desenho ${k + 1}?`)) return;
    desenhos.splice(k, 1); ativo = Math.max(0, Math.min(ativo, desenhos.length - 1)); renderDesenhos(); agendar();
  });
}

/* ---------- ligações da tela ---------- */
export function ligarTelaNotas() {
  $("n-fab").addEventListener("click", () => abrirEditor(null));
  $("n-busca").addEventListener("input", (e) => { busca = e.target.value; desenharNotas(); });
  $("n-visao").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]"); if (!b) return;
    visao = b.dataset.v; try { localStorage.setItem("visaoNotas", visao); } catch {}
    desenharNotas();
  });
  $("n-pastas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pasta]"); if (!b) return;
    if (b.dataset.pasta === "__nova") { novaPasta(); return; }
    pastaAtiva = b.dataset.pasta; desenharNotas();
  });
  $("n-lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]"); if (b) abrirEditor(b.dataset.id);
  });
  $("n-renomear").addEventListener("click", renomearPasta);
  $("n-apagar-pasta").addEventListener("click", apagarPasta);
  $("n-esvaziar").addEventListener("click", async () => {
    const l = notas.filter((n) => n.lixeira);
    if (!l.length || !confirm(`Apagar para sempre ${l.length} anotação(ões) da lixeira? Não dá para desfazer.`)) return;
    await Promise.all(l.map((n) => deleteDoc(doc(ctx.db, "notas", n.id))));
  });

  // editor
  $("e-voltar").addEventListener("click", fecharEditor);
  $("e-titulo").addEventListener("input", agendar);
  $("e-corpo").addEventListener("input", agendar);
  $("e-corpo").addEventListener("paste", (e) => { // cola só texto, sem trazer formatação de outros sites
    e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  });
  document.querySelectorAll("#e-fmt [data-cmd]").forEach((b) => {
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => { $("e-corpo").focus(); document.execCommand(b.dataset.cmd); agendar(); });
  });
  $("e-add-item").addEventListener("click", () => {
    itens.push({ t: "", feito: false }); desenharItens(); agendar();
    $("e-itens").querySelector(".item:last-child input[type=text]").focus();
  });
  $("e-itens").addEventListener("input", (e) => {
    const k = +e.target.closest(".item").dataset.k;
    if (e.target.type === "text") itens[k].t = e.target.value; else { itens[k].feito = e.target.checked; e.target.nextElementSibling.classList.toggle("feito", e.target.checked); }
    agendar();
  });
  $("e-itens").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.type !== "text") return;
    e.preventDefault(); const k = +e.target.closest(".item").dataset.k;
    itens.splice(k + 1, 0, { t: "", feito: false }); desenharItens(); agendar();
    $("e-itens").querySelectorAll(".item")[k + 1].querySelector("input[type=text]").focus();
  });
  $("e-itens").addEventListener("click", (e) => {
    const x = e.target.closest(".x"); if (!x) return;
    itens.splice(+x.closest(".item").dataset.k, 1); desenharItens(); agendar();
  });
  $("e-desenho").addEventListener("click", () => {
    if (desenhos.length >= MAX_DESENHOS) { ctx.aviso(`O máximo é ${MAX_DESENHOS} desenhos por anotação.`); return; }
    desenhos.push([]); ativo = desenhos.length - 1; renderDesenhos(); agendar();
    document.querySelectorAll("#e-desenhos .dcard")[ativo]?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  $("e-ferr").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]"); if (b) { ferramenta = b.dataset.f; document.querySelectorAll("#e-ferr [data-f]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    const t = e.target.closest("[data-t]"); if (t) { corTraco = t.dataset.t; ferramenta = ferramenta === "borracha" ? "caneta" : ferramenta; document.querySelectorAll("#e-ferr [data-t]").forEach((x) => x.classList.toggle("on", x === t)); document.querySelectorAll("#e-ferr [data-f]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.f === ferramenta))); }
  });
  $("e-desfazer").addEventListener("click", () => { desenhos[ativo]?.pop(); redesenharTudo(); agendar(); });
  $("e-limpar").addEventListener("click", () => {
    if (desenhos[ativo]?.length && confirm(`Apagar tudo do desenho ${ativo + 1}?`)) { desenhos[ativo] = []; redesenharTudo(); agendar(); }
  });
  $("e-pin").addEventListener("click", () => { fixada = !fixada; atualizarBarra(); agendar(); });
  $("e-pasta").addEventListener("change", (e) => { pasta = e.target.value; agendar(); });
  $("e-cores").addEventListener("click", (e) => { const b = e.target.closest("[data-cor]"); if (b) { cor = b.dataset.cor; atualizarBarra(); agendar(); } });
  $("e-lixo").addEventListener("click", paraLixeira);
  $("e-restaurar").addEventListener("click", async () => {
    await updateDoc(doc(ctx.db, "notas", atual.id), { lixeira: false, excluidaEm: null, editadoEm: serverTimestamp(), editadoPor: ctx.usuario().email });
    atual = null; ctx.voltar(); ctx.aviso("Anotação restaurada.");
  });
  $("e-apagar-final").addEventListener("click", async () => {
    if (!confirm("Apagar para sempre? Não dá para desfazer.")) return;
    await deleteDoc(doc(ctx.db, "notas", atual.id)); atual = null; ctx.voltar();
  });
  iniciarDesenho();
  // Mantém a barra de ferramentas logo acima do teclado (Android e iPhone).
  const vv = window.visualViewport;
  const seguirTeclado = () => {
    const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    document.documentElement.style.setProperty("--kb", kb + "px");
  };
  // Ao digitar, a barra mostra só a formatação (linha enxuta); ao sair do texto, volta completa.
  const nota = $("v-nota");
  nota.addEventListener("focusin", (e) => {
    if (e.target.matches("#e-corpo, #e-titulo, .item input[type=text]")) {
      document.documentElement.classList.add("teclado");
      setTimeout(() => e.target.scrollIntoView?.({ block: "center", behavior: "smooth" }), 300);
    }
  });
  nota.addEventListener("focusout", () => setTimeout(() => {
    if (!document.activeElement?.matches("#e-corpo, #e-titulo, .item input[type=text]")) document.documentElement.classList.remove("teclado");
  }, 100));
vv?.addEventListener("resize", seguirTeclado); vv?.addEventListener("scroll", seguirTeclado);
  addEventListener("resize", () => atual && desenhos.length && renderDesenhos());
  document.addEventListener("visibilitychange", () => { if (document.hidden && atual && dirty) salvar(); });
}

/* ---------- cópia de segurança ---------- */
export function baixarCopia(extra = {}) {
  const dados = {
    geradoEm: new Date().toISOString(), ...extra,
    pastas: pastas.map((p) => ({ id: p.id, nome: p.nome })),
    notas: notas.map((n) => ({
      id: n.id, titulo: n.titulo || "", texto: texto(n.corpo), corpoHtml: limpar(n.corpo || ""), itens: n.itens || [],
      cor: n.cor || "", pasta: n.pasta || "", fixada: !!n.fixada, lixeira: !!n.lixeira, autor: n.autor || "",
      criadoEm: n.criadoEm?.toDate?.().toISOString?.() || null, editadoEm: n.editadoEm?.toDate?.().toISOString?.() || null,
      desenhos: lerDesenhos(n)
    }))
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 1)], { type: "application/json" }));
  a.download = `anotacoes-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  ctx.aviso(`Cópia baixada: ${dados.notas.length} anotações.`);
}
