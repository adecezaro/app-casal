// Configuração PÚBLICA do Firebase (não é senha). A proteção real são as regras do Firestore,
// que só deixam entrar os dois e-mails autorizados.
export const firebaseConfig = {
  apiKey: "AIzaSyDx0eY0eI3TNlZDNMa2u9DYdlwyVgwsJrY",
  authDomain: "app-casal-52cf6.firebaseapp.com",
  projectId: "app-casal-52cf6",
  messagingSenderId: "96797916361",
  appId: "1:96797916361:web:d58b228fd0f286799f2118"
};

// Quem pode usar o app (precisa ser igual ao que está nas regras do Firestore).
export const PESSOAS = {
  "adecezaro@gmail.com": { nome: "Anderson", inicial: "A" },
  "nicoleoliveiracosta91@gmail.com": { nome: "Nicole", inicial: "N" }
};
