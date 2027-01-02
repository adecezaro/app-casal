// Tempo de viagem, paradas e cálculo de rota para novos destinos.
// Serviços gratuitos e sem chave: Nominatim (acha o lugar), OSRM (traça a rota por estrada), ambos do OpenStreetMap.
// Só vai o nome do destino digitado. Nenhum dado pessoal é enviado.
export const PARADA_MAX = 120;   // o casal não aguenta mais de 2 h seguidas na moto
export const PLANEJA = 110;      // o plano usa 1h50 para sobrar folga na hora de achar o posto
export const PAUSA = 15;         // minutos por parada, para estimar o tempo total
export const ORIGEM = { lat: -27.5954, lon: -48.548, nome: "Florianópolis, SC" };

export const fmtT = (m) => {
  m = Math.max(0, Math.round(m / 5) * 5);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`) : `${r} min`;
};
export const nParadas = (min) => Math.max(0, Math.ceil(min / PLANEJA) - 1);
export const obrigatorias = (d) => (d.paradas || []).filter((p) => !p.opc);
export const trechos = (d) => {
  const pts = [{ min: 0 }, ...obrigatorias(d), { min: d.min }];
  return pts.slice(1).map((p, i) => p.min - pts[i].min);
};
export const linkPostos = (p) => p.lat != null
  ? `https://www.google.com/maps/search/posto+de+gasolina/@${p.lat},${p.lon},13z`
  : p.busca ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("posto de gasolina perto de " + p.busca)}` : "";

// Paradas sem nome de cidade (quando o casal informa km e tempo na mão): divide o tempo em partes iguais.
export function paradasPorTempo(km, min) {
  const n = nParadas(min);
  return Array.from({ length: n }, (_, i) => {
    const f = (i + 1) / (n + 1);
    return { km: Math.round(km * f), min: Math.round((min * f) / 5) * 5, nome: `Parada perto do km ${Math.round(km * f)}` };
  });
}

async function json(url, ms = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const dist = (a, b) => { // metros entre dois pontos [lon, lat]
  const R = 6371000, rad = Math.PI / 180, dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const pontoNaRota = (coords, fracao) => { // ponto a uma fração da distância total
  const acum = [0];
  for (let i = 1; i < coords.length; i++) acum.push(acum[i - 1] + dist(coords[i - 1], coords[i]));
  const alvo = acum[acum.length - 1] * fracao;
  let i = acum.findIndex((a) => a >= alvo); if (i < 0) i = coords.length - 1;
  return { lon: coords[i][0], lat: coords[i][1] };
};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const nomeLugar = (j) => { const a = j?.address || {}; return a.city || a.town || a.village || a.municipality || a.county || ""; };

// Acha o destino, traça a rota por estrada, estima o tempo de moto e sugere as paradas (cidade perto do ponto).
export async function calcularRota(alvo) { // alvo: texto do lugar, ou { lat, lon } quando veio de um link do Google
  let dest;
  if (alvo && typeof alvo === "object") dest = { lat: Number(alvo.lat), lon: Number(alvo.lon) };
  else {
    const g = await json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(alvo)}`);
    if (!g.length) throw new Error("nao-achei");
    dest = { lat: Number(g[0].lat), lon: Number(g[0].lon) };
  }
  const r = await json(`https://router.project-osrm.org/route/v1/driving/${ORIGEM.lon},${ORIGEM.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson`);
  const rota = r.routes?.[0]; if (!rota) throw new Error("sem-rota");
  const km = Math.round(rota.distance / 1000);
  const min = Math.max(5, Math.round((rota.duration / 60) * 1.1 / 5) * 5); // rota de carro + 10% para a moto
  const n = nParadas(min), paradas = [];
  for (let i = 1; i <= n; i++) {
    const f = i / (n + 1), p = pontoNaRota(rota.geometry.coordinates, f);
    let nome = "";
    try { await pausa(1100); nome = nomeLugar(await json(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=pt-BR&lat=${p.lat}&lon=${p.lon}`, 8000)); } catch { /* segue sem o nome */ }
    paradas.push({ km: Math.round(km * f), min: Math.round((min * f) / 5) * 5, nome: nome || `Parada perto do km ${Math.round(km * f)}`, lat: Number(p.lat.toFixed(4)), lon: Number(p.lon.toFixed(4)) });
  }
  return { km, min, paradas };
}

/* ---------- seguir a rota no Google Maps e no Waze ---------- */
// O Google Maps aceita paradas no meio do caminho (até 9). O Waze aceita um destino por vez.
const FLORIPA = "Florianópolis, SC";
const lugarParada = (p) => p.lat != null && p.lon != null ? `${p.lat},${p.lon}` : (p.busca || `${p.nome}, SC`);
export const paradasCircuito = ["Alfredo Wagner, SC", "Urubici, SC", "Bom Jardim da Serra, SC", "Tubarão, SC"];

const destinoTexto = (d) => (d.lat != null && d.lon != null ? `${d.lat},${d.lon}` : d.dest);
// Rota completa, sem origem: o Maps parte da posição atual do celular.
export function linkGoogleRota(d) {
  const destino = d.circuito ? FLORIPA : destinoTexto(d);
  const pts = d.circuito ? paradasCircuito : obrigatorias(d).map(lugarParada);
  const wp = pts.slice(0, 9);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}${wp.length ? `&waypoints=${encodeURIComponent(wp.join("|"))}` : ""}&travelmode=driving`;
}
// Waze: um destino só. Com lat/lon usa ll=; senão procura pelo texto.
export const linkWaze = (alvo) => {
  if (alvo && alvo.lat != null && alvo.lon != null) return `https://waze.com/ul?ll=${alvo.lat},${alvo.lon}&navigate=yes`;
  const texto = typeof alvo === "string" ? alvo : (alvo.busca || `${alvo.nome}, SC`);
  return `https://waze.com/ul?q=${encodeURIComponent(texto)}&navigate=yes`;
};
// Destino final no Waze (circuito: a 1ª parada).
export const linkWazeDestino = (d) => linkWaze(d.circuito ? (obrigatorias(d)[0] || d.dest) : (d.lat != null && d.lon != null ? d : d.dest));
export { destinoTexto };

/* ---------- ler um link do Google Maps ---------- */
// Entende links completos (google.com/maps/place/Nome/@lat,lon ... !3dlat!4dlon, ?q=, /maps/search/Nome).
// Links curtos (maps.app.goo.gl) não dá para abrir de dentro do app: o navegador bloqueia.
const ehCoord = (s) => /^\s*-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$/.test(s);
const dec = (s) => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s.replace(/\+/g, " "); } };
export function lerLinkGoogle(texto) {
  const m = String(texto || "").match(/https?:\/\/[^\s]+/);
  if (!m) return { erro: "sem-link" };
  let u; try { u = new URL(m[0]); } catch { return { erro: "sem-link" }; }
  const h = u.hostname.replace(/^www\./, "");
  if (h === "maps.app.goo.gl" || h === "goo.gl" || h === "g.co") return { erro: "curto" };
  if (!/(^|\.)google\.[a-z.]+$/.test(h)) return { erro: "nao-google" };
  const tudo = u.pathname + u.search + u.hash;
  let nome = "", lat = null, lon = null;
  const pin = tudo.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/), meio = tudo.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const alvo = pin || meio; if (alvo) { lat = Number(alvo[1]); lon = Number(alvo[2]); }
  const seg = u.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/);
  if (seg) nome = dec(seg[1]);
  const q = u.searchParams.get("q") || u.searchParams.get("query") || u.searchParams.get("destination") || "";
  if (!nome && q) nome = dec(q);
  if (ehCoord(nome)) { const [a, b] = nome.split(","); lat = Number(a); lon = Number(b); nome = ""; }
  if (lat == null && !nome) return { erro: "sem-lugar" };
  if (lat != null && (Math.abs(lat) > 90 || Math.abs(lon) > 180)) return { erro: "sem-lugar" };
  return { nome: nome.trim(), lat, lon };
}

/* ---------- receber um compartilhamento do Google (Android: Compartilhar > Fumigas) ---------- */
// O Google envia o nome do lugar, o endereço e um link curto. O link o app não abre; o nome e o endereço, sim.
export function lerCompartilhado({ title = "", text = "", url = "" }) {
  const tudo = [title, text, url].filter(Boolean).join("\n");
  const urls = tudo.match(/https?:\/\/[^\s]+/g) || [];
  const mapa = urls.map(lerLinkGoogle).find((x) => !x.erro);
  const linhas = [...new Set(tudo.replace(/https?:\/\/[^\s]+/g, "\n").split(/\n+/).map((s) => s.trim()).filter(Boolean))];
  const nome = ((mapa && mapa.nome) || linhas[0] || "").slice(0, 60);
  const endereco = linhas.filter((l) => l !== nome).join(", ").replace(/,\s*Brasil$/i, "");
  return { nome, endereco, mapa: mapa && mapa.lat != null ? mapa : null, urlOriginal: urls[0] || "" };
}
const ABREV = [[/\bR\.\s/g, "Rua "], [/\bAv\.\s/g, "Avenida "], [/\bRod\.\s/g, "Rodovia "], [/\bEst\.\s/g, "Estrada "], [/\bTv\.\s/g, "Travessa "], [/\bAl\.\s/g, "Alameda "], [/\bPç\.\s/g, "Praça "]];
const quebrarEndereco = (end) => {
  let e = ABREV.reduce((s, [a, b]) => s.replace(a, b), end || "").replace(/,?\s*\d{5}-?\d{3}/, "");
  const ufs = [...e.matchAll(/([^,]+?)\s+-\s+([A-Z]{2})\b/g)], u = ufs[ufs.length - 1];
  const rua = (e.split(",")[0] || "").replace(/\s+-\s+.*/, "").trim();
  const num = (e.match(/,\s*(\d+)\b/) || [])[1] || "";
  return { rua, num, cidade: u ? u[1].trim() : "", uf: u ? u[2] : "" };
};
// Procura o ponto no mapa, do mais preciso (nome + cidade, rua + número) até a cidade. "preciso" = achou rua ou lugar, não só a cidade.
const SC_BOX = "&viewbox=-53.9,-25.9,-48.3,-29.4&bounded=1";
export async function acharLugar(nome, endereco) {
  const { rua, num, cidade, uf } = quebrarEndereco(endereco), regiao = [cidade, uf].filter(Boolean).join(", ");
  const tentativas = [];
  if (nome && regiao) tentativas.push([`${nome}, ${regiao}`, true]);
  if (rua && num && regiao) tentativas.push([`${num} ${rua}, ${regiao}`, true]);
  if (rua && regiao) tentativas.push([`${rua}, ${regiao}`, true]);
  if (!regiao && nome) tentativas.push([nome, true, SC_BOX]); // só dentro de Santa Catarina: sem a cidade, procurar no Brasil todo acha lugar de outro estado
  if (regiao) tentativas.push([regiao, false]);
  for (let i = 0; i < tentativas.length; i++) {
    const [q, preciso, extra = ""] = tentativas[i];
    try {
      if (i) await pausa(1100);
      const g = await json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR${extra}&q=${encodeURIComponent(q)}`, 9000);
      if (g.length && (!preciso || Number(g[0].place_rank || 30) >= 16)) return { lat: Number(Number(g[0].lat).toFixed(5)), lon: Number(Number(g[0].lon).toFixed(5)), preciso, rotulo: String(g[0].display_name || "").slice(0, 120) };
    } catch { /* tenta a próxima */ }
  }
  throw new Error("nao-achei");
}

// Texto digitado ou colado ("Bombordo Bistrô, Bombinhas, SC"): tenta o texto inteiro e depois tira o começo, até sobrar só a cidade.
// Sem estado no texto, procura só dentro de Santa Catarina (a maioria dos passeios); com estado, procura no Brasil.
const TEM_ESTADO = /\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b|santa catarina|rio grande do sul|paran[áa]|s[ãa]o paulo|minas gerais|uruguai/i;
export async function acharTexto(texto) {
  const partes = String(texto || "").split(",").map((s) => s.trim()).filter(Boolean);
  let primeira = true;
  for (let i = 0; i < Math.min(partes.length, 4); i++) {
    const sub = partes.slice(i).join(", ");
    if (sub.length <= 2) break; // sobrou só o estado: não serve
    // Sem estado no texto: primeiro dentro de SC (onde a maioria dos passeios fica); se não achar, no Brasil todo.
    // Assim "Hotel X, Curitiba" acha Curitiba em vez de uma rua ou loteamento "Curitiba" de SC.
    const buscas = TEM_ESTADO.test(sub) ? [""] : [SC_BOX, ""];
    for (const extra of buscas) {
      try {
        if (!primeira) await pausa(1100);
        primeira = false;
        const g = await json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR${extra}&q=${encodeURIComponent(sub)}`, 9000);
        // Quando sobrou só a cidade (depois de tirar o nome do lugar), aceita só cidade/bairro, não rua nem loteamento.
        if (g.length && (i === 0 || Number(g[0].place_rank || 30) <= 20)) return { lat: Number(Number(g[0].lat).toFixed(5)), lon: Number(Number(g[0].lon).toFixed(5)), preciso: i === 0, rotulo: String(g[0].display_name || "").slice(0, 120) };
      } catch { /* tenta a próxima */ }
    }
  }
  throw new Error("nao-achei");
}
