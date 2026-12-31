// Séries e filmes: fila compartilhada do casal, "quem quer ver", assistidos com nota e sorteio.
// Coleção: "titulos". Busca de capa/sinopse/onde assistir pelo TMDB (grátis). Streaming por título: marcação manual + sugestão do TMDB.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { TMDB_KEY } from "./tmdb-config.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now());
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const PLATS = [
  { k: "netflix", n: "Netflix" }, { k: "prime", n: "Prime Vídeo" }, { k: "disney", n: "Disney+" },
  { k: "stremio", n: "Stremio" }, { k: "youtube", n: "YouTube" }, { k: "outra", n: "Outra" }
];
const nomePlat = (k) => (PLATS.find((p) => p.k === k) || { n: k }).n;
const TIPO = { movie: "Filme", tv: "Série" };
const IMG = (p, t = "w185") => `https://image.tmdb.org/t/p/${t}${p}`;

let ctx = null, titulos = [], unsub = null;
let aba = "fila", fTipo = "", fPlat = "";
let aberto = null, sorteio = { tipo: "", plat: "", soDois: true, atual: null }, busca = { n: 0, timer: null };
const nome = (l) => (Object.values(ctx.pessoas).find((p) => p.inicial === l) || { nome: "?" }).nome;
const euLetra = () => (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;

export function iniciarSeries(c) {
  ctx = c; pararSeries();
  unsub = onSnapshot(query(collection(ctx.db, "titulos")), (snap) => {
    titulos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    ctx.resumo(resumoCartao());
    desenharSeries();
    if (aberto && !$("v-stitulo").hidden) { if (titulos.some((t) => t.id === aberto)) desenharTitulo(); else ctx.voltar(); }
  }, () => ctx.aviso("Não consegui carregar séries e filmes."));
}
export function pararSeries() { unsub?.(); unsub = null; titulos = []; aberto = null; }
const fila = () => titulos.filter((t) => !t.visto);
const doisQuerem = (t) => !!(t.quer?.A && t.quer?.N);
function resumoCartao() {
  const n = fila().length;
  return n === 0 ? "Fila vazia" : n === 1 ? "1 na fila" : `${n} na fila`;
}
const sub = (t) => [TIPO[t.tipo] || "", t.ano || ""].filter(Boolean).join(" · ");
const chipsPlat = (t) => (t.plataformas || []).map((k) => `<span class="pl">${esc(nomePlat(k))}</span>`).join("");
const quemQuer = (t) => ["A", "N"].map((l) => `<span class="qd ${t.quer?.[l] ? "on" : ""}" title="${esc(nome(l))}">${l}</span>`).join("");
const estrela = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");

/* ---------- lista ---------- */
function cartao(t) {
  const capa = t.poster ? `<img class="capa" src="${IMG(t.poster)}" alt="" loading="lazy">` : `<span class="capa sem">🎬</span>`;
  const nota = t.visto ? ["A", "N"].filter((l) => t.notas?.[l]).map((l) => `<small>${esc(nome(l))}: ${estrela(t.notas[l])}</small>`).join("") : "";
  return `<button type="button" class="tc" data-t="${t.id}">${capa}
    <span class="tx"><b>${esc(t.titulo)}</b><small>${esc(sub(t))}</small>
    <span class="pls">${chipsPlat(t)}</span>${nota}</span>
    ${t.visto ? "" : `<span class="qds">${quemQuer(t)}</span>`}</button>`;
}
function passaFiltro(t) { return (!fTipo || t.tipo === fTipo) && (!fPlat || (t.plataformas || []).includes(fPlat)); }
export function desenharSeries() {
  if (!ctx || !$("p-series")) return;
  const f = fila();
  $("s-sub").textContent = "Na fila dos dois"; $("s-total").textContent = String(f.length);
  document.querySelectorAll("#s-abas button").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  const plats = PLATS.filter((p) => titulos.some((t) => (t.plataformas || []).includes(p.k)));
  $("s-filtros").innerHTML = [["", "Todos"], ["movie", "Filmes"], ["tv", "Séries"]].map(([k, n]) => `<button type="button" class="chip ${fTipo === k ? "on" : ""}" data-ft="${k}">${n}</button>`).join("")
    + plats.map((p) => `<button type="button" class="chip ${fPlat === p.k ? "on" : ""}" data-fp="${fPlat === p.k ? "" : p.k}">${p.n}</button>`).join("");
  let lista, vazio;
  if (aba === "fila") { lista = f.filter(passaFiltro).sort((a, b) => (doisQuerem(b) - doisQuerem(a)) || ms(b.criadoEm) - ms(a.criadoEm)); vazio = "A fila está vazia. Toque no + para adicionar o primeiro filme ou série."; }
  else if (aba === "dois") { lista = f.filter(doisQuerem).filter(passaFiltro).sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm)); vazio = "Nada marcado pelos dois ainda. Abra um título e marque quem quer ver."; }
  else { lista = titulos.filter((t) => t.visto).filter(passaFiltro).sort((a, b) => (b.vistoEm || "").localeCompare(a.vistoEm || "")); vazio = "Ainda não marcaram nada como assistido."; }
  $("s-lista").innerHTML = lista.length ? `<div class="glista">${lista.map(cartao).join("")}</div>` : `<p class="vazio">${vazio}</p>`;
  $("s-sortear").hidden = aba === "vistos";
}

/* ---------- busca (TMDB) ---------- */
const tmdb = async (caminho, params = {}) => {
  const u = new URL("https://api.themoviedb.org/3" + caminho);
  u.searchParams.set("api_key", TMDB_KEY); u.searchParams.set("language", "pt-BR");
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u); if (!r.ok) throw new Error("tmdb " + r.status); return r.json();
};
function abrirBusca() {
  $("b-q").value = ""; $("b-res").innerHTML = ""; $("b-manual-nome").value = ""; $("b-erro").hidden = true;
  $("b-msg").textContent = TMDB_KEY ? "Digite o nome do filme ou da série." : "A busca automática ainda não está ligada. Use “Adicionar sem busca” abaixo.";
  $("b-q").disabled = !TMDB_KEY; manualTipo = "movie"; marcarManual();
  ctx.mostrar("sbusca"); if (TMDB_KEY) setTimeout(() => $("b-q").focus(), 50);
}
function buscar() {
  const q = $("b-q").value.trim(); clearTimeout(busca.timer);
  if (q.length < 2) { $("b-res").innerHTML = ""; $("b-msg").textContent = "Digite o nome do filme ou da série."; return; }
  const n = ++busca.n;
  busca.timer = setTimeout(async () => {
    $("b-msg").textContent = "Buscando…";
    try {
      const j = await tmdb("/search/multi", { query: q, include_adult: "false" });
      if (n !== busca.n) return;
      const rs = (j.results || []).filter((r) => r.media_type === "movie" || r.media_type === "tv").slice(0, 12);
      $("b-msg").textContent = rs.length ? "" : "Nada encontrado. Confira o nome ou adicione sem busca.";
      $("b-res").innerHTML = rs.map((r) => {
        const ano = (r.release_date || r.first_air_date || "").slice(0, 4);
        return `<button type="button" class="tc" data-r="${r.media_type}:${r.id}">${r.poster_path ? `<img class="capa" src="${IMG(r.poster_path)}" alt="">` : `<span class="capa sem">🎬</span>`}
          <span class="tx"><b>${esc(r.title || r.name)}</b><small>${esc([TIPO[r.media_type], ano].filter(Boolean).join(" · "))}</small></span></button>`;
      }).join("");
    } catch { if (n === busca.n) $("b-msg").textContent = "Não consegui buscar agora. Confira a internet ou adicione sem busca."; }
  }, 350);
}
async function adicionarDoTMDB(chave) {
  const [tipo, id] = chave.split(":");
  const ja = titulos.find((t) => t.tmdbId === Number(id) && t.tipo === tipo);
  if (ja) { ctx.aviso("Esse título já está na lista."); abrirTitulo(ja.id); return; }
  $("b-msg").textContent = "Adicionando…";
  try {
    const [d, pv] = await Promise.all([tmdb(`/${tipo}/${id}`), tmdb(`/${tipo}/${id}/watch/providers`).catch(() => ({}))]);
    const flat = (pv.results?.BR?.flatrate || []).map((p) => (p.provider_name || "").toLowerCase());
    const plats = new Set();
    flat.forEach((n) => { if (n.includes("netflix")) plats.add("netflix"); else if (n.includes("prime")) plats.add("prime"); else if (n.includes("disney")) plats.add("disney"); else plats.add("outra"); });
    const ref = doc(collection(ctx.db, "titulos"));
    const eu = euLetra();
    await setDoc(ref, {
      tmdbId: Number(id), tipo, titulo: d.title || d.name || "Sem nome", ano: (d.release_date || d.first_air_date || "").slice(0, 4),
      poster: d.poster_path || "", sinopse: (d.overview || "").slice(0, 900), generos: (d.genres || []).map((g) => g.name).slice(0, 4),
      duracao: d.runtime || 0, temporadas: d.number_of_seasons || 0, plataformas: [...plats],
      quer: { A: eu === "A", N: eu === "N" }, visto: false, vistoEm: "", notas: {}, criadoEm: serverTimestamp(), autor: ctx.usuario().email
    });
    abrirTitulo(ref.id);
  } catch { $("b-msg").textContent = "Não consegui adicionar agora. Tente de novo."; }
}
let manualTipo = "movie";
function marcarManual() { document.querySelectorAll("#b-manual-tipo button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tp === manualTipo))); }
async function adicionarManual() {
  const t = $("b-manual-nome").value.trim(), e = $("b-erro");
  if (!t) { e.textContent = "Escreva o nome."; e.hidden = false; return; }
  const ref = doc(collection(ctx.db, "titulos")), eu = euLetra();
  try {
    await setDoc(ref, { tmdbId: 0, tipo: manualTipo, titulo: t.slice(0, 90), ano: "", poster: "", sinopse: "", generos: [], duracao: 0, temporadas: 0, plataformas: [],
      quer: { A: eu === "A", N: eu === "N" }, visto: false, vistoEm: "", notas: {}, criadoEm: serverTimestamp(), autor: ctx.usuario().email });
    abrirTitulo(ref.id);
  } catch { e.textContent = "Não consegui salvar agora. Tente de novo."; e.hidden = false; }
}

/* ---------- detalhe ---------- */
export function abrirTitulo(id) { aberto = id; desenharTitulo(); ctx.mostrar("stitulo"); }
function desenharTitulo() {
  const t = titulos.find((x) => x.id === aberto); if (!t) return;
  $("st-nome").textContent = t.titulo;
  $("st-capa").innerHTML = t.poster ? `<img src="${IMG(t.poster, "w342")}" alt="">` : `<span class="sem">🎬</span>`;
  const extra = [t.duracao ? `${t.duracao} min` : "", t.temporadas ? `${t.temporadas} temporada(s)` : "", (t.generos || []).join(", ")].filter(Boolean).join(" · ");
  $("st-meta").innerHTML = `<b>${esc(sub(t))}</b>${extra ? `<small>${esc(extra)}</small>` : ""}`;
  $("st-sin").textContent = t.sinopse || ""; $("st-sin").hidden = !t.sinopse;
  $("st-plats").innerHTML = PLATS.map((p) => `<button type="button" class="chip ${(t.plataformas || []).includes(p.k) ? "on" : ""}" data-pl="${p.k}">${p.n}</button>`).join("");
  $("st-quem-bloco").hidden = !!t.visto;
  $("st-quem").innerHTML = ["A", "N"].map((l) => `<button type="button" class="qb ${t.quer?.[l] ? "on" : ""}" data-q="${l}"><span class="quem">${l}</span>${esc(nome(l))} ${t.quer?.[l] ? "quer ver" : "não marcou"}</button>`).join("");
  $("st-notas-bloco").hidden = !t.visto;
  $("st-notas").innerHTML = ["A", "N"].map((l) => `<div class="nt"><b>${esc(nome(l))}</b><span class="estrelas">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-nl="${l}" data-n="${n}" aria-label="${n} estrela(s) para ${esc(nome(l))}" class="${(t.notas?.[l] || 0) >= n ? "on" : ""}">★</button>`).join("")}</span></div>`).join("");
  $("st-visto").textContent = t.visto ? "Voltar para a fila" : "Marcar como assistido";
  $("st-visto").className = "btn grande " + (t.visto ? "contorno" : "amarelo");
}
async function alternar(campo) {
  const t = titulos.find((x) => x.id === aberto); if (!t) return;
  try { await updateDoc(doc(ctx.db, "titulos", t.id), campo(t)); } catch { ctx.aviso("Não consegui salvar agora."); }
}

/* ---------- sorteio ---------- */
function elegiveis() {
  return fila().filter((t) => (!sorteio.tipo || t.tipo === sorteio.tipo) && (!sorteio.plat || (t.plataformas || []).includes(sorteio.plat)) && (!sorteio.soDois || doisQuerem(t)));
}
function abrirSorteio() {
  sorteio = { tipo: fTipo, plat: fPlat, soDois: titulos.some((t) => !t.visto && doisQuerem(t)), atual: null };
  desenharSorteio(); ctx.mostrar("ssorteio");
}
function desenharSorteio() {
  const plats = PLATS.filter((p) => fila().some((t) => (t.plataformas || []).includes(p.k)));
  $("ss-filtros").innerHTML = [["", "Todos"], ["movie", "Filmes"], ["tv", "Séries"]].map(([k, n]) => `<button type="button" class="chip ${sorteio.tipo === k ? "on" : ""}" data-sft="${k}">${n}</button>`).join("")
    + plats.map((p) => `<button type="button" class="chip ${sorteio.plat === p.k ? "on" : ""}" data-sfp="${sorteio.plat === p.k ? "" : p.k}">${p.n}</button>`).join("")
    + `<button type="button" class="chip ${sorteio.soDois ? "on" : ""}" data-sd="1">Só os que os dois querem</button>`;
  const n = elegiveis().length;
  $("ss-info").textContent = n ? `${n} título(s) possível(is) com esses filtros.` : "Nenhum título com esses filtros. Mude os filtros ou adicione mais à fila.";
  $("ss-sortear").disabled = n === 0; $("ss-sortear").textContent = sorteio.atual ? "Sortear outro" : "Sortear";
  const t = sorteio.atual && titulos.find((x) => x.id === sorteio.atual);
  $("ss-res").innerHTML = t ? cartao(t).replace('class="tc"', 'class="tc grande"') + `<button type="button" class="btn amarelo grande" id="ss-vamos">Vamos assistir esse</button>` : "";
}
function sortear() {
  const l = elegiveis(); if (!l.length) return;
  const outros = l.filter((t) => t.id !== sorteio.atual);
  const lista = outros.length ? outros : l;
  sorteio.atual = lista[Math.floor(Math.random() * lista.length)].id; desenharSorteio();
}

/* ---------- ligações ---------- */
export function ligarTelasSeries() {
  $("s-fab").addEventListener("click", abrirBusca);
  $("s-sortear").addEventListener("click", abrirSorteio);
  $("s-abas").addEventListener("click", (e) => { const b = e.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; desenharSeries(); } });
  $("s-filtros").addEventListener("click", (e) => {
    const t = e.target.closest("[data-ft]"), p = e.target.closest("[data-fp]");
    if (t) fTipo = t.dataset.ft; if (p) fPlat = p.dataset.fp; desenharSeries();
  });
  $("s-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) abrirTitulo(b.dataset.t); });
  $("b-voltar").addEventListener("click", () => ctx.voltar());
  $("b-q").addEventListener("input", buscar);
  $("b-res").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) adicionarDoTMDB(b.dataset.r); });
  $("b-manual-tipo").addEventListener("click", (e) => { const b = e.target.closest("[data-tp]"); if (b) { manualTipo = b.dataset.tp; marcarManual(); } });
  $("b-manual-add").addEventListener("click", adicionarManual);
  $("st-voltar").addEventListener("click", () => ctx.voltar());
  $("st-plats").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pl]"); if (!b) return;
    alternar((t) => { const s = new Set(t.plataformas || []); s.has(b.dataset.pl) ? s.delete(b.dataset.pl) : s.add(b.dataset.pl); return { plataformas: [...s] }; });
  });
  $("st-quem").addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]"); if (!b) return;
    alternar((t) => ({ quer: { A: !!t.quer?.A, N: !!t.quer?.N, [b.dataset.q]: !t.quer?.[b.dataset.q] } }));
  });
  $("st-notas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-nl]"); if (!b) return;
    const n = Number(b.dataset.n), l = b.dataset.nl;
    alternar((t) => ({ notas: { ...(t.notas || {}), [l]: (t.notas?.[l] === n ? 0 : n) } }));
  });
  $("st-visto").addEventListener("click", () => alternar((t) => (t.visto ? { visto: false, vistoEm: "" } : { visto: true, vistoEm: hojeISO() })));
  $("st-remover").addEventListener("click", async () => {
    const t = titulos.find((x) => x.id === aberto); if (!t) return;
    if (!confirm(`Remover “${t.titulo}” da lista? Não dá para desfazer.`)) return;
    try { await deleteDoc(doc(ctx.db, "titulos", t.id)); aberto = null; ctx.voltar(); } catch { ctx.aviso("Não consegui remover agora."); }
  });
  $("ss-voltar").addEventListener("click", () => ctx.voltar());
  $("ss-sortear").addEventListener("click", sortear);
  $("ss-filtros").addEventListener("click", (e) => {
    const t = e.target.closest("[data-sft]"), p = e.target.closest("[data-sfp]"), d = e.target.closest("[data-sd]");
    if (t) sorteio.tipo = t.dataset.sft; if (p) sorteio.plat = p.dataset.sfp; if (d) sorteio.soDois = !sorteio.soDois;
    sorteio.atual = null; desenharSorteio();
  });
  $("ss-res").addEventListener("click", (e) => {
    if (e.target.closest("#ss-vamos") && sorteio.atual) abrirTitulo(sorteio.atual);
    else { const b = e.target.closest("[data-t]"); if (b) abrirTitulo(b.dataset.t); }
  });
}
export const dadosSeries = () => ({ titulos: titulos.map((t) => ({ ...t, criadoEm: t.criadoEm?.toDate?.().toISOString?.() || null })) });

/* ---------- ponte para o Descobrir ---------- */
export const ponteSeries = {
  tmdb, IMG, esc, hojeISO, PLATS, TIPO, nome, euLetra,
  ctx: () => ctx, titulos: () => titulos,
  async criar(tipo, id, dados, extra) {
    const ref = doc(collection(ctx.db, "titulos"));
    await setDoc(ref, {
      tmdbId: Number(id), tipo, titulo: dados.titulo, ano: dados.ano, poster: dados.poster, sinopse: dados.sinopse, generos: dados.generos,
      duracao: dados.duracao, temporadas: dados.temporadas, plataformas: dados.plataformas,
      quer: extra.quer, visto: !!extra.visto, vistoEm: extra.visto ? hojeISO() : "", notas: {}, criadoEm: serverTimestamp(), autor: ctx.usuario().email
    });
    return ref.id;
  }
};
export const plataformasDoTMDB = (pv) => {
  const plats = new Set();
  (pv?.results?.BR?.flatrate || []).map((p) => (p.provider_name || "").toLowerCase()).forEach((n) => {
    if (n.includes("netflix")) plats.add("netflix"); else if (n.includes("prime")) plats.add("prime"); else if (n.includes("disney")) plats.add("disney"); else plats.add("outra");
  });
  return [...plats];
};
