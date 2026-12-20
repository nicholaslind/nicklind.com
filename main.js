const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!reduceMotion) {
  document.addEventListener('mousemove', (e) => {
    const x = (e.clientX / window.innerWidth - 0.5) * 20;
    const y = (e.clientY / window.innerHeight - 0.5) * 20;
    document.querySelectorAll('.orbit span').forEach((s, i) => {
      s.style.transform = `translate(${x * (i + 1) * 0.3}px, ${y * (i + 1) * 0.3}px)`;
    });
  });
}

const PAGE_PATHS = ['/', '/projects.html', '/music.html', '/about.html'];
const pageCache = new Map();
const viewCache = new Map();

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

if ('requestIdleCallback' in window) {
  requestIdleCallback(() => { warmViews(); }, { timeout: 1200 });
} else {
  setTimeout(() => { warmViews(); }, 0);
}
