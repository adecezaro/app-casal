import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut,
  setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, PESSOAS } from "./firebase-config.js";
import { iniciarNotas, pararNotas, ligarTelaNotas, baixarCopia, desenharNotas } from "./notas.js";
import { iniciarCofrinhos, pararCofrinhos, ligarTelasCofrinhos, dadosCofrinhos } from "./cofrinhos.js";
import { iniciarPasseios, pararPasseios, ligarTelasPasseios, desenharMoto, dadosPasseios, novoDeCompartilhamento } from "./passeios.js";
import { iniciarDespensa, pararDespensa, ligarTelasDespensa, desenharReceitas, dadosDespensa } from "./despensa.js";
import { iniciarReceitas, pararReceitas, ligarTelasReceitas, abrirReceitas, atualizar as atualizarReceitas, dadosReceitas } from "./receitas.js";
import { iniciarDescobrir, pararDescobrir, ligarTelasDescobrir, dadosDescobrir } from "./descobrir.js";
import { iniciarSeries, pararSeries, ligarTelasSeries, desenharSeries, dadosSeries } from "./series.js";
import { iniciarContas, pararContas, ligarTelaContas, desenharContas, dadosContas } from "./contas.js";

// Compartilhar > Fumigas (Android): guarda o que chegou e limpa o endereço; o app usa depois do login e da trava.
{ const q = new URLSearchParams(location.search);
  if (q.has("title") || q.has("text") || q.has("url")) {
    try { sessionStorage.setItem("fumigas-share", JSON.stringify({ title: q.get("title") || "", text: q.get("text") || "", url: q.get("url") || "" })); } catch {}
    try { history.replaceState(null, "", location.pathname); } catch {}
  } }
const VERSAO_APP = "3.11";
const $ = (id) => document.getElementById(id);
const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);

/* ---------- Tema (escuro por padrão) ---------- */
function aplicarTema(t) {
  const tema = ["escuro", "claro", "auto"].includes(t) ? t : "escuro";
  document.documentElement.dataset.tema = tema;
  const claro = tema === "claro" || (tema === "auto" && matchMedia("(prefers-color-scheme: light)").matches);
  document.querySelector('meta[name="theme-color"]').content = "#FDC913";
  document.querySelectorAll("#seg-tema button").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.tema === tema)));
  return claro;
}
const temaSalvo = () => { try { return localStorage.getItem("tema") || "escuro"; } catch { return "escuro"; } };
aplicarTema(temaSalvo());

/* ---------- Telas ---------- */
const TELAS = ["carregando", "login", "recusado", "trava", "app", "nota", "gasto", "meta", "metaform", "mov", "acerto", "conta", "contaform", "sbusca", "stitulo", "ssorteio", "descobrir", "passeio", "novopasseio", "dcat", "receita"];
let versaoNova = false; // há versão nova do app esperando; recarrega ao voltar para a tela principal (nunca no meio de uma edição)
function mostrar(nome) {
  if (versaoNova && nome === "app") { location.reload(); return; }
  TELAS.forEach((t) => ($("v-" + t).hidden = t !== nome)); window.scrollTo(0, 0);
}
let toastTimer;
function aviso(txt) {
  const el = $("aviso-topo"); el.textContent = txt; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), 2600);
}

/* ---------- Digital (WebAuthn, só como trava local) ---------- */
const CHAVE_CRED = "credDigital";
const b64 = {
  para: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  de: (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
};
const digitalAtiva = () => { try { return !!localStorage.getItem(CHAVE_CRED); } catch { return false; } };
const digitalSuportada = async () =>
  !!(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false)));

async function cadastrarDigital(user) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Fumigas" },
      user: { id: new TextEncoder().encode(user.uid).slice(0, 64), name: user.email, displayName: user.displayName || user.email },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60000
    }
  });
  localStorage.setItem(CHAVE_CRED, b64.para(cred.rawId));
}

async function pedirDigital() {
  const id = localStorage.getItem(CHAVE_CRED);
  if (!id) return true;
  await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: "public-key", id: b64.de(id), transports: ["internal"] }],
      userVerification: "required",
      timeout: 60000
    }
  });
  return true;
}

let usuario = null;
let recusado = false; // e-mail recusado: mantém a tela de aviso
let liberado = false; // já passou pela trava nesta abertura

async function tentarDestravar() {
  const erro = $("trava-erro"); erro.hidden = true;
  try {
    await pedirDigital();
    liberado = true;
    entrarNoApp();
  } catch (e) {
    erro.textContent = "Não deu certo. Toque em “Tentar de novo” ou use o PIN do celular.";
    erro.hidden = false;
  }
}
$("b-digital").addEventListener("click", tentarDestravar);
// O celular já oferece o PIN/padrão na própria janela da digital; este botão abre essa janela.
$("b-pin").addEventListener("click", tentarDestravar);

/* ---------- Login ---------- */
const emailPermitido = (u) => !!u && u.emailVerified === true && Object.hasOwn(PESSOAS, (u.email || "").toLowerCase());

$("b-entrar").addEventListener("click", async () => {
  const erro = $("login-erro"); erro.hidden = true;
  const btn = $("b-entrar"); btn.disabled = true;
  try {
    await setPersistence(auth, browserLocalPersistence);
    const prov = new GoogleAuthProvider();
    prov.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, prov);
  } catch (e) {
    if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      erro.textContent = e.code === "auth/unauthorized-domain"
        ? "Este endereço ainda não foi autorizado no Firebase."
        : e.code === "auth/popup-blocked"
          ? "O celular bloqueou a janela do Google. Libere pop-ups para este app e tente de novo."
          : "Não consegui entrar. Tente de novo.";
      erro.hidden = false;
    }
  } finally { btn.disabled = false; }
});

$("b-outra").addEventListener("click", () => { recusado = false; mostrar("login"); });
$("b-sair").addEventListener("click", async () => {
  liberado = false;
  await signOut(auth);
});

onAuthStateChanged(auth, async (u) => {
  usuario = u;
  if (!u) { liberado = false; pararNotas(); pararContas(); pararCofrinhos(); pararSeries(); pararDescobrir(); pararPasseios(); pararDespensa(); pararReceitas(); if (!recusado) mostrar("login"); return; }
  if (!emailPermitido(u)) {
    $("recusado-email").textContent = u.email || "";
    recusado = true;
    await signOut(auth);
    mostrar("recusado");
    return;
  }
  recusado = false;
  if (digitalAtiva() && !liberado) { mostrar("trava"); tentarDestravar(); return; }
  entrarNoApp();
});

/* ---------- Início ---------- */
const SVG = {
  series: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M4 10.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM10 12.2v5.6l4.8-2.8z"/><path d="M3.6 4.9l15.2-2.9.9 4.3-15.2 2.9z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  notas: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7 2.5h6.6L19.5 8.4V19a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 19V5A2.5 2.5 0 0 1 7 2.5zM8.4 11.2a.9.9 0 0 0 0 1.8h7.2a.9.9 0 0 0 0-1.8zm0 3.6a.9.9 0 0 0 0 1.8h7.2a.9.9 0 0 0 0-1.8zm0 3.6a.9.9 0 0 0 0 1.8h4a.9.9 0 0 0 0-1.8z"/></svg>',
  contas: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M6 2.5h12a1.5 1.5 0 0 1 1.5 1.5v17.2l-2.7-1.7-2.4 1.7-2.4-1.7-2.4 1.7-2.4-1.7-2.7 1.7V4A1.5 1.5 0 0 1 6 2.5zM12 6.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zM8.6 10.9a.9.9 0 0 0 0 1.8h6.8a.9.9 0 0 0 0-1.8zM12 14.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/></svg>'
};
const FUNCOES = [
  { id: "receitas", nome: "Receitas", sub: "Carregando…", icone: '<span class="mk" style="--m:url(icons/chef.png)"></span>' },
  { id: "series", nome: "Séries e filmes", sub: "Carregando…", icone: SVG.series },
  { id: "moto", nome: "Passeios de moto", sub: "Carregando…", icone: '<span class="mk" style="--m:url(icons/moto.png)"></span>' },
  { id: "notas", nome: "Anotações", sub: "Carregando…", icone: SVG.notas },
  { id: "contas", nome: "Contas", sub: "Carregando…", icone: SVG.contas }
];
const SETA = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';

function desenharInicio() {
  $("cartoes").innerHTML = FUNCOES.map((f, i) =>
    `<button type="button" class="cartao ${i % 2 === 0 ? "y" : "k"}" data-f="${f.id}">
       <span class="ib">${f.icone}</span>
       <span class="tx"><b>${f.nome}</b><small>${f.sub}</small></span>
       <span class="ir">${SETA}</span>
     </button>`).join("");
}
$("cartoes").addEventListener("click", (e) => {
  const c = e.target.closest(".cartao"); if (!c) return;
  if (c.dataset.f === "notas") { ir("notas"); return; }
  if (c.dataset.f === "contas") { ir("contas"); return; }
  if (c.dataset.f === "series") { ir("series"); return; }
  if (c.dataset.f === "moto") { ir("moto"); return; }
  if (c.dataset.f === "receitas") { ir("receitas"); return; }
  aviso("Essa função chega em breve.");
});

function saudacao(nome) {
  const h = new Date().getHours();
  const s = h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  return `${s}, ${nome}`;
}

/* ---------- Ajustes ---------- */
function desenharAjustes() {
  const eu = PESSOAS[(usuario.email || "").toLowerCase()];
  $("conta-nome").textContent = eu.nome;
  $("conta-email").textContent = usuario.email;
  $("lista-pessoas").innerHTML = Object.entries(PESSOAS).map(([email, p]) =>
    `<div class="linha"><span class="eu">${p.inicial}</span><span class="tx"><b>${p.nome}</b><small>${email}</small></span></div>`).join("");
  $("versao").textContent = `Versão ${VERSAO_APP}`;
  $("t-digital").checked = digitalAtiva();
  verificarBanco();
}

async function verificarBanco() {
  const el = $("db-status"); el.textContent = "Verificando…";
  try {
    await getDoc(doc(db, "sistema", "teste")); // existir ou não não importa: o que vale é as regras deixarem ler
    el.textContent = "Conectado e liberado para você";
  } catch (e) {
    el.textContent = e.code === "permission-denied" ? "Bloqueado pelas regras de segurança" : "Sem conexão agora";
  }
}

$("seg-tema").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tema]"); if (!b) return;
  try { localStorage.setItem("tema", b.dataset.tema); } catch {}
  aplicarTema(b.dataset.tema);
});

$("t-digital").addEventListener("change", async (e) => {
  const chk = e.target;
  if (chk.checked) {
    if (!(await digitalSuportada())) {
      chk.checked = false;
      aviso("Este celular não tem digital ou tela bloqueada configurada.");
      return;
    }
    try { await cadastrarDigital(usuario); liberado = true; aviso("Digital ativada."); }
    catch { chk.checked = false; aviso("Não ativei a digital."); }
  } else {
    try { localStorage.removeItem(CHAVE_CRED); } catch {}
    aviso("Digital desativada.");
  }
});

/* ---------- Navegação ---------- */
function ir(pagina) {
  $("p-inicio").hidden = pagina !== "inicio";
  $("p-notas").hidden = pagina !== "notas";
  $("p-contas").hidden = pagina !== "contas";
  $("p-series").hidden = pagina !== "series";
  $("p-moto").hidden = pagina !== "moto";
  $("p-receitas").hidden = pagina !== "receitas";
  $("p-ajustes").hidden = pagina !== "ajustes";
  document.querySelector(".barra").hidden = ["notas", "contas", "series", "moto", "receitas"].includes(pagina);
  document.querySelectorAll(".aba").forEach((a) => a.classList.toggle("on", a.dataset.ir === (["notas", "contas", "series", "moto", "receitas"].includes(pagina) ? "inicio" : pagina)));
  if (pagina === "inicio") desenharInicio();
  if (pagina === "ajustes") desenharAjustes();
  if (pagina === "notas") desenharNotas();
  if (pagina === "contas") desenharContas();
  if (pagina === "series") desenharSeries();
  if (pagina === "moto") desenharMoto();
  if (pagina === "receitas") abrirReceitas();
  window.scrollTo(0, 0);
}
document.querySelector(".barra").addEventListener("click", (e) => {
  const a = e.target.closest(".aba"); if (a) ir(a.dataset.ir);
});

function contagemNotas(n) {
  FUNCOES.find((f) => f.id === "notas").sub = n === 0 ? "Nenhuma ainda" : n === 1 ? "1 nota dos dois" : `${n} notas dos dois`;
  if (!$("p-inicio").hidden) desenharInicio();
}
$("n-voltar").addEventListener("click", () => ir("inicio"));
$("c-voltar").addEventListener("click", () => ir("inicio"));
$("j-voltar").addEventListener("click", () => ir("inicio"));
$("s-voltar").addEventListener("click", () => ir("inicio"));
$("pm-voltar").addEventListener("click", () => ir("inicio"));
$("r-voltar").addEventListener("click", () => ir("inicio"));
$("rc-voltar").addEventListener("click", () => { mostrar("app"); });
$("dc-voltar").addEventListener("click", () => { mostrar("app"); });

/* ---------- Botão "voltar" do celular ----------
   Cada tela já tem seu botão voltar no topo. O voltar do celular aperta esse mesmo botão,
   então os dois fazem exatamente a mesma coisa.
   O Chrome ignora entradas de histórico criadas sem toque do usuário. Por isso o app mantém uma entrada de histórico
   para cada nível de tela (Início, função, tela aberta), criadas só depois de um toque, e acerta a quantidade a cada mudança de tela.
   Na tela Início, o primeiro voltar avisa e o segundo sai do app. */
const VOLTAR_DA_TELA = { nota: "e-voltar", gasto: "g-voltar", conta: "q-voltar", contaform: "z-voltar", meta: "m-voltar", metaform: "f-voltar", mov: "v-voltar", acerto: "a-voltar", sbusca: "b-voltar", stitulo: "st-voltar", ssorteio: "ss-voltar", descobrir: "d-voltar", passeio: "pd-voltar", novopasseio: "np-voltar", dcat: "dc-voltar", receita: "rc-voltar" };
const VOLTAR_DA_PAGINA = { notas: "n-voltar", contas: "c-voltar", series: "s-voltar", moto: "pm-voltar", receitas: "r-voltar", ajustes: "j-voltar" };
const TELAS_FUNDAS = ["contaform", "metaform", "mov"]; // abrem de dentro de outra tela
function botaoVoltarAtual() {
  for (const [t, b] of Object.entries(VOLTAR_DA_TELA)) if (!$("v-" + t).hidden) return $(b);
  if ($("v-app").hidden) return null; // carregando, login, trava: não mexe
  for (const [p, b] of Object.entries(VOLTAR_DA_PAGINA)) if (!$("p-" + p).hidden) return $(b);
  return null; // Início
}
// 0 = fora do app (login, trava); 1 = Início; 2 = uma função; 3 = tela aberta; 4 = tela dentro de tela
function nivelAtual() {
  for (const t of Object.keys(VOLTAR_DA_TELA)) if (!$("v-" + t).hidden) return TELAS_FUNDAS.includes(t) ? 4 : 3;
  if ($("v-app").hidden) return 0;
  return botaoVoltarAtual() ? 2 : 1;
}
let empilhadas = 0, silencio = false, podeSair = false, tocou = false, agendado = 0;
function acertarHistorico() {
  agendado = 0;
  if (!tocou && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return; // sem toque ainda: o Chrome ignoraria
  const n = nivelAtual();
  try {
    if (n > empilhadas) { for (let i = empilhadas; i < n; i++) history.pushState({ fumigas: i + 1 }, ""); empilhadas = n; }
    else if (n < empilhadas) { const k = empilhadas - n; empilhadas = n; silencio = true; setTimeout(() => (silencio = false), 600); history.go(-k); }
  } catch { /* sem histórico: o voltar do topo continua funcionando */ }
}
const agendar = () => { if (!agendado) agendado = setTimeout(acertarHistorico, 0); };
["click", "pointerup", "touchend", "keydown"].forEach((ev) => document.addEventListener(ev, () => { tocou = true; agendar(); }, true));
new MutationObserver((lista) => { if (lista.some((m) => /^[vp]-/.test(m.target.id || ""))) agendar(); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden"] }); // só mudanças de tela
window.addEventListener("popstate", () => {
  if (silencio) { silencio = false; return; } // foi o próprio app acertando o histórico
  empilhadas = Math.max(0, empilhadas - 1);
  const b = botaoVoltarAtual();
  if (b) { b.click(); agendar(); return; }
  if ($("v-app").hidden) return;
  if (podeSair) return; // segundo voltar seguido no Início: o celular fecha o app
  podeSair = true; setTimeout(() => (podeSair = false), 2500);
  aviso("Toque em voltar de novo para sair.");
});
$("b-copia").addEventListener("click", () => baixarCopia({ ...dadosContas(), ...dadosCofrinhos(), ...dadosSeries(), ...dadosDescobrir(), ...dadosPasseios(), ...dadosDespensa(), ...dadosReceitas() }));
ligarTelaContas();
ligarTelasCofrinhos();
ligarTelasSeries();
ligarTelasDescobrir();
ligarTelasPasseios();
ligarTelasDespensa();
ligarTelasReceitas();
ligarTelaNotas();

function entrarNoApp() {
  const eu = PESSOAS[(usuario.email || "").toLowerCase()];
  iniciarNotas({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario, contagem: contagemNotas,
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  iniciarCofrinhos({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario, redesenhar: () => desenharContas(),
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  iniciarSeries({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario,
    resumo: (t) => { FUNCOES.find((f) => f.id === "series").sub = t; if (!$("p-inicio").hidden) desenharInicio(); },
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  iniciarPasseios({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario,
    resumo: (t) => { FUNCOES.find((f) => f.id === "moto").sub = t; if (!$("p-inicio").hidden) desenharInicio(); },
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  iniciarReceitas({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario,
    resumo: (t) => { FUNCOES.find((f) => f.id === "receitas").sub = t; if (!$("p-inicio").hidden) desenharInicio(); },
    mostrar: (t) => mostrar(t)
  });
  iniciarDespensa({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario,
    mudou: () => atualizarReceitas(),
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  iniciarDescobrir();
  iniciarContas({
    db, pessoas: PESSOAS, aviso, usuario: () => usuario,
    resumo: (t) => { FUNCOES.find((f) => f.id === "contas").sub = t; if (!$("p-inicio").hidden) desenharInicio(); },
    mostrar: (t) => mostrar(t), voltar: () => { mostrar("app"); }
  });
  $("saudacao").textContent = saudacao(eu.nome);
  desenharInicio();
  ir("inicio");
  mostrar("app");
  let pendente = null;
  try { pendente = JSON.parse(sessionStorage.getItem("fumigas-share") || "null"); sessionStorage.removeItem("fumigas-share"); } catch {}
  if (pendente) setTimeout(() => { ir("moto"); novoDeCompartilhamento(pendente); }, 50);
}

/* ---------- Instalação no celular (cache dos arquivos do app) ---------- */
if ("serviceWorker" in navigator) {
  const tinhaControle = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!tinhaControle) return; // primeira instalação: não precisa recarregar
    versaoNova = true;
    if (!$("v-app").hidden && $("v-nota").hidden) location.reload(); // já está na tela principal: atualiza agora
  });
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
