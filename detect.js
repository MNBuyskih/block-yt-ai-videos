// Pure detection functions, no DOM or chrome.* (covered by test/detect.test.js).
(function (root) {
  const DEFAULTS = {
    enabled: true,
    mode: 'hide', // hide: remove completely, dim: fade out with a label
    byTitle: true,
    shorts: true,
    search: false,
    channels: [],
  };

  // youtubei/v1/next response (hl=en) → { ai, channel }, or null if the format is not recognized.
  function parseNext(json) {
    const items = json?.contents?.twoColumnWatchNextResults?.results?.results?.contents;
    if (!Array.isArray(items)) return null;
    const primary = items.find((i) => i.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
    if (!primary) return null;

    const badge = (primary.badges || []).some((b) => {
      const r = b.metadataBadgeRenderer;
      return r && (r.label === 'AI' || /made with AI/i.test(r.accessibilityData?.label || ''));
    });

    // Auto-dubbed videos have the same section ("Audio tracks ... automatically generated"),
    // so the text matters, not just its presence.
    const made = (json.engagementPanels || [])
      .flatMap((p) => p.engagementPanelSectionListRenderer?.content?.structuredDescriptionContentRenderer?.items || [])
      .map((i) => i.howThisWasMadeSectionViewModel?.bodyText?.content || '')
      .some((t) => /altered or (fully )?generated|altered or synthetic|made with AI/i.test(t));

    const owner = items.find((i) => i.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer;
    const url = owner?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '';
    return { ai: badge || made, channel: normalizeChannel(url) };
  }

  // «https://www.youtube.com/@Name/videos», «/@Name», «Name» → «@name»
  function normalizeChannel(s) {
    s = String(s || '').trim();
    try { s = decodeURIComponent(s); } catch { /* keep as is */ }
    s = s.replace(/^(https?:\/\/)?(www\.|m\.)?youtube\.com/i, '').replace(/^\/+/, '').split(/[/?#\s]/)[0];
    if (!s || s === 'channel' || s === 'c' || s === 'user') return '';
    return (s.startsWith('@') ? s : '@' + s).toLowerCase();
  }

  const TOOLS = 'ai|a\\.i\\.|sora(?: ?2)?|veo(?: ?3(?:\\.1)?)?|kling|midjourney|runway|hailuo|seedance|grok';
  const HASHTAG = /#(ai[_-]?(video|videos|generated|animation|film|movie|shorts?|cats?|slop|story|art)|sora2?|veo3?|kling(ai)?|ии_?видео|нейровидео)(?![\p{L}\p{N}_])/iu;
  const PHRASE = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:ai[- ]generated|(?:made|created|generated) (?:with|by|using) (?:${TOOLS})|` +
    `(?:сгенерирован|создан|сделан|нарисован)[а-яё]* (?:(?:с помощью|при помощи|в|через) )?(?:ии|нейросет[а-яё]*|искусственн[а-яё]* интеллект[а-яё]*))(?![\\p{L}\\p{N}])`, 'iu');
  // Videos about AI (tutorials, reviews, breakdowns) are not generated videos.
  const ABOUT = /(?<![\p{L}\p{N}])(how to|tutorial|guide|review|explained|why|vs|detect|spot|как|урок|гайд|обзор|почему|зачем|отличить|распознать)(?![\p{L}\p{N}])/iu;

  function titleLooksAI(title) {
    title = String(title || '');
    return (HASHTAG.test(title) || PHRASE.test(title)) && !ABOUT.test(title);
  }

  // Card link → video id. Playlists are skipped: the first video says nothing about the rest.
  // But YouTube adds list=RD<same video id> to regular music videos and to mixes based on them.
  function videoIdFromHref(href) {
    const m = (href || '').match(/\/shorts\/([\w-]{11})/) || (href || '').match(/\/watch\?(?:[^#]*&)?v=([\w-]{11})/);
    if (!m) return '';
    const list = href.match(/[?&]list=([\w-]+)/)?.[1];
    return !list || list === 'RD' + m[1] ? m[1] : '';
  }

  root.NoAI = { DEFAULTS, parseNext, normalizeChannel, titleLooksAI, videoIdFromHref };
  if (typeof module !== 'undefined') module.exports = root.NoAI;
})(globalThis);
