// Descobrir: sorteia filmes e séries NOVOS pelo TMDB (/discover), com filtros do casal. Não repete o que já está na lista ou foi dispensado.
// Coleção "dispensados": títulos que o casal não quer ver (id = tipo_tmdbId).
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { ponteSeries as S, plataformasDoTMDB, abrirTitulo } from "./series.js";
import { TMDB_KEY } from "./tmdb-config.js";

const $ = (id) => document.getElementById(id);
const esc = S.esc;
// chave do chip -> id do gênero no TMDB (filme / série). Sem id = esse tipo não tem o gênero.
const GENEROS = [
  { k: "acao", n: "Ação", movie: 28, tv: 10759 }, { k: "aventura", n: "Aventura", movie: 12, tv: 10759 },
  { k: "animacao", n: "Animação", movie: 16, tv: 16 }, { k: "comedia", n: "Comédia", movie: 35, tv: 35 },
  { k: "crime", n: "Crime", movie: 80, tv: 80 }, { k: "doc", n: "Documentário", movie: 99, tv: 99 },
  { k: "drama", n: "Drama", movie: 18, tv: 18 }, { k: "familia", n: "Família", movie: 10751, tv: 10751 },
  { k: "fantasia", n: "Fantasia", movie: 14, tv: 10765 }, { k: "ficcao", n: "Ficção científica", movie: 878, tv: 10765 },
  { k: "guerra", n: "Guerra", movie: 10752, tv: 10768 }, { k: "historia", n: "História", movie: 36, tv: 0 },
  { k: "misterio", n: "Mistério", movie: 9648, tv: 9648 }, { k: "musica", n: "Música", movie: 10402, tv: 0 },
  { k: "romance", n: "Romance", movie: 10749, tv: 0 }, { k: "suspense", n: "Suspense", movie: 53, tv: 9648 },
  { k: "terror", n: "Terror", movie: 27, tv: 0 }, { k: "faroeste", n: "Faroeste", movie: 37, tv: 37 },
  { k: "reality", n: "Reality show", movie: 0, tv: 10764 }
];
const PROV = { netflix: 8, prime: 119, disney: 337 };
const ANOS = [["", "Qualquer época"], ["2000", "Desde 2000"], ["2015", "Desde 2015"], ["2022", "Desde 2022"]];
const NOTAS = [["", "Qualquer nota"], ["6", "6 ou mais"], ["7", "7 ou mais"], ["8", "8 ou mais"]];
const DURS = [["", "Qualquer duração"], ["90", "Até 1h30"], ["120", "Até 2h"], ["150", "Até 2h30"]];
const CHAVE = "fumigas-descobrir";

let dispensados = [], unsub = null, atual = null, ocupado = false, verDisp = false;
const vistosSessao = new Set();
let f = { tipo: "", gen: [], modo: "or", plats: [], ano: "", nota: "7", dur: "" };
try { const s = JSON.parse(localStorage.getItem(CHAVE) || "null"); if (s && s.gen) f = { ...f, ...s }; } catch { /* sem armazenamento: usa o padrão */ }
if (!Array.isArray(f.gen)) f.gen = [...new Set([...(f.gen.A || []), ...(f.gen.N || [])])]; // versão antiga guardava um perfil por pessoa
const salvarFiltros = () => { try { localStorage.setItem(CHAVE, JSON.stringify(f)); } catch { /* ok */ } };

export function iniciarDescobrir() {
  pararDescobrir();
  const ctx = S.ctx();
  unsub = onSnapshot(query(collection(ctx.db, "dispensados")), (snap) => {
    dispensados = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!$("v-descobrir").hidden) desenhar();
  }, () => ctx.aviso("Não consegui carregar a lista de dispensados."));
}
export function pararDescobrir() { unsub?.(); unsub = null; dispensados = []; atual = null; vistosSessao.clear(); }

const chip = (on, attr, txt) => `<button type="button" class="chip ${on ? "on" : ""}" ${attr}>${esc(txt)}</button>`;
const uniao = () => f.gen;

function desenhar() {
  $("d-filtros").innerHTML =
    `<h2 class="sec">O que vocês querem?</h2><div class="chips quebra">${[["", "Filme ou série"], ["movie", "Só filmes"], ["tv", "Só séries"]].map(([k, n]) => chip(f.tipo === k, `data-dt="${k}"`, n)).join("")}</div>`
    + `<h2 class="sec">Gêneros</h2><div class="chips quebra">${GENEROS.map((g) => chip(f.gen.includes(g.k), `data-g="${g.k}"`, g.n)).join("")}</div>`
    + (uniao().length > 1 ? `<div class="chips quebra">${chip(f.modo === "or", 'data-dm="or"', "Qualquer um dos marcados")}${chip(f.modo === "and", 'data-dm="and"', "Todos juntos (ex.: comédia + romance)")}</div>` : "")
    + `<h2 class="sec">Onde assistir</h2><div class="chips quebra">${chip(!f.plats.length, 'data-dp=""', "Qualquer lugar")}${[["netflix", "Netflix"], ["prime", "Prime Vídeo"], ["disney", "Disney+"]].map(([k, n]) => chip(f.plats.includes(k), `data-dp="${k}"`, n)).join("")}</div>`
    + `<h2 class="sec">Época, nota e duração</h2><div class="chips quebra">${ANOS.map(([k, n]) => chip(f.ano === k, `data-da="${k}"`, n)).join("")}</div>`
    + `<div class="chips quebra">${NOTAS.map(([k, n]) => chip(f.nota === k, `data-dn="${k}"`, n)).join("")}</div>`
    + (f.tipo === "tv" ? "" : `<div class="chips quebra">${DURS.map(([k, n]) => chip(f.dur === k, `data-dd="${k}"`, n)).join("")}</div>`);
  $("d-sortear").textContent = "Sortear";
  $("d-sortear").hidden = !!atual; // com um título na tela, o "Sortear outro" fica junto dos botões de baixo
  $("d-sortear").disabled = ocupado;
  const a = atual;
  $("d-res").innerHTML = a ? `<div class="tc grande sem-clique">${a.poster ? `<img class="capa" src="${S.IMG(a.poster, "w185")}" alt="">` : `<span class="capa sem">🎬</span>`}
      <span class="tx"><b>${esc(a.titulo)}</b><small>${esc([S.TIPO[a.tipo], a.ano, a.nota ? `★ ${a.nota}` : ""].filter(Boolean).join(" · "))}</small>
      <small>${esc([a.duracao ? `${a.duracao} min` : "", a.temporadas ? `${a.temporadas} temporada(s)` : "", a.generos.join(", ")].filter(Boolean).join(" · "))}</small>
      <span class="pls">${a.plataformas.length ? a.plataformas.map((k) => `<span class="pl">${esc(S.PLATS.find((p) => p.k === k)?.n || k)}</span>`).join("") : `<span class="pl">Sem streaming no Brasil</span>`}</span></span></div>
    ${a.sinopse ? `<p class="sinopse">${esc(a.sinopse)}</p>` : ""}
    <button type="button" class="btn amarelo grande" id="d-vamos">Vamos assistir</button>
    <button type="button" class="btn contorno grande" id="d-depois">Ver mais tarde</button>
    <div class="duas"><button type="button" class="btn contorno" id="d-ja">Já vi</button><button type="button" class="btn contorno" id="d-nao">Não quero</button></div>
    <button type="button" class="btn contorno grande" id="d-outro"${ocupado ? " disabled" : ""}>Sortear outro</button>` : "";
  $("d-disp").innerHTML = dispensados.length
    ? `<button type="button" class="chip mais" id="d-disp-ver">${verDisp ? "Esconder" : "Ver"} dispensados (${dispensados.length})</button>`
      + (verDisp ? `<div class="glista">${dispensados.map((d) => `<div class="tc sem-clique"><span class="tx"><b>${esc(d.titulo || "Sem nome")}</b><small>${esc(S.TIPO[d.tipo] || "")}</small></span><button type="button" class="chip" data-volta="${esc(d.id)}">Voltar a sortear</button></div>`).join("")}</div>` : "")
    : "";
}

/* escolhe os ids de gênero de um tipo; devolve null se esse tipo não serve para a escolha */
function idsGenero(tipo) {
  const ks = uniao(); if (!ks.length) return "";
  const ids = ks.map((k) => GENEROS.find((g) => g.k === k)[tipo]);
  if (f.modo === "and") return ids.every(Boolean) ? ids.join(",") : null;
  const ok = ids.filter(Boolean); return ok.length ? [...new Set(ok)].join("|") : null;
}
function parametros(tipo, pagina) {
  const g = idsGenero(tipo); if (g === null) return null;
  const p = { include_adult: "false", sort_by: "popularity.desc", page: String(pagina), watch_region: "BR", "vote_count.gte": tipo === "tv" ? "150" : "300" };
  if (g) p.with_genres = g;
  p.with_watch_monetization_types = "flatrate"; // só o que tem em streaming no Brasil (com ou sem plataforma escolhida)
  if (f.plats.length) p.with_watch_providers = f.plats.map((k) => PROV[k]).join("|");
  if (f.ano) p[tipo === "tv" ? "first_air_date.gte" : "primary_release_date.gte"] = `${f.ano}-01-01`;
  if (f.nota) p["vote_average.gte"] = f.nota;
  if (f.dur && tipo === "movie") p["with_runtime.lte"] = f.dur;
  return p;
}
const jaTem = (tipo, id) => S.titulos().some((t) => t.tipo === tipo && t.tmdbId === id) || dispensados.some((d) => d.id === `${tipo}_${id}`) || vistosSessao.has(`${tipo}_${id}`);
const sorteie = (l) => l[Math.floor(Math.random() * l.length)];

async function sortear(rec = 0) {
  if (ocupado) return;
  const ctx = S.ctx();
  if (!TMDB_KEY) { ctx.aviso("A busca do TMDB ainda não está ligada."); return; }
  const tipos = (f.tipo ? [f.tipo] : ["movie", "tv"]).filter((t) => idsGenero(t) !== null);
  if (!tipos.length) { $("d-msg").textContent = "Esses gêneros não existem nesse tipo (ex.: terror e romance não têm em séries). Mude os filtros."; return; }
  ocupado = true; $("d-msg").textContent = "Procurando…"; desenhar();
  try {
    let achado = null;
    for (let tentativa = 0; tentativa < 6 && !achado; tentativa++) {
      const tipo = sorteie(tipos);
      const j1 = await S.tmdb(`/discover/${tipo}`, parametros(tipo, 1));
      const total = Math.min(j1.total_pages || 0, 15);
      if (!total) continue;
      const pg = 1 + Math.floor(Math.random() * total);
      const j = pg === 1 ? j1 : await S.tmdb(`/discover/${tipo}`, parametros(tipo, pg));
      const cands = (j.results || []).filter((r) => r.poster_path && r.overview && !jaTem(tipo, r.id));
      if (cands.length) achado = { tipo, r: sorteie(cands) };
    }
    if (!achado) { atual = null; $("d-msg").textContent = "Não achei nada novo com esses filtros. Afrouxe um pouco (nota, época ou gêneros)."; return; }
    const { tipo, r } = achado;
    const [d, pv] = await Promise.all([S.tmdb(`/${tipo}/${r.id}`), S.tmdb(`/${tipo}/${r.id}/watch/providers`).catch(() => null)]);
    vistosSessao.add(`${tipo}_${r.id}`);
    if (pv && !plataformasDoTMDB(pv).length) { if (rec >= 4) { atual = null; $("d-msg").textContent = "Não achei nada com streaming no Brasil agora. Tente de novo ou mude os filtros."; return; } ocupado = false; return await sortear(rec + 1); } // sem streaming no Brasil: não serve, procura outro
    atual = {
      tipo, tmdbId: r.id, titulo: d.title || d.name || "Sem nome", ano: (d.release_date || d.first_air_date || "").slice(0, 4), poster: d.poster_path || r.poster_path || "",
      sinopse: (d.overview || r.overview || "").slice(0, 900), generos: (d.genres || []).map((g) => g.name).slice(0, 4), duracao: d.runtime || 0,
      temporadas: d.number_of_seasons || 0, plataformas: plataformasDoTMDB(pv), nota: d.vote_average ? d.vote_average.toFixed(1) : ""
    };
    $("d-msg").textContent = "";
  } catch { $("d-msg").textContent = "Não consegui buscar agora. Confira a internet e tente de novo."; }
  finally { ocupado = false; desenhar(); if (atual) $("d-res").scrollIntoView({ behavior: "smooth", block: "start" }); }
}

async function decidir(acao) {
  const a = atual; if (!a) return; const ctx = S.ctx();
  try {
    if (acao === "nao") {
      await setDoc(doc(ctx.db, "dispensados", `${a.tipo}_${a.tmdbId}`), { tmdbId: a.tmdbId, tipo: a.tipo, titulo: a.titulo, por: ctx.usuario().email, em: serverTimestamp() });
      ctx.aviso("Ok, esse não vai aparecer de novo.");
    } else if (acao === "ja") {
      await S.criar(a.tipo, a.tmdbId, a, { quer: { A: false, N: false }, visto: true });
      ctx.aviso("Marcado como assistido. Dá para dar nota em Assistidos.");
    } else if (acao === "depois") {
      await S.criar(a.tipo, a.tmdbId, a, { quer: { A: true, N: true }, visto: false });
      ctx.aviso("Guardei na fila para ver mais tarde.");
    } else {
      const id = await S.criar(a.tipo, a.tmdbId, a, { quer: { A: true, N: true }, visto: false });
      atual = null; $("d-msg").textContent = ""; desenhar();
      abrirTitulo(id); return; // abre a página do título (onde assistir, marcar como visto)
    }
    atual = null; $("d-msg").textContent = ""; desenhar();
  } catch { ctx.aviso("Não consegui salvar agora. Tente de novo."); }
}

export function ligarTelasDescobrir() {
  $("s-descobrir").addEventListener("click", () => { atual = null; $("d-msg").textContent = ""; desenhar(); S.ctx().mostrar("descobrir"); });
  $("d-voltar").addEventListener("click", () => S.ctx().voltar());
  $("d-sortear").addEventListener("click", () => sortear());
  $("d-filtros").addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    const d = t.dataset;
    if (d.dt !== undefined) f.tipo = d.dt;
    else if (d.g) { const s = new Set(f.gen); s.has(d.g) ? s.delete(d.g) : s.add(d.g); f.gen = [...s]; }
    else if (d.dm) f.modo = d.dm;
    else if (d.dp !== undefined) { if (!d.dp) f.plats = []; else { const s = new Set(f.plats); s.has(d.dp) ? s.delete(d.dp) : s.add(d.dp); f.plats = [...s]; } }
    else if (d.da !== undefined) f.ano = d.da;
    else if (d.dn !== undefined) f.nota = d.dn;
    else if (d.dd !== undefined) f.dur = d.dd;
    else return;
    salvarFiltros(); atual = null; $("d-msg").textContent = ""; desenhar();
  });
  $("d-res").addEventListener("click", (e) => {
    if (e.target.closest("#d-vamos")) decidir("vamos"); else if (e.target.closest("#d-depois")) decidir("depois");
    else if (e.target.closest("#d-ja")) decidir("ja"); else if (e.target.closest("#d-nao")) decidir("nao"); else if (e.target.closest("#d-outro")) sortear();
  });
  $("d-disp").addEventListener("click", async (e) => {
    if (e.target.closest("#d-disp-ver")) { verDisp = !verDisp; desenhar(); return; }
    const b = e.target.closest("[data-volta]"); if (!b) return;
    try { await deleteDoc(doc(S.ctx().db, "dispensados", b.dataset.volta)); } catch { S.ctx().aviso("Não consegui agora. Tente de novo."); }
  });
}

export const dadosDescobrir = () => ({ dispensados: dispensados.map((x) => ({ ...x, em: x.em?.toDate?.().toISOString?.() || null })) });
