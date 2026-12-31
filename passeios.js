// Passeios de moto saindo de Florianópolis: catálogo fixo (escrito pelo Eduardo) + marcações do casal na coleção "passeios".
// Distâncias: km por estrada a partir de Florianópolis, conferidas em sites de rota (ver "fonte" de cada destino na conversa). Regra do casal: até 200 km = bate e volta; acima = bate e fica.
import { collection, doc, onSnapshot, setDoc, query } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

const AMB = { serra: "Serra", litoral: "Litoral", colonia: "Colônia e cidade pequena", natureza: "Cachoeira e natureza" };
// km = por estrada desde Florianópolis. dest = texto para abrir a rota no Google Maps.
const CATALOGO = [
  { id: "santo-amaro", nome: "Santo Amaro da Imperatriz", km: 34, amb: ["natureza", "serra"], dest: "Santo Amaro da Imperatriz, SC",
    txt: "O mais perto da lista: porta de entrada da serra, com águas termais (Caldas da Imperatriz) e mata. Bom para um passeio curto de meio dia." },
  { id: "rancho-queimado", nome: "Rancho Queimado", km: 64, amb: ["serra", "colonia"], dest: "Rancho Queimado, SC",
    txt: "Cidade pequena de serra, com clima mais fresco, cafés coloniais e produção de morango. Estrada de subida pela BR-282." },
  { id: "garopaba", nome: "Garopaba", km: 74, amb: ["litoral"], dest: "Garopaba, SC",
    txt: "Vila de praia ao sul, pela BR-101 (há pedágio; a moto paga menos). Boa para um almoço de frente para o mar." },
  { id: "bombinhas", nome: "Bombinhas", km: 77, amb: ["litoral"], dest: "Bombinhas, SC",
    txt: "Muitas praias de água clara, ao norte, quase todo o caminho em pista dupla pela BR-101." },
  { id: "praia-do-rosa", nome: "Praia do Rosa (Imbituba)", km: 82, amb: ["litoral"], dest: "Praia do Rosa, Imbituba, SC",
    txt: "Uma das praias mais famosas do sul de SC, a uns 15 km de Garopaba. Dá para juntar as duas no mesmo dia." },
  { id: "balneario-camboriu", nome: "Balneário Camboriú", km: 84, amb: ["litoral"], dest: "Balneário Camboriú, SC",
    txt: "Cidade de praia grande, ao norte pela BR-101. Movimentada: melhor ir fora de feriado." },
  { id: "alfredo-wagner", nome: "Alfredo Wagner", km: 108, amb: ["serra", "natureza"], dest: "Alfredo Wagner, SC",
    txt: "Caminho de serra pela BR-282, passando por Santo Amaro e Rancho Queimado. Boa estrada para curtir a pilotagem." },
  { id: "laguna", nome: "Laguna", km: 109, amb: ["litoral", "colonia"], dest: "Laguna, SC",
    txt: "Cidade histórica à beira da lagoa e do mar, ao sul pela BR-101." },
  { id: "blumenau", nome: "Blumenau", km: 153, amb: ["colonia"], dest: "Blumenau, SC",
    txt: "Cidade de colonização alemã, com casas em estilo enxaimel e cervejarias." },
  { id: "urubici", nome: "Urubici", km: 170, amb: ["serra", "natureza"], dest: "Urubici, SC",
    txt: "Serra Catarinense: cachoeiras (Avencal, Barrinha), gruta de Nossa Senhora de Lourdes e fazendas de maçã. Dá bate e volta, mas o dia é longo. Serra com curvas fechadas e neblina: saia cedo." },
  { id: "pomerode", nome: "Pomerode", km: 172, amb: ["colonia"], dest: "Pomerode, SC",
    txt: "Cidade pequena de forte influência alemã, perto de Blumenau, com cervejaria e arquitetura típica." },
  // acima de 200 km: bate e fica
  { id: "rio-do-rastro", nome: "Serra do Rio do Rastro", km: 220, amb: ["serra"], dest: "Serra do Rio do Rastro, SC",
    txt: "A estrada mais famosa de SC: cerca de 24 km e 284 curvas pela SC-390, entre Lauro Müller (embaixo) e Bom Jardim da Serra (em cima). Mirante metálico perto do topo; melhor visibilidade entre 11h e 15h. Neblina e frio são comuns." },
  { id: "lages", nome: "Lages", km: 224, amb: ["serra", "colonia"], dest: "Lages, SC",
    txt: "Cidade da Serra Catarinense. O caminho passa por Santo Amaro, Rancho Queimado, Alfredo Wagner e Bom Retiro, tudo pela BR-282." },
  { id: "circuito-serra", nome: "Circuito da Serra: Urubici + Rio do Rastro", km: 470, amb: ["serra", "natureza"], dest: "Urubici, SC", aprox: true,
    txt: "Ida por Urubici (170 km), seguindo até a Serra do Rio do Rastro (cerca de 80 km a mais) e volta para Florianópolis pelo litoral (cerca de 220 km). Total aproximado, somando os trechos. Pede dormir fora: sugestão de 2 dias." }
];
const LIMITE_BV = 200;
const tipoDe = (d) => (d.km <= LIMITE_BV ? "bv" : "bf");
const NOME_TIPO = { bv: "Bate e volta", bf: "Bate e fica" };

let ctx = null, estado = new Map(), unsub = null;
let aba = "ir", fTipo = "", fAmb = "", aberto = null;
const nome = (l) => (Object.values(ctx.pessoas).find((p) => p.inicial === l) || { nome: "?" }).nome;
const euLetra = () => (ctx.pessoas[(ctx.usuario().email || "").toLowerCase()] || { inicial: "A" }).inicial;
const est = (id) => estado.get(id) || { quer: { A: false, N: false }, feito: false, feitoEm: "", notas: {} };
const estrela = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");

export function iniciarPasseios(c) {
  ctx = c; pararPasseios();
  unsub = onSnapshot(query(collection(ctx.db, "passeios")), (snap) => {
    estado = new Map(snap.docs.map((d) => [d.id, d.data()]));
    ctx.resumo(resumoCartao());
    desenharMoto();
    if (aberto && !$("v-passeio").hidden) desenharPasseio();
  }, () => ctx.aviso("Não consegui carregar os passeios."));
  ctx.resumo(resumoCartao());
}
export function pararPasseios() { unsub?.(); unsub = null; estado = new Map(); aberto = null; }
function resumoCartao() {
  const n = CATALOGO.filter((d) => !est(d.id).feito).length;
  const f = CATALOGO.length - n;
  return f ? `${n} para ir · ${f} já feito${f > 1 ? "s" : ""}` : `${n} destinos para ir`;
}

const quemQuer = (id) => ["A", "N"].map((l) => `<span class="qd ${est(id).quer?.[l] ? "on" : ""}" title="${esc(nome(l))}">${l}</span>`).join("");
function cartao(d) {
  const e = est(d.id);
  const nota = e.feito ? ["A", "N"].filter((l) => e.notas?.[l]).map((l) => `<small>${esc(nome(l))}: ${estrela(e.notas[l])}</small>`).join("") : "";
  return `<button type="button" class="tc" data-p="${d.id}"><span class="capa sem pk"><b>${d.km}</b><i>km</i></span>
    <span class="tx"><b>${esc(d.nome)}</b><small>${NOME_TIPO[tipoDe(d)]}${d.aprox ? " · km aproximado" : ""}</small>
    <span class="pls">${d.amb.map((a) => `<span class="pl">${esc(AMB[a])}</span>`).join("")}</span>${nota}</span>
    ${e.feito ? "" : `<span class="qds">${quemQuer(d.id)}</span>`}</button>`;
}
const passa = (d) => (!fTipo || tipoDe(d) === fTipo) && (!fAmb || d.amb.includes(fAmb));
const listaAtual = () => {
  const l = CATALOGO.filter(passa);
  if (aba === "ir") return l.filter((d) => !est(d.id).feito).sort((a, b) => (Number(!!(est(b.id).quer?.A && est(b.id).quer?.N)) - Number(!!(est(a.id).quer?.A && est(a.id).quer?.N))) || a.km - b.km);
  if (aba === "dois") return l.filter((d) => !est(d.id).feito && est(d.id).quer?.A && est(d.id).quer?.N).sort((a, b) => a.km - b.km);
  return l.filter((d) => est(d.id).feito).sort((a, b) => (est(b.id).feitoEm || "").localeCompare(est(a.id).feitoEm || ""));
};
export function desenharMoto() {
  if (!ctx || !$("p-moto")) return;
  const faltam = CATALOGO.filter((d) => !est(d.id).feito).length;
  $("pm-sub").textContent = "Destinos para ir"; $("pm-total").textContent = String(faltam);
  document.querySelectorAll("#pm-abas button").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  $("pm-filtros").innerHTML = [["", "Todos"], ["bv", "Bate e volta"], ["bf", "Bate e fica"]].map(([k, n]) => `<button type="button" class="chip ${fTipo === k ? "on" : ""}" data-pt="${k}">${n}</button>`).join("")
    + Object.entries(AMB).map(([k, n]) => `<button type="button" class="chip ${fAmb === k ? "on" : ""}" data-pa="${fAmb === k ? "" : k}">${n}</button>`).join("");
  const l = listaAtual();
  const vazio = aba === "ir" ? "Nenhum destino com esses filtros." : aba === "dois" ? "Nada marcado pelos dois ainda. Abra um destino e marque quem quer ir." : "Ainda não marcaram nenhum passeio como feito.";
  $("pm-lista").innerHTML = l.length ? `<div class="glista">${l.map(cartao).join("")}</div>` : `<p class="vazio">${vazio}</p>`;
  $("pm-sortear").hidden = aba === "feitos";
  $("pm-rodape").textContent = "Km por estrada, a partir de Florianópolis. Até 200 km é bate e volta; acima disso, bate e fica.";
}

/* ---------- detalhe ---------- */
export function abrirPasseio(id) { aberto = id; desenharPasseio(); ctx.mostrar("passeio"); }
function desenharPasseio() {
  const d = CATALOGO.find((x) => x.id === aberto); if (!d) return; const e = est(d.id);
  $("pd-nome").textContent = d.nome;
  $("pd-meta").innerHTML = `<b>${d.km} km${d.aprox ? " (aprox.)" : ""} por estrada</b><small>${NOME_TIPO[tipoDe(d)]} · saindo de Florianópolis</small><span class="pls">${d.amb.map((a) => `<span class="pl">${esc(AMB[a])}</span>`).join("")}</span>`;
  $("pd-txt").textContent = d.txt;
  $("pd-rota").href = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent("Florianópolis, SC")}&destination=${encodeURIComponent(d.dest)}&travelmode=driving`;
  $("pd-quem-bloco").hidden = !!e.feito;
  $("pd-quem").innerHTML = ["A", "N"].map((l) => `<button type="button" class="qb ${e.quer?.[l] ? "on" : ""}" data-q="${l}"><span class="quem">${l}</span>${esc(nome(l))} ${e.quer?.[l] ? "quer ir" : "não marcou"}</button>`).join("");
  $("pd-notas-bloco").hidden = !e.feito;
  $("pd-notas").innerHTML = ["A", "N"].map((l) => `<div class="nt"><b>${esc(nome(l))}</b><span class="estrelas">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-nl="${l}" data-n="${n}" aria-label="${n} estrela(s) para ${esc(nome(l))}" class="${(e.notas?.[l] || 0) >= n ? "on" : ""}">★</button>`).join("")}</span></div>`).join("");
  $("pd-feito").textContent = e.feito ? "Voltar para a lista" : "Já fomos aqui";
  $("pd-feito").className = "btn grande " + (e.feito ? "contorno" : "amarelo");
}
async function gravar(mudar) {
  const e = est(aberto), novo = mudar({ quer: { A: !!e.quer?.A, N: !!e.quer?.N }, feito: !!e.feito, feitoEm: e.feitoEm || "", notas: { ...(e.notas || {}) } });
  try { await setDoc(doc(ctx.db, "passeios", aberto), novo); } catch { ctx.aviso("Não consegui salvar agora."); }
}

/* ---------- ligações ---------- */
export function ligarTelasPasseios() {
  $("pm-abas").addEventListener("click", (e) => { const b = e.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; desenharMoto(); } });
  $("pm-filtros").addEventListener("click", (e) => {
    const t = e.target.closest("[data-pt]"), a = e.target.closest("[data-pa]");
    if (t) fTipo = t.dataset.pt; if (a) fAmb = a.dataset.pa; desenharMoto();
  });
  $("pm-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b) abrirPasseio(b.dataset.p); });
  $("pm-sortear").addEventListener("click", () => {
    const l = listaAtual(); if (!l.length) { ctx.aviso("Nenhum destino com esses filtros."); return; }
    abrirPasseio(l[Math.floor(Math.random() * l.length)].id);
  });
  $("pd-voltar").addEventListener("click", () => ctx.voltar());
  $("pd-quem").addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]"); if (!b) return; const l = b.dataset.q;
    gravar((s) => ({ ...s, quer: { ...s.quer, [l]: !s.quer[l] } }));
  });
  $("pd-notas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-nl]"); if (!b) return; const n = Number(b.dataset.n), l = b.dataset.nl;
    gravar((s) => ({ ...s, notas: { ...s.notas, [l]: s.notas[l] === n ? 0 : n } }));
  });
  $("pd-feito").addEventListener("click", () => gravar((s) => (s.feito ? { ...s, feito: false, feitoEm: "" } : { ...s, feito: true, feitoEm: hojeISO() })));
}
export const dadosPasseios = () => ({ passeios: [...estado.entries()].map(([id, v]) => ({ id, ...v })) });
