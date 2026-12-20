/* Service Worker do Gabarito Fácil V3 — funcionamento 100% offline */
const CACHE_NAME = 'gabarito-facil-v7';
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

// Interceptação de requisições: nunca faz cache de APIs externas (Google Apps Script)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const urlReq = new URL(event.request.url);

  // Nunca intercepta requisições para Google Apps Script ou origens externas
  if (
    urlReq.origin !== self.location.origin ||
    urlReq.hostname.includes('script.google.com') ||
    urlReq.hostname.includes('script.googleusercontent.com')
  ) {
    return;
  }

  // Navegação com ?api=...: busca na rede com fallback para ./index.html sem guardar a query no cache
  if (event.request.mode === 'navigate' && urlReq.searchParams.has('api')) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((respostaEmCache) => {
      if (respostaEmCache) {
        return respostaEmCache;
      }

      return fetch(event.request)
        .then((respostaRede) => {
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
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
