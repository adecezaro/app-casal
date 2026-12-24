// Resumo do mês (somente leitura): total gasto, quem pagou, categorias e acertos.
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
export const mesISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
export function moverMes(mes, delta) { const [y, m] = mes.split("-").map(Number); return mesISO(new Date(y, m - 1 + delta, 1)); }
const mesTxt = (mes) => { const [y, m] = mes.split("-").map(Number); const t = new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t[0].toUpperCase() + t.slice(1); };
const linhaBarra = (rot, v, max, total, cor) =>
  `<div class="rb"><div class="rb-t"><span>${esc(rot)}</span><b>${brl(v)}${total ? ` · ${Math.round((v / total) * 100)}%` : ""}</b></div><span class="prog"><i style="width:${max ? Math.round((v / max) * 100) : 0}%;background:${cor}"></i></span></div>`;

export function htmlResumo({ gastos, acertos, mes, nome, saldoTxt }) {
  const doMes = gastos.filter((g) => (g.data || "").startsWith(mes));
  const nav = `<div class="mesnav"><button type="button" data-mes="-1" aria-label="Mês anterior">‹</button><b>${esc(mesTxt(mes))}</b><button type="button" data-mes="1" aria-label="Próximo mês">›</button></div>`;
  const doAcerto = acertos.filter((a) => mesISO(new Date(ms(a.criadoEm))) === mes);
  const pagos = doAcerto.filter((a) => a.tipo !== "parcial").reduce((s, a) => s + (a.valor || 0), 0)
    + doAcerto.filter((a) => a.tipo === "parcial").reduce((s, a) => s + (a.valor || 0), 0);
  const acerto = `<h3 class="rot">Acertos</h3><div class="caixa"><div class="linha"><span class="tx"><b>Pago entre vocês neste mês</b></span><b>${brl(pagos)}</b></div>
    <div class="linha"><span class="tx"><b>Em aberto agora</b></span><b>${esc(saldoTxt)}</b></div></div>`;
  if (!doMes.length) return nav + `<p class="vazio">Nenhum gasto em ${esc(mesTxt(mes))}.</p>` + acerto;
  const total = doMes.reduce((s, g) => s + g.valor, 0);
  const porQuem = { A: 0, N: 0 };
  doMes.forEach((g) => { porQuem[g.pagoPor] = (porQuem[g.pagoPor] || 0) + g.valor; });
  const cats = {};
  doMes.forEach((g) => { const k = g.categoria || "Sem categoria"; cats[k] = (cats[k] || 0) + g.valor; });
  const lista = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const maxQ = Math.max(porQuem.A, porQuem.N), maxC = lista[0][1];
  return nav
    + `<div class="caixa total-mes"><small>Total gasto no mês</small><strong>${brl(total)}</strong><small>${doMes.length} gasto(s)</small></div>`
    + `<h3 class="rot">Quem pagou</h3><div class="caixa">${linhaBarra(nome("A"), porQuem.A, maxQ, total, "#FDC913")}${linhaBarra(nome("N"), porQuem.N, maxQ, total, "#F2F2F2")}</div>`
    + `<h3 class="rot">Por categoria</h3><div class="caixa">${lista.map(([k, v]) => linhaBarra(k, v, maxC, total, "#FDC913")).join("")}</div>`
    + acerto;
}
