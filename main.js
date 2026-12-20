const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const PAGE_PATHS = ['/', '/projects.html', '/music.html', '/about.html'];
const pageCache = new Map();
const viewCache = new Map();
const SPOTIFY_PRECONNECT = 'https://open.spotify.com';
const SPOTIFY_ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
const FX_SETTLE_MS = 1500;

let spotifyPreconnected = false;

function normalizePath(href) {
  try {
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (url.pathname === '/index.html' || url.pathname === '/') return '/';
    if (PAGE_PATHS.includes(url.pathname)) return url.pathname;
    return null;
  } catch {
    return null;
  }
}

function fetchPath(path) {
  return path === '/' ? '/' : path;
}

function currentPath() {
  return normalizePath(window.location.pathname) || '/';
}

function preconnectSpotify() {
  if (spotifyPreconnected) return;
  spotifyPreconnected = true;
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = SPOTIFY_PRECONNECT;
  document.head.appendChild(link);
}

function visiblePlayer(root) {
  const scope = root || document.querySelector('main:not([hidden])') || document;
  return scope.querySelector('.music-embed');
}

function revealEmbed(frame) {
  const embed = frame.closest('.music-embed');
  const show = () => {
    frame.classList.add('is-ready');
    embed?.classList.add('is-ready');
  };
  if (frame.dataset.embedReady === '1') {
    show();
    return;
  }
  const onLoad = () => {
    frame.dataset.embedReady = '1';
    requestAnimationFrame(() => {
      requestAnimationFrame(show);
    });
  };
  frame.addEventListener('load', onLoad, { once: true });
}

function stagePlayerLoad(embed) {
  if (!embed || embed.dataset.embedStage) return;
  if (embed.closest('main[hidden]')) return;
  const src = embed.getAttribute('data-embed-src');
  if (!src) return;
  embed.dataset.embedStage = 'queued';
  preconnectSpotify();

  requestAnimationFrame(() => {
    const frame = document.createElement('iframe');
    embed.dataset.embedStage = 'created';
    requestAnimationFrame(() => {
      frame.title = embed.getAttribute('data-embed-title') || 'Vibration, Vol. 1 on Spotify';
      frame.width = '100%';
      frame.height = embed.getAttribute('data-embed-height') || '352';
      frame.frameBorder = '0';
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('allow', SPOTIFY_ALLOW);
      frame.setAttribute('loading', 'eager');
      frame.setAttribute('src', src);
      embed.dataset.embedStage = 'attributed';
      requestAnimationFrame(() => {
        embed.appendChild(frame);
        revealEmbed(frame);
        embed.dataset.embedStage = 'mounted';
      });
    });
  });
}

function scheduleVisiblePlayer(root) {
  const embed = visiblePlayer(root);
  if (embed) stagePlayerLoad(embed);
}

function afterFirstPaint(callback) {
  let started = false;
  const run = () => {
    if (started) return;
    started = true;
    callback();
  };
  const painted = () => performance.getEntriesByType('paint').some((entry) => (
    entry.name === 'first-paint' || entry.name === 'first-contentful-paint'
  ));
  if (painted()) {
    requestAnimationFrame(run);
    return;
  }
  try {
    const observer = new PerformanceObserver(() => {
      if (!painted()) return;
      observer.disconnect();
      requestAnimationFrame(run);
    });
    observer.observe({ type: 'paint', buffered: true });
  } catch {
    requestAnimationFrame(run);
    return;
  }
  setTimeout(() => requestAnimationFrame(run), 400);
}

function enableDecorativeFx() {
  document.documentElement.classList.add('fx-ready');
}

function scheduleDecorativeFx() {
  if (reduceMotion) return;
  window.setTimeout(enableDecorativeFx, FX_SETTLE_MS);
}

async function loadPage(path) {
  if (pageCache.has(path)) return pageCache.get(path);
  const pending = fetch(fetchPath(path), { credentials: 'same-origin' }).then((res) => {
    if (!res.ok) throw new Error(`Failed to load ${path}`);
    return res.text();
  });
  pageCache.set(path, pending);
  try {
    return await pending;
  } catch (err) {
    pageCache.delete(path);
    throw err;
  }
}

function rememberCurrentView() {
  const path = currentPath();
  const main = document.querySelector('main');
  if (!main) return;
  viewCache.set(path, { title: document.title, main });
}

async function ensureView(path) {
  if (viewCache.has(path)) return viewCache.get(path);
  const html = await loadPage(path);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sourceMain = doc.querySelector('main');
  if (!sourceMain) throw new Error(`Missing main for ${path}`);
  const main = document.importNode(sourceMain, true);
  main.querySelectorAll('noscript').forEach((node) => node.remove());
  main.hidden = true;
  const footer = document.querySelector('.footer');
  if (footer) footer.before(main);
  else document.body.appendChild(main);
  const view = { title: doc.title, main };
  viewCache.set(path, view);
  return view;
}

function setActiveTab(path) {
  document.querySelectorAll('.tab').forEach((tab) => {
    const tabPath = normalizePath(tab.getAttribute('href'));
    tab.classList.toggle('active', tabPath === path);
  });
}

function showView(path, { push }) {
  const view = viewCache.get(path);
  if (!view) return;
  viewCache.forEach((cached, cachedPath) => {
    cached.main.hidden = cachedPath !== path;
  });
  document.title = view.title;
  setActiveTab(path);
  window.scrollTo(0, 0);
  scheduleVisiblePlayer(view.main);
  if (push) history.pushState({ path }, '', fetchPath(path));
}

async function navigateTo(path, { push }) {
  await ensureView(path);
  showView(path, { push });
}

async function warmViews() {
  for (const path of PAGE_PATHS) {
    try {
      await ensureView(path);
    } catch {
      // Keep navigation resilient if a prefetch fails.
    }
  }
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a.tab, a.logo');
  if (!link) return;
  const path = normalizePath(link.getAttribute('href'));
  if (!path) return;
  event.preventDefault();
  if (currentPath() === path && viewCache.has(path) && !viewCache.get(path).main.hidden) {
    window.scrollTo(0, 0);
    return;
  }
  navigateTo(path, { push: true }).catch(() => {
    window.location.href = link.href;
  });
});

window.addEventListener('popstate', () => {
  navigateTo(currentPath(), { push: false }).catch(() => {
    window.location.reload();
  });
});

rememberCurrentView();
scheduleDecorativeFx();
afterFirstPaint(() => {
  scheduleVisiblePlayer();
});

function startDeferredBoot() {
  const warm = () => { warmViews(); };
  const kick = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(warm, { timeout: 1200 });
    } else {
      window.setTimeout(warm, 200);
    }
  };
  afterFirstPaint(kick);
}

if (document.readyState === 'complete') {
  startDeferredBoot();
} else {
  window.addEventListener('load', startDeferredBoot, { once: true });
}
