const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const PAGE_PATHS = ['/', '/projects.html', '/music.html', '/about.html'];
const pageCache = new Map();
const viewCache = new Map();
const SPOTIFY_EMBED = 'open.spotify.com/embed/';
const FX_SETTLE_MS = 1500;
const EMBED_IDLE_TIMEOUT_MS = 2000;

let embedsArmed = false;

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

function parkEmbeds(root) {
  root.querySelectorAll('iframe').forEach((frame) => {
    const src = frame.getAttribute('src') || frame.getAttribute('data-src') || '';
    if (!src.includes(SPOTIFY_EMBED)) return;
    if (!frame.getAttribute('data-src')) frame.setAttribute('data-src', src);
    if (frame.getAttribute('src')) frame.removeAttribute('src');
    frame.classList.remove('is-ready');
    frame.closest('.music-embed')?.classList.remove('is-ready');
    delete frame.dataset.embedReady;
  });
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

function hydrateEmbeds(root) {
  if (!root || !embedsArmed) return;
  root.querySelectorAll('iframe[data-src]').forEach((frame) => {
    if (frame.closest('main[hidden]')) return;
    const next = frame.getAttribute('data-src');
    if (!next) return;
    if (frame.getAttribute('src') === next) {
      if (frame.dataset.embedReady === '1') revealEmbed(frame);
      return;
    }
    revealEmbed(frame);
    frame.setAttribute('src', next);
  });
}

function armEmbeds() {
  if (embedsArmed) return;
  embedsArmed = true;
  hydrateEmbeds(document.querySelector('main:not([hidden])') || document);
}

function playerNearViewport() {
  const embed = document.querySelector('main:not([hidden]) .music-embed');
  if (!embed) return false;
  const rect = embed.getBoundingClientRect();
  return rect.bottom >= -80 && rect.top <= (window.innerHeight + 80);
}

function afterFirstPaint(callback) {
  let started = false;
  const run = () => {
    if (started) return;
    started = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(callback);
    });
  };
  const painted = () => performance.getEntriesByType('paint').some((entry) => (
    entry.name === 'first-paint' || entry.name === 'first-contentful-paint'
  ));
  if (painted()) {
    run();
    return;
  }
  try {
    const observer = new PerformanceObserver(() => {
      if (!painted()) return;
      observer.disconnect();
      run();
    });
    observer.observe({ type: 'paint', buffered: true });
  } catch {
    run();
    return;
  }
  setTimeout(run, 400);
}

function scheduleEmbedHydration() {
  const onInteract = () => armEmbeds();
  window.addEventListener('pointerdown', onInteract, { once: true, passive: true });
  window.addEventListener('keydown', onInteract, { once: true });
  window.addEventListener('scroll', () => {
    if (window.scrollY < 8 && window.scrollX < 8) return;
    if (playerNearViewport()) armEmbeds();
  }, { passive: true });

  const startIdleHydration = () => {
    afterFirstPaint(() => {
      if (embedsArmed) return;
      const hydrateWhenIdle = () => {
        if (embedsArmed) return;
        armEmbeds();
      };
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(hydrateWhenIdle, { timeout: EMBED_IDLE_TIMEOUT_MS });
      } else {
        window.setTimeout(hydrateWhenIdle, EMBED_IDLE_TIMEOUT_MS);
      }
    });
  };

  if (document.readyState === 'complete') startIdleHydration();
  else window.addEventListener('load', startIdleHydration, { once: true });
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
  parkEmbeds(main);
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
  hydrateEmbeds(view.main);
  if (push) history.pushState({ path }, '', fetchPath(path));
}

async function navigateTo(path, { push }) {
  armEmbeds();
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

parkEmbeds(document);
rememberCurrentView();
scheduleDecorativeFx();
scheduleEmbedHydration();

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
