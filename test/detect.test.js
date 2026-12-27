// node --test
const test = require('node:test');
const assert = require('node:assert');
const { parseNext, normalizeChannel, titleLooksAI, videoIdFromHref } = require('../detect.js');

const next = ({ badges, made, owner } = {}) => ({
  contents: { twoColumnWatchNextResults: { results: { results: { contents: [
    { videoPrimaryInfoRenderer: { badges } },
    { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: { navigationEndpoint: { browseEndpoint: { canonicalBaseUrl: owner } } } } } },
  ] } } } },
  engagementPanels: [{ engagementPanelSectionListRenderer: { content: { structuredDescriptionContentRenderer: { items: [
    { howThisWasMadeSectionViewModel: { bodyText: { content: made } } },
  ] } } } }],
});

test('YouTube label', () => {
  const badges = [{ metadataBadgeRenderer: { label: 'AI', accessibilityData: { label: 'AI: Content was made with AI' } } }];
  assert.deepEqual(parseNext(next({ badges, owner: '/@Foo' })), { ai: true, channel: '@foo' });
  assert.equal(parseNext(next({ made: 'Sounds or visuals were altered or fully generated. Learn more' })).ai, true);
});

test('auto-dubbing is not an AI video', () => {
  assert.equal(parseNext(next({ made: 'Audio tracks for some languages were automatically generated. Learn more' })).ai, false);
});

test('regular video and unknown response', () => {
  assert.equal(parseNext(next()).ai, false);
  assert.equal(parseNext({}), null);
});

test('titles', () => {
  for (const t of ['Cat in space #aivideo', 'My film | made with Sora 2', 'AI-generated trailer', 'Мультфильм создан нейросетью', 'Клип, сгенерированный с помощью ИИ'])
    assert.equal(titleLooksAI(t), true, t);
  for (const t of ['Зачем Нужен Blender, Если Есть ИИ?', 'Sora 2 Tutorial: How to Generate Videos Easily', 'How to spot AI-generated video', 'Новости ИИ за неделю #ai', 'Как сделан ИИ', 'Air fryer #airplane'])
    assert.equal(titleLooksAI(t), false, t);
});

test('channels and links', () => {
  assert.equal(normalizeChannel('https://www.youtube.com/@Foo/videos'), '@foo');
  assert.equal(normalizeChannel('/@%D0%9A%D0%BE%D1%82'), '@кот');
  assert.equal(normalizeChannel(' Foo '), '@foo');
  assert.equal(normalizeChannel(''), '');
  assert.equal(videoIdFromHref('/watch?v=kEH068xLGMU&pp=x'), 'kEH068xLGMU');
  assert.equal(videoIdFromHref('/shorts/Loqzqjvs5P0'), 'Loqzqjvs5P0');
  assert.equal(videoIdFromHref('/watch?v=kEH068xLGMU&list=PLabc'), '');
  assert.equal(videoIdFromHref('/watch?v=kEH068xLGMU&list=RDMM'), '');
  assert.equal(videoIdFromHref('/watch?v=2ojMshIhLmw&list=RD2ojMshIhLmw&start_radio=1&pp=oAcB'), '2ojMshIhLmw');
  assert.equal(videoIdFromHref('/watch?v=-YpjA5BgeGw&list=RD-YpjA5BgeGw&start_radio=1'), '-YpjA5BgeGw');
});
