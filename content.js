(() => {
  const { DEFAULTS, parseNext, normalizeChannel, titleLooksAI, videoIdFromHref } = globalThis.NoAI;

  const PARALLEL = 5;
  const DAY = 864e5;
  const TTL_AI = 90 * DAY;
  const TTL_CLEAN = 7 * DAY; // the author may add the label later
  const CACHE_MAX = 5000;

  const HOME = 'ytd-browse[page-subtype="home"] ytd-rich-item-renderer';
  const WATCH = [
    'ytd-watch-next-secondary-results-renderer yt-lockup-view-model',
    'ytd-watch-next-secondary-results-renderer ytd-compact-video-renderer',
    'ytd-watch-next-secondary-results-renderer ytm-shorts-lockup-view-model',
    'a.ytp-videowall-still', 'a.ytp-modern-videowall-still', // end screen grid
  ].join(',');
  const SEARCH = ['ytd-video-renderer', 'yt-lockup-view-model', 'ytm-shorts-lockup-view-model']
    .map((s) => 'ytd-search ' + s).join(',');

  let settings = { ...DEFAULTS };
  let blocked = new Set();
  const verdicts = new Map(); // id → { ai, channel, t }
  const hiddenIds = new Set();
  let countTimer = 0;
  function countHidden(id) {
    if (hiddenIds.has(id)) return;
    hiddenIds.add(id);
    sendCount();
  }

  // Number on the extension badge.
  function sendCount() {
    if (countTimer) return;
    countTimer = setTimeout(() => {
      countTimer = 0;
      // After an extension update the old script stays on the page without chrome.runtime.
      if (chrome.runtime?.id) chrome.runtime.sendMessage({ hidden: hiddenIds.size }).catch(() => {});
    }, 100);
  }

  const cards = new Map(); // element → id: YouTube reuses cards for other videos

  // ---------- video check ----------
  const queue = [];
  const pending = new Map();
  let running = 0;
  let pausedUntil = 0;

  function check(id) {
    if (verdicts.has(id)) return Promise.resolve(verdicts.get(id));
    if (!pending.has(id)) {
      pending.set(id, new Promise((resolve) => { queue.push({ id, resolve }); }));
      pump();
    }
    return pending.get(id);
  }

  function pump() {
    while (running < PARALLEL && queue.length) {
      const { id, resolve } = queue.shift();
      running++;
      load(id).catch(() => null).then((v) => {
        running--;
        pending.delete(id);
        if (v) verdicts.set(id, v);
        resolve(v); // null — unknown, leave the card alone
        pump();
      });
    }
  }

  async function load(id) {
    const key = 'v:' + id;
    const saved = (await chrome.storage.local.get(key))[key];
    if (saved && Date.now() - saved.t < (saved.ai ? TTL_AI : TTL_CLEAN)) return saved;
    if (Date.now() < pausedUntil) return null;

    // No cookies: the request is not tied to the account and does not affect watch history.
    const res = await fetch('/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20251201.01.00', hl: 'en' } },
        videoId: id,
      }),
    });
    if (!res.ok) {
      if (res.status === 429 || res.status === 403) pausedUntil = Date.now() + 60e3;
      return null;
    }
    const parsed = parseNext(await res.json());
    if (!parsed) return null;
    const v = { ...parsed, t: Date.now() };
    chrome.storage.local.set({ [key]: v });
    return v;
  }

  async function pruneCache() {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith('v:'));
    if (keys.length <= CACHE_MAX) return;
    keys.sort((a, b) => all[a].t - all[b].t);
    chrome.storage.local.remove(keys.slice(0, keys.length - CACHE_MAX / 2));
  }

  // ---------- cards ----------
  function cardVideoId(el) {
    if (el.matches('a')) return videoIdFromHref(el.getAttribute('href'));
    if (el.querySelector('ytd-ad-slot-renderer')) return '';
    return videoIdFromHref(el.querySelector('a[href*="/watch?"], a[href*="/shorts/"]')?.getAttribute('href'));
  }

  function cardTitle(el) {
    const h = el.querySelector('h3');
    return h?.title || h?.textContent || el.querySelector('#video-title')?.textContent || el.getAttribute('aria-label') || '';
  }

  function cardChannel(el) {
    return normalizeChannel(el.querySelector('a[href^="/@"]')?.getAttribute('href'));
  }

  function isAI(el, id) {
    const v = verdicts.get(id);
    return !!v?.ai
      || (settings.byTitle && titleLooksAI(cardTitle(el)))
      || blocked.has(v?.channel) || blocked.has(cardChannel(el));
  }

  function render(el) {
    const id = cards.get(el);
    if (id && settings.enabled && isAI(el, id)) {
      if (el.dataset.noai !== settings.mode) el.dataset.noai = settings.mode;
      countHidden(id);
    } else if (el.dataset.noai) {
      delete el.dataset.noai;
    }
  }

  // Only check what is about to appear on screen.
  const near = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      const id = cards.get(target);
      if (id) check(id).then(() => { if (cards.get(target) === id) render(target); });
    }
  }, { rootMargin: '1500px 0px' });

  function scan() {
    scanTimer = 0;
    for (const el of cards.keys()) {
      if (!el.isConnected) { near.unobserve(el); cards.delete(el); }
    }
    const selector = settings.search ? `${HOME},${WATCH},${SEARCH}` : `${HOME},${WATCH}`;
    const found = new Set(settings.enabled ? document.querySelectorAll(selector) : []);
    for (const el of cards.keys()) {
      if (!found.has(el)) { near.unobserve(el); cards.delete(el); render(el); }
    }
    for (const el of found) {
      const id = cardVideoId(el);
      if (cards.get(el) === id) continue;
      cards.set(el, id);
      render(el); // clears the old mark and applies title and cache right away
      near.unobserve(el);
      if (id && !el.dataset.noai) near.observe(el);
    }
    onRoute();
  }

  let scanTimer = 0;
  function scheduleScan() {
    if (!scanTimer) scanTimer = setTimeout(scan, 150);
  }

  // ---------- Shorts feed ----------
  let shortId = '';
  const shortsSeen = [];

  function onRoute() {
    const id = location.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1] || '';
    if (id === shortId) return;
    const previous = shortId;
    shortId = id;
    if (!id) { shortsSeen.length = 0; return; }

    const from = shortsSeen.indexOf(previous);
    let at = shortsSeen.indexOf(id);
    if (at < 0) at = shortsSeen.push(id) - 1;
    // The user opened the first Short on purpose, so do not skip it.
    if (!previous || !settings.enabled || !settings.shorts) return;

    const back = at < from;
    check(id).then((v) => {
      if (shortId !== id || !v || !(v.ai || blocked.has(v.channel))) return;
      countHidden(id);
      document.querySelector(back ? '#navigation-button-up button' : '#navigation-button-down button')?.click();
    });
  }

  // ---------- settings and popup ----------
  function applySettings(stored) {
    settings = { ...DEFAULTS, ...stored };
    blocked = new Set(settings.channels.map(normalizeChannel).filter(Boolean));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.settings) return;
    applySettings(changes.settings.newValue);
    hiddenIds.clear(); // recount with the new settings
    sendCount();
    scan();
    for (const el of cards.keys()) render(el);
  });

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg !== 'status') return;
    const id = shortId || videoIdFromHref(location.pathname + location.search.replace(/&list=[^&]*/, ''));
    if (!id) { reply({ hidden: hiddenIds.size, channel: '' }); return; }
    check(id).then((v) => reply({ hidden: hiddenIds.size, channel: v?.channel || '' }));
    return true;
  });

  chrome.storage.local.get('settings').then(({ settings: stored }) => {
    applySettings(stored);
    new MutationObserver(scheduleScan).observe(document, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['href'],
    });
    document.addEventListener('yt-navigate-finish', scheduleScan);
    scan();
    pruneCache();
  });
})();
