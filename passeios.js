// Passeios de moto saindo de Florianópolis: catálogo fixo (escrito pelo Eduardo) + marcações do casal na coleção "passeios".
// Distâncias: km por estrada a partir de Florianópolis, conferidas em sites de rota (ver "fonte" de cada destino na conversa). Regra do casal: até 200 km = bate e volta; acima = bate e fica.
import { collection, doc, onSnapshot, setDoc, deleteDoc, query } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { fmtT, PAUSA, PARADA_MAX, obrigatorias, trechos, linkPostos, linkGoogleRota, linkWaze, linkWazeDestino, destinoTexto, paradasPorTempo, calcularRota, lerLinkGoogle, lerCompartilhado, acharLugar, acharTexto } from "./rota.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

const AMB = { serra: "Serra", litoral: "Litoral", colonia: "Colônia e cidade pequena", natureza: "Cachoeira e natureza", comida: "Comer e beber" };
// km = por estrada desde Florianópolis. dest = texto para abrir a rota no Google Maps.
export const CATALOGO = [
  { id: "santo-amaro", nome: "Santo Amaro da Imperatriz", km: 34, min: 45, paradas: [], amb: ["natureza", "serra"], dest: "Santo Amaro da Imperatriz, SC",
    txt: "O mais perto da lista: porta de entrada da serra, com águas termais (Caldas da Imperatriz) e mata. Bom para um passeio curto de meio dia." },
  { id: "rancho-queimado", nome: "Rancho Queimado", km: 64, min: 75, paradas: [], amb: ["serra", "colonia"], dest: "Rancho Queimado, SC",
    txt: "Cidade pequena de serra, com clima mais fresco, cafés coloniais e produção de morango. Estrada de subida pela BR-282." },
  { id: "garopaba", nome: "Garopaba", km: 74, min: 80, paradas: [], amb: ["litoral"], dest: "Garopaba, SC",
    txt: "Vila de praia ao sul, pela BR-101 (há pedágio; a moto paga menos). Boa para um almoço de frente para o mar." },
  { id: "bombinhas", nome: "Bombinhas", km: 77, min: 85, paradas: [], amb: ["litoral"], dest: "Bombinhas, SC",
    txt: "Muitas praias de água clara, ao norte, quase todo o caminho em pista dupla pela BR-101." },
  { id: "praia-do-rosa", nome: "Praia do Rosa (Imbituba)", km: 82, min: 90, paradas: [], amb: ["litoral"], dest: "Praia do Rosa, Imbituba, SC",
    txt: "Uma das praias mais famosas do sul de SC, a uns 15 km de Garopaba. Dá para juntar as duas no mesmo dia." },
  { id: "balneario-camboriu", nome: "Balneário Camboriú", km: 84, min: 80, paradas: [], amb: ["litoral"], dest: "Balneário Camboriú, SC",
    txt: "Cidade de praia grande, ao norte pela BR-101. Movimentada: melhor ir fora de feriado." },
  { id: "alfredo-wagner", nome: "Alfredo Wagner", km: 108, min: 105, paradas: [], amb: ["serra", "natureza"], dest: "Alfredo Wagner, SC",
    txt: "Caminho de serra pela BR-282, passando por Santo Amaro e Rancho Queimado. Boa estrada para curtir a pilotagem." },
  { id: "laguna", nome: "Laguna", km: 109, min: 90, paradas: [], amb: ["litoral", "colonia"], dest: "Laguna, SC",
    txt: "Cidade histórica à beira da lagoa e do mar, ao sul pela BR-101." },
  { id: "blumenau", nome: "Blumenau", km: 153, min: 140, paradas: [{km:95,min:85,nome:"Itajaí ou Navegantes",obs:"Antes de pegar a BR-470 rumo ao Vale do Itajaí.",busca:"Itajaí, SC"}], amb: ["colonia"], dest: "Blumenau, SC",
    txt: "Cidade de colonização alemã, com casas em estilo enxaimel e cervejarias." },
  { id: "urubici", nome: "Urubici", km: 170, min: 180, paradas: [{km:108,min:105,nome:"Alfredo Wagner",obs:"Última cidade antes de a serra apertar: bom lugar para abastecer e descansar.",busca:"Alfredo Wagner, SC"}], amb: ["serra", "natureza"], dest: "Urubici, SC",
    txt: "Serra Catarinense: cachoeiras (Avencal, Barrinha), gruta de Nossa Senhora de Lourdes e fazendas de maçã. Dá bate e volta, mas o dia é longo. Serra com curvas fechadas e neblina: saia cedo." },
  { id: "pomerode", nome: "Pomerode", km: 172, min: 150, paradas: [{km:95,min:85,nome:"Itajaí ou Navegantes",obs:"Antes de pegar a BR-470 rumo ao Vale do Itajaí.",busca:"Itajaí, SC"}], amb: ["colonia"], dest: "Pomerode, SC",
    txt: "Cidade pequena de forte influência alemã, perto de Blumenau, com cervejaria e arquitetura típica." },
  // acima de 200 km: bate e fica
  { id: "rio-do-rastro", nome: "Serra do Rio do Rastro", km: 220, min: 200, paradas: [{km:128,min:100,nome:"Tubarão",obs:"Cidade grande na BR-101.",busca:"Tubarão, SC"},{km:172,min:140,nome:"Orleans",obs:"Sugestão: abastecer aqui antes da subida da serra.",opc:true,busca:"Orleans, SC"}], amb: ["serra"], dest: "Serra do Rio do Rastro, SC",
    txt: "A estrada mais famosa de SC: cerca de 24 km e 284 curvas pela SC-390, entre Lauro Müller (embaixo) e Bom Jardim da Serra (em cima). Mirante metálico perto do topo; melhor visibilidade entre 11h e 15h. Neblina e frio são comuns." },
  { id: "lages", nome: "Lages", km: 224, min: 230, paradas: [{km:64,min:70,nome:"Rancho Queimado",obs:"Cidade pequena na subida da BR-282.",busca:"Rancho Queimado, SC"},{km:160,min:150,nome:"Bom Retiro",obs:"Já na Serra Catarinense, no caminho para Lages.",busca:"Bom Retiro, SC"}], amb: ["serra", "colonia"], dest: "Lages, SC",
    txt: "Cidade da Serra Catarinense. O caminho passa por Santo Amaro, Rancho Queimado, Alfredo Wagner e Bom Retiro, tudo pela BR-282." },
  { id: "circuito-serra", nome: "Circuito da Serra: Urubici + Rio do Rastro", km: 470, min: 485, paradas: [{km:108,min:105,nome:"Alfredo Wagner",obs:"Primeira parada, antes de a serra apertar.",busca:"Alfredo Wagner, SC"},{km:170,min:180,nome:"Urubici",obs:"Fim do 1º dia, se dormirem na serra.",busca:"Urubici, SC"},{km:250,min:285,nome:"Bom Jardim da Serra (topo do Rio do Rastro)",obs:"Parada no alto da serra, depois do mirante.",busca:"Bom Jardim da Serra, SC"},{km:345,min:385,nome:"Tubarão",obs:"Volta pelo litoral: última parada antes de Florianópolis.",busca:"Tubarão, SC"}], amb: ["serra", "natureza"], dest: "Urubici, SC", aprox: true, circuito: true,
    txt: "Ida por Urubici (170 km), seguindo até a Serra do Rio do Rastro (cerca de 80 km a mais) e volta para Florianópolis pelo litoral (cerca de 220 km). Total aproximado, somando os trechos. Pede dormir fora: sugestão de 2 dias." }
];
const LIMITE_BV = 200;
const tipoDe = (d) => (d.km <= LIMITE_BV ? "bv" : "bf");
const NOME_TIPO = { bv: "Bate e volta", bf: "Bate e fica" };

let ctx = null, estado = new Map(), unsub = null, unsubD = null, custom = [];
const todos = () => [...CATALOGO, ...custom];
const achar = (id) => todos().find((x) => x.id === id);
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
  unsubD = onSnapshot(query(collection(ctx.db, "destinos")), (snap) => {
    custom = snap.docs.map((d) => ({ ...d.data(), id: d.id, custom: true })).sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
    ctx.resumo(resumoCartao());
    desenharMoto();
    if (aberto && !$("v-passeio").hidden) { if (achar(aberto)) desenharPasseio(); else ctx.voltar(); }
  }, () => {});
  ctx.resumo(resumoCartao());
}
export function pararPasseios() { unsub?.(); unsubD?.(); unsub = unsubD = null; estado = new Map(); custom = []; aberto = null; }
function resumoCartao() {
  const n = todos().filter((d) => !est(d.id).feito).length;
  const f = todos().length - n;
  return f ? `${n} para ir · ${f} já feito${f > 1 ? "s" : ""}` : `${n} destinos para ir`;
}

const resumoParadas = (d) => { const n = obrigatorias(d).length; return n ? `${n} parada${n > 1 ? "s" : ""}` : "sem parada"; };
const quemQuer = (id) => ["A", "N"].map((l) => `<span class="qd ${est(id).quer?.[l] ? "on" : ""}" title="${esc(nome(l))}">${l}</span>`).join("");
function cartao(d) {
  const e = est(d.id);
  const nota = e.feito ? ["A", "N"].filter((l) => e.notas?.[l]).map((l) => `<small>${esc(nome(l))}: ${estrela(e.notas[l])}</small>`).join("") : "";
  return `<button type="button" class="tc" data-p="${d.id}"><span class="capa sem pk"><b>${d.km}</b><i>km</i></span>
    <span class="tx"><b>${esc(d.nome)}</b><small>${NOME_TIPO[tipoDe(d)]} · ≈${fmtT(d.min)} · ${resumoParadas(d)}${d.aprox ? " · aprox." : ""}</small>
    <span class="pls">${d.amb.map((a) => `<span class="pl">${esc(AMB[a])}</span>`).join("")}</span>${nota}</span>
    ${e.feito ? "" : `<span class="qds">${quemQuer(d.id)}</span>`}</button>`;
}
const passa = (d) => (!fTipo || tipoDe(d) === fTipo) && (!fAmb || d.amb.includes(fAmb));
const listaAtual = () => {
  const l = todos().filter(passa);
  if (aba === "ir") return l.filter((d) => !est(d.id).feito).sort((a, b) => (Number(!!(est(b.id).quer?.A && est(b.id).quer?.N)) - Number(!!(est(a.id).quer?.A && est(a.id).quer?.N))) || a.km - b.km);
  if (aba === "dois") return l.filter((d) => !est(d.id).feito && est(d.id).quer?.A && est(d.id).quer?.N).sort((a, b) => a.km - b.km);
  return l.filter((d) => est(d.id).feito).sort((a, b) => (est(b.id).feitoEm || "").localeCompare(est(a.id).feitoEm || ""));
};
export function desenharMoto() {
  if (!ctx || !$("p-moto")) return;
  const faltam = todos().filter((d) => !est(d.id).feito).length;
  $("pm-sub").textContent = "Destinos para ir"; $("pm-total").textContent = String(faltam);
  document.querySelectorAll("#pm-abas button").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  $("pm-filtros").innerHTML = [["", "Todos"], ["bv", "Bate e volta"], ["bf", "Bate e fica"]].map(([k, n]) => `<button type="button" class="chip ${fTipo === k ? "on" : ""}" data-pt="${k}">${n}</button>`).join("")
    + Object.entries(AMB).map(([k, n]) => `<button type="button" class="chip ${fAmb === k ? "on" : ""}" data-pa="${fAmb === k ? "" : k}">${n}</button>`).join("");
  const l = listaAtual();
  const vazio = aba === "ir" ? "Nenhum destino com esses filtros." : aba === "dois" ? "Nada marcado pelos dois ainda. Abra um destino e marque quem quer ir." : "Ainda não marcaram nenhum passeio como feito.";
  $("pm-lista").innerHTML = l.length ? `<div class="glista">${l.map(cartao).join("")}</div>` : `<p class="vazio">${vazio}</p>`;
  $("pm-sortear").hidden = aba === "feitos";
  $("pm-rodape").textContent = "Km por estrada, a partir de Florianópolis. Até 200 km é bate e volta; acima disso, bate e fica. Tempos de moto são estimados, sem trânsito.";
}

/* ---------- detalhe ---------- */
export function abrirPasseio(id) { aberto = id; desenharPasseio(); ctx.mostrar("passeio"); }
function desenharPasseio() {
  const d = achar(aberto); if (!d) return; const e = est(d.id);
  $("pd-nome").textContent = d.nome;
  $("pd-meta").innerHTML = `<b>${d.km} km${d.aprox ? " (aprox.)" : ""} por estrada · ≈${fmtT(d.min)} de moto</b><small>${NOME_TIPO[tipoDe(d)]} · saindo de Florianópolis</small><span class="pls">${d.amb.map((a) => `<span class="pl">${esc(AMB[a])}</span>`).join("")}</span>`;
  $("pd-txt").textContent = d.txt || "";
  $("pd-viagem").innerHTML = htmlViagem(d);
  $("pd-excluir").hidden = !d.custom; $("pd-excluir").textContent = "Excluir este destino";
  $("pd-rota").href = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent("Florianópolis, SC")}&destination=${encodeURIComponent(destinoTexto(d))}&travelmode=driving`;
  $("pd-quem-bloco").hidden = !!e.feito;
  $("pd-quem").innerHTML = ["A", "N"].map((l) => `<button type="button" class="qb ${e.quer?.[l] ? "on" : ""}" data-q="${l}"><span class="quem">${l}</span>${esc(nome(l))} ${e.quer?.[l] ? "quer ir" : "não marcou"}</button>`).join("");
  $("pd-notas-bloco").hidden = !e.feito;
  $("pd-notas").innerHTML = ["A", "N"].map((l) => `<div class="nt"><b>${esc(nome(l))}</b><span class="estrelas">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-nl="${l}" data-n="${n}" aria-label="${n} estrela(s) para ${esc(nome(l))}" class="${(e.notas?.[l] || 0) >= n ? "on" : ""}">★</button>`).join("")}</span></div>`).join("");
  $("pd-feito").textContent = e.feito ? "Voltar para a lista" : "Já fomos aqui";
  $("pd-feito").className = "btn grande " + (e.feito ? "contorno" : "amarelo");
}
function htmlViagem(d) {
  const ob = obrigatorias(d), tr = trechos(d), n = ob.length;
  const ida = d.min + n * PAUSA;
  const volta = d.circuito ? "" : ` · ida e volta ≈${fmtT(2 * d.min + 2 * n * PAUSA)} na moto`;
  let h = `<h2 class="sec">Tempo e paradas</h2><div class="caixa viagem"><p class="resumo-v"><b>≈${fmtT(d.min)} de moto</b>, ≈${fmtT(ida)} com ${n ? n + " parada" + (n > 1 ? "s" : "") + " de " + PAUSA + " min" : "uma pausa para esticar"}${volta}.<small>Sem trânsito. Nunca mais de ${PARADA_MAX / 60} h seguidas.</small></p><ol class="linha-v"><li class="pt ini"><b>Saída</b><small>Florianópolis</small></li>`;
  let i = 0, ant = 0;
  for (const p of d.paradas || []) {
    const lk = linkPostos(p);
    const leg = p.opc ? "" : `<li class="leg">${fmtT(tr[i++])} de moto</li>`;
    h += `${leg}<li class="pt ${p.opc ? "opc" : "par"}"><b>${p.opc ? "Parada sugerida" : n > 1 ? `${i}ª parada` : "Parada"} · ${esc(p.nome)}</b><small>km ≈${p.km} · ≈${fmtT(p.min)} desde a saída</small>${p.obs ? `<small>${esc(p.obs)}</small>` : ""}${lk ? `<a class="lk" href="${esc(lk)}" target="_blank" rel="noopener noreferrer">Ver postos perto</a>` : ""}<a class="lk" href="${esc(linkWaze(p))}" target="_blank" rel="noopener noreferrer">Waze até aqui</a></li>`;
    ant = p.min;
  }
  h += `<li class="leg">${fmtT(tr[i])} de moto${n ? "" : " no total"}</li><li class="pt fim"><b>Chegada</b><small>${esc(d.nome)}${d.custom ? "" : ""} · km ${d.km}</small></li></ol>`;
  h += `<a class="btn amarelo grande" href="${esc(linkGoogleRota(d))}" target="_blank" rel="noopener noreferrer">Seguir no Google Maps</a><a class="btn contorno grande" href="${esc(linkWazeDestino(d))}" target="_blank" rel="noopener noreferrer">Seguir no Waze${d.circuito ? " (até a 1ª parada)" : ""}</a><p class="nota peq">O Waze aceita um destino por vez: vá de parada em parada, tocando no próximo link a cada trecho. O Google Maps leva a rota inteira de uma vez.</p>${d.linkLugar ? `<a class="btn contorno grande" href="${esc(d.linkLugar)}" target="_blank" rel="noopener noreferrer">Abrir o lugar no Google Maps</a>` : ""}`;
  if (!n) h += `<p class="nota peq">O trecho todo tem menos de 2 h: não precisa de parada obrigatória. Pare quando o corpo pedir.</p>`;
  h += `<p class="nota peq">${d.custom ? "Tempo e paradas calculados pela rota e podem variar. " : "Km e tempos aproximados (estimativa pela rota). "}Para os postos de verdade, toque em "Ver postos perto".</p></div>`;
  return h;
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
  $("pm-novo").addEventListener("click", abrirNovo);
  $("np-voltar").addEventListener("click", () => ctx.voltar());
  $("np-amb").addEventListener("click", (e) => { const b = e.target.closest("[data-na]"); if (!b) return; ambNovo.has(b.dataset.na) ? ambNovo.delete(b.dataset.na) : ambNovo.add(b.dataset.na); desenharAmbNovo(); });
  $("np-calcular").addEventListener("click", calcularNovo);
  $("np-ler").addEventListener("click", lerLinkNovo);
  $("np-link").addEventListener("input", () => { pontoLink = null; });
  $("np-salvar").addEventListener("click", salvarNovo);
  $("pd-excluir").addEventListener("click", async () => {
    const d = achar(aberto); if (!d?.custom) return;
    if (Date.now() - tocouExcluir > 4000) { tocouExcluir = Date.now(); $("pd-excluir").textContent = "Toque de novo para excluir"; setTimeout(() => { if (!$("pd-excluir").hidden) $("pd-excluir").textContent = "Excluir este destino"; }, 4000); return; }
    tocouExcluir = 0;
    try { await deleteDoc(doc(ctx.db, "destinos", d.id)); ctx.aviso("Destino excluído."); } catch { ctx.aviso("Não consegui excluir agora."); }
  });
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
/* ---------- novo destino ---------- */
let calc = null, ambNovo = new Set(), tocouExcluir = 0, pontoLink = null, pontoCalc = null, destTexto = "";
const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "destino";
function abrirNovo() {
  calc = null; ambNovo = new Set(); pontoLink = null; pontoCalc = null; destTexto = "";
  ["np-link", "np-nome", "np-txt", "np-km", "np-h", "np-m"].forEach((i) => ($(i).value = ""));
  $("np-res").innerHTML = ""; $("np-debug").innerHTML = ""; $("np-erro").hidden = true; $("np-manual").open = false; $("np-calcular").disabled = false; $("np-salvar").disabled = false;
  desenharAmbNovo(); ctx.mostrar("novopasseio");
}
const desenharAmbNovo = () => { $("np-amb").innerHTML = Object.entries(AMB).map(([k, n]) => `<button type="button" class="chip ${ambNovo.has(k) ? "on" : ""}" data-na="${k}">${n}</button>`).join(""); };
const erroNovo = (t) => { $("np-erro").textContent = t; $("np-erro").hidden = !t; };
function previa(r) {
  const n = r.paradas.length;
  $("np-res").innerHTML = `<div class="caixa viagem"><p class="resumo-v"><b>${r.km} km · ≈${fmtT(r.min)} de moto</b>${r.manual ? " (informado por vocês)" : ""}<small>${n ? n + " parada" + (n > 1 ? "s" : "") + " pelo caminho" : "Não precisa de parada obrigatória"}</small></p>${n ? `<ol class="linha-v">${r.paradas.map((p) => `<li class="pt par"><b>${esc(p.nome)}</b><small>km ≈${p.km} · ≈${fmtT(p.min)} desde a saída</small></li>`).join("")}</ol>` : ""}</div>`;
}
async function calcularNovo() {
  const t = $("np-nome").value.trim(); erroNovo("");
  if (t.length < 3) { erroNovo("Digite a cidade e o estado, por exemplo: Treviso, SC."); return; }
  $("np-calcular").disabled = true; $("np-res").innerHTML = '<p class="nota">Calculando a rota e as paradas… pode levar alguns segundos.</p>';
  try { pontoCalc = null; if (!pontoLink) pontoCalc = await acharTexto(t); const pt = pontoLink || pontoCalc; calc = await calcularRota(pt); previa(calc); $("np-res").insertAdjacentHTML("beforeend", `${pt && pt.rotulo ? `<p class="nota peq">Lugar encontrado: ${esc(pt.rotulo)}</p>` : ""}${pt && pt.preciso === false ? '<p class="nota peq">Achei só a região do lugar: km e tempo valem até lá. No Maps e no Waze o app usa o endereço escrito.</p>' : ""}${calc.km > 600 ? `<p class="erro">Esse lugar fica a ${calc.km} km de Florianópolis. Confira se é o lugar certo: coloque a cidade e o estado depois do nome.</p>` : ""}`); }
  catch (e) {
    calc = null; $("np-res").innerHTML = "";
    erroNovo(e.message === "nao-achei" ? "Não achei esse lugar. Confira o nome e coloque o estado (ex.: Treviso, SC), ou informe o km e o tempo abaixo." : "Não consegui calcular a rota agora. Informe o km e o tempo abaixo (veja no Google Maps) que eu monto as paradas.");
    $("np-manual").open = true;
  }
  $("np-calcular").disabled = false;
}
async function lerLinkNovo() {
  erroNovo(""); pontoLink = null; destTexto = ""; calc = null; $("np-res").innerHTML = "";
  const r = lerLinkGoogle($("np-link").value);
  if (r.erro) {
    erroNovo({ "sem-link": "Cole aqui o link do Google Maps do lugar.", curto: "Esse é um link curto do Google (maps.app.goo.gl) e o app não consegue abri-lo. Abra o lugar no Maps pelo navegador e copie o link da barra de endereço, ou digite o nome abaixo. Se preferir, me mande o link na conversa que eu cadastro.", "nao-google": "Esse link não é do Google Maps.", "sem-lugar": "Não achei um lugar nesse link. Tente o link de um ponto marcado no mapa." }[r.erro]);
    return;
  }
  if (r.lat != null) pontoLink = { lat: Number(r.lat.toFixed(5)), lon: Number(r.lon.toFixed(5)) };
  if (r.nome && !$("np-nome").value.trim()) $("np-nome").value = r.nome.slice(0, 60);
  if (!$("np-nome").value.trim()) $("np-nome").value = "Lugar do mapa";
  ctx.aviso(pontoLink ? "Lugar encontrado no link." : "Nome encontrado no link.");
  await calcularNovo();
}
// Chamado quando o casal usa Compartilhar > Fumigas no celular.
export async function novoDeCompartilhamento(dados) {
  abrirNovo();
  const r = lerCompartilhado(dados);
  const cru = (s) => esc(String(s || "(vazio)").slice(0, 300));
  $("np-debug").innerHTML = `<details class="manual"><summary>O que o Google enviou</summary><p class="nota peq">Título: ${cru(dados.title)}<br>Texto: ${cru(dados.text)}<br>Link: ${cru(dados.url)}</p></details>`;
  if (r.urlOriginal) $("np-link").value = r.urlOriginal;
  if (!r.nome && !r.mapa) { erroNovo("O Google mandou só o link, sem o nome do lugar. Tente compartilhar pelo app Google Maps (abra o lugar no Maps, toque em Compartilhar e escolha Fumigas), que costuma mandar o nome e o endereço. Ou digite o nome do lugar com a cidade (ex.: Bombordo Bistrô, Bombinhas, SC) e toque em “Calcular rota e paradas”."); return; }
  $("np-nome").value = r.nome;
  destTexto = [r.nome, r.endereco].filter(Boolean).join(", ").slice(0, 200);
  $("np-res").innerHTML = '<p class="nota">Lendo o que você compartilhou…</p>';
  try { pontoLink = r.mapa ? { lat: Number(r.mapa.lat.toFixed(5)), lon: Number(r.mapa.lon.toFixed(5)) } : await acharLugar(r.nome, r.endereco); }
  catch { pontoLink = null; }
  if (!pontoLink && !r.endereco) { // só o nome: sem a cidade o mapa não acha; pede a cidade
    $("np-res").innerHTML = "";
    erroNovo(`Achei o nome “${r.nome}”, mas não o lugar no mapa. Acrescente a cidade depois do nome (ex.: ${r.nome}, Bombinhas, SC) e toque em “Calcular rota e paradas”.`);
    $("np-nome").value = r.nome + ", "; $("np-nome").focus();
    return;
  }
  await calcularNovo();
}
const linkDoLugar = () => { const v = ($("np-link").value.match(/https?:\/\/[^\s]+/) || [""])[0]; return /^https:\/\/(maps\.app\.goo\.gl|share\.google|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps)/.test(v) ? v.slice(0, 300) : ""; };
async function salvarNovo() {
  const nome = $("np-nome").value.trim(); erroNovo("");
  if (nome.length < 3) { erroNovo("Digite o nome do destino."); return; }
  if (!ambNovo.size) { erroNovo("Marque pelo menos um tipo de lugar."); return; }
  let r = calc;
  const km = Number($("np-km").value.replace(",", ".")), min = (Number($("np-h").value) || 0) * 60 + (Number($("np-m").value) || 0);
  if (km > 0 && min > 0) r = { km: Math.round(km), min: Math.round(min / 5) * 5 || 5, paradas: paradasPorTempo(Math.round(km), Math.round(min / 5) * 5 || 5), manual: true };
  if (!r) { erroNovo("Toque em “Calcular rota e paradas” ou informe o km e o tempo."); return; }
  const id = `${slug(nome)}-${Date.now().toString(36).slice(-4)}`;
  const doc_ = { nome, dest: (destTexto && destTexto.includes(",")) ? destTexto : nome, km: r.km, min: r.min, paradas: JSON.parse(JSON.stringify(r.paradas)), amb: [...ambNovo], ...(linkDoLugar() ? { linkLugar: linkDoLugar() } : {}), ...(((pontoLink || pontoCalc) && (pontoLink || pontoCalc).preciso !== false) ? { lat: (pontoLink || pontoCalc).lat, lon: (pontoLink || pontoCalc).lon } : {}), txt: $("np-txt").value.trim().slice(0, 400), criadoEm: Date.now(), autor: euLetra() };
  $("np-salvar").disabled = true;
  try { await setDoc(doc(ctx.db, "destinos", id), doc_); ctx.aviso("Destino adicionado."); aba = "ir"; ctx.voltar(); abrirPasseio(id); }
  catch { erroNovo("Não consegui salvar agora. Tente de novo."); $("np-salvar").disabled = false; }
}

export const dadosPasseios = () => ({ passeios: [...estado.entries()].map(([id, v]) => ({ id, ...v })), destinos: custom });
