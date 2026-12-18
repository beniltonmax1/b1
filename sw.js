/* Service Worker do Gabarito Fácil — funcionamento 100% offline */
const CACHE_NAME = 'gabarito-facil-v2';
const ARQUIVOS_ESSENCIAIS = [
  './',
  './index.html',
  './styles.css',
  './omr.js',
  './app.js',
  './manifest.json',
  './icon.svg'
];

// Instalação: faz cache imediato de todos os arquivos estáticos do aplicativo
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ARQUIVOS_ESSENCIAIS))
  );
  self.skipWaiting();
});

// Ativação: remove caches de versões antigas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((chaves) =>
      Promise.all(
        chaves
          .filter((chave) => chave !== CACHE_NAME)
          .map((chave) => caches.delete(chave))
      )
    )
  );
  self.clients.claim();
});

// Interceptação de requisições: estratégia Cache-First com fallback para rede
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Não intercepta requisições externas (como Google Apps Script) para evitar cache ou bloqueios
  const urlReq = new URL(event.request.url);
  if (urlReq.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((respostaEmCache) => {
      if (respostaEmCache) {
        return respostaEmCache;
      }

      return fetch(event.request)
        .then((respostaRede) => {
          // Armazena apenas respostas válidas da mesma origem
          if (
            respostaRede &&
            respostaRede.status === 200 &&
            respostaRede.type === 'basic'
          ) {
            const copia = respostaRede.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, copia);
            });
          }
          return respostaRede;
        })
        .catch(() => {
          // Se estiver offline e navegando para a página principal, entrega index.html
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
