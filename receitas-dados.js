// Receitas cadastradas pelo Eduardo a partir dos links que o Anderson manda.
// n = nome na receita | q = quantidade | d = nome do ingrediente na Despensa | gosto = "a gosto" (não impede de fazer).
// passos vazio = o app mostra o botão "Ver o post" com o link da fonte.
export const RECEITAS = [
  {
    id: "creme-abobora-sobrecoxa", nome: "Creme de abóbora com sobrecoxa",
    fonte: "Pinterest · Cozinha Prática", link: "https://br.pinterest.com/pin/1062708843343263647/",
    ing: [
      { n: "Bacon", q: "200 g", d: "Bacon" },
      { n: "Sobrecoxas de frango", q: "500 g", d: "Frango" },
      { n: "Cebola roxa grande", q: "1", d: "Cebola" },
      { n: "Alho-poró", q: "1", d: "Alho-poró" },
      { n: "Abóbora cabotiá assada", q: "1/2", d: "Abóbora" },
      { n: "Requeijão", q: "200 g", d: "Requeijão" },
      { n: "Leite", q: "250 ml", d: "Leite" },
      { n: "Cheiro-verde", q: "a gosto", d: "Cheiro-verde", gosto: true },
      { n: "Sal", q: "a gosto", d: "Sal", gosto: true },
      { n: "Pimenta-do-reino", q: "a gosto", d: "Pimenta-do-reino", gosto: true },
      { n: "Páprica e páprica defumada", q: "a gosto", d: "Páprica", gosto: true }
    ],
    passos: []
  },
  {
    id: "batatonese-bacon", nome: "Batatonese de bacon",
    fonte: "Pinterest · Cozinha Prática", link: "https://br.pinterest.com/pin/1062708843346993006/",
    ing: [
      { n: "Batatas", q: "1,5 kg", d: "Batata" },
      { n: "Bacon", q: "300 g", d: "Bacon" },
      { n: "Ovos cozidos", q: "3", d: "Ovos" },
      { n: "Creme de leite", q: "1 caixinha", d: "Creme de leite" },
      { n: "Alho", q: "4 dentes", d: "Alho" }
    ],
    passos: []
  }
];
