import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';

const src = await fsp.readFile(new URL('../client.js', import.meta.url), 'utf8');

test('client: market constants, per-market favorites and switch function exist', () => {
  assert.match(src, /var MARKET_KEY = 'skill-market:market';/);
  assert.match(src, /var MARKETS = \['qiaomu', 'aas', 'anthropic'\];/);
  assert.match(src, /var FAV_KEYS = \{ qiaomu: FAV_KEY, aas: 'skill-market:favorites:aas', anthropic: 'skill-market:favorites:anthropic' \};/);
  assert.match(src, /function readMarket\(\)/);
  assert.match(src, /function switchMarket\(next\)/);
  assert.match(src, /var marketState = useState\(readMarket\);/);
  assert.match(src, /saveFavorites\(market, next\);/);
});

test('client: every market-scoped request carries source and stale catalog responses are dropped', () => {
  assert.match(src, /var seq = catalogSeq\.current \+ 1; catalogSeq\.current = seq;/);
  assert.match(src, /'\/catalog\?source=' \+ encodeURIComponent\(targetMarket\) \+ \(force \? '&refresh=1' : ''\)/);
  assert.match(src, /if \(!mounted\.current \|\| seq !== catalogSeq\.current\) return null;/);
  assert.match(src, /apiPost\('\/install', \{ id: id, source: source \}\)/);
  assert.match(src, /apiGet\('\/skill-parts\?source=' \+ encodeURIComponent\(market\) \+ '&id=' \+ encodeURIComponent\(skill\.id\)\)/);
  assert.match(src, /apiPost\('\/pack', payload\)/);
  assert.match(src, /var payload = \{ id: skill\.id, source: market \};/);
  assert.match(src, /apiPost\('\/pack-collection', \{ slug: col\.slug, source: market \}\)/);
  assert.match(src, /runInstall\(entry\.skillId, entry\.marketSource \|\| 'qiaomu'\)/);
  // ranking filter state name must remain untouched and distinct from market state
  assert.match(src, /var sourceState = useState\('all'\);/);
});

test('client: IME composition updates are applied to the controlled search value (no dropped onChange while composing)', () => {
  // Regression: a composingRef guard in onChange swallowed every input event emitted during
  // an IME composition (Windows Chinese IME keeps composition open), so the controlled
  // input snapped back to an empty value and the box looked impossible to type into.
  assert.match(src, /onCompositionStart: function \(\) \{ composingRef\.current = true; \},/);
  assert.match(src, /onCompositionEnd: function \(event\) \{ composingRef\.current = false; setQuery\(event\.target\.value\); setVisibleLimit\(PAGE_SIZE\); \},/);
  assert.match(src, /onChange: function \(event\) \{ setQuery\(event\.target\.value\); setVisibleLimit\(PAGE_SIZE\); \},/);
  assert.doesNotMatch(src, /onChange: function \(event\) \{ if \(composingRef\.current\) return;/);
  assert.doesNotMatch(src, /onChange: function \(event\) \{[^}]*composingRef/);
});

test('client ui: A/B/C segmented control, per-market chrome, blocked and permission rendering are present', () => {
  for (const key of ['aria.market', 'market.qiaomu', 'market.aas', 'market.anthropic', 'brand.sub.qiaomu', 'brand.sub.aas', 'brand.sub.anthropic', 'hero.lead.aas', 'hero.lead.anthropic', 'hero.note.anthropic', 'source.note.anthropic', 'card.unavailable', 'card.unavailableHint', 'detail.blockedTitle', 'detail.blockedBody', 'detail.licenseBlockedTitle', 'fact.license', 'fact.permission', 'fact.compatibility', 'fact.requirements', 'permission.note', 'permission.scopeTitle', 'permission.disclaimer', 'permission.badge', 'permission.impact.0', 'permission.impact.1', 'permission.impact.2', 'permission.impact.3', 'permission.impact.4', 'permission.impact.5', 'fact.bundle']) {
    assert.ok(src.includes("'" + key + "':"), 'missing locale key ' + key);
  }
  assert.match(src, /'aria\.market': '切换市场来源'/);
  assert.match(src, /'market\.qiaomu': 'A · 乔木'/);
  assert.match(src, /'market\.aas': 'B · Awesome'/);
  assert.match(src, /function marketHref\(\)/);
  assert.match(src, /'data-market': value/);
  assert.match(src, /var sources = market === 'aas' \|\| market === 'anthropic' \? \['all', 'favorites'\] : \['all', 'install', 'community', 'qiaomu', 'favorites'\];/);
  assert.match(src, /market === 'qiaomu' \? h\('label', \{ className: 'sm-sort' \}/);
  assert.match(src, /skill\.blockedReason \|\| skill\.installMode === 'unavailable'/);
  assert.match(src, /function permissionLevel\(value\)/);
  assert.match(src, /function permissionColorClass\(level\)/);
  assert.match(src, /function permissionLabel\(level\)/);
  assert.match(src, /function renderPermissionPill\(skill\)/);
  assert.match(src, /function renderPermissionSection\(skill\)/);
  assert.match(src, /T\('permission\.badge', \{ level: level \}\)/);
  assert.match(src, /T\('permission\.impact\.' \+ level\)/);
  assert.match(src, /Skill\.permissionScope|skill\.permissionScope/);
  assert.match(src, /permissionColorClass\(level\)/);
  assert.doesNotMatch(src, /T\('risk\.|skill\.risk|function riskText|risk\.level\./);
  assert.match(src, /\.sm-pill-white\{[^}]*background:#fff/i);
  assert.match(src, /\.sm-pill-yellow\{[^}]*var\(--sm-amber-soft\)/);
  assert.match(src, /\.sm-pill-green\{/);
  assert.match(src, /\.sm-pill-red\{/);
  assert.match(src, /T\('brand\.sub\.' \+ market\)/);
  assert.match(src, /T\('hero\.lead\.' \+ market\)/);
  assert.match(src, /var sameMarket = \(entry\.marketSource \|\| 'qiaomu'\) === market;/);
});

test('client ui: Anthropic source has its own market, favorites key, upstream link and compatibility facts', () => {
  assert.match(src, /if \(market === 'anthropic'\) return 'https:\/\/github\.com\/anthropics\/skills';/);
  assert.match(src, /anthropic: 'skill-market:favorites:anthropic'/);
  assert.match(src, /return MARKETS\.indexOf\(raw\) >= 0 \? raw : 'qiaomu';/);
  assert.match(src, /var key = FAV_KEYS\[market\] \|\| FAV_KEYS\.qiaomu;/);
  assert.match(src, /market === 'anthropic' \? h\('p', \{ className: 'sm-note sm-translated-note' \}, T\('hero\.note\.anthropic'\)\) : null/);
  assert.match(src, /skill\.marketSource === 'aas' \|\| skill\.marketSource === 'anthropic' \? row\(T\('fact\.license'\)/);
  assert.match(src, /skill\.marketSource === 'anthropic' \? row\(T\('fact\.compatibility'\)/);
  assert.match(src, /skill\.marketSource === 'anthropic' && skill\.requirements && skill\.requirements\.length > 0 \? row\(T\('fact\.requirements'\)/);
  assert.match(src, /skill\.blockedReason === 'license-unclear' \? 'detail\.licenseBlockedTitle' : 'detail\.blockedTitle'/);
});

test('client ui: the market opens with a prominent permission-impact notice in both languages', () => {
  assert.match(src, /'notice\.market': '此市场整合了多元化技能包，部分项目对权限影响可能较大，现已经进行标注分级，请注意甄别',/);
  assert.equal((src.match(/'notice\.market':/g) || []).length, 2, 'the notice is translated in both locales');
  assert.match(src, /function renderMarketNotice\(\) \{\s*return h\('p', \{ className: 'sm-market-notice', role: 'note' \}, T\('notice\.market'\)\);\s*\}/);
  assert.match(src, /'data-sm-view': route\.view \}, renderMarketNotice\(\), renderTopbar\(\), body\)/);
  assert.match(src, /\.sm-market-notice\{[^}]*font-weight:700/);
  assert.match(src, /\.sm-market-notice\{[^}]*border-left:4px solid var\(--sm-amber\)/);
});

test('client ui: a stale A-source catalog explains the upstream outage and offers an inline retry', () => {
  assert.doesNotMatch(src, /网络不通，正在显示上次缓存的目录/);
  assert.doesNotMatch(src, /Network is unavailable; showing the last cached catalog/);
  assert.match(src, /'note\.cached\.qiaomu': 'A 源上游暂时无法访问，正在显示上次缓存的目录（\{time\}）。稍后点击刷新重试。',/);
  assert.match(src, /'note\.cached\.qiaomu': 'The upstream service for Source A is temporarily unreachable; showing the last cached catalog \(\{time\}\)\. Try Refresh again later\.',/);
  assert.match(src, /'note\.cached': '所选来源暂时无法访问，正在显示上次缓存的目录（\{time\}）。',/);
  assert.match(src, /var messageKey = market === 'qiaomu' \? 'note\.cached\.qiaomu' : 'note\.cached';/);
  assert.match(src, /function renderCatalogNotice\(\)/);
  assert.match(src, /T\(messageKey, \{ time: time \}\)/);
  assert.match(src, /onClick: handleRefresh, disabled: refreshing/);
  assert.match(src, /className: 'sm-note-warn sm-cache-notice', role: 'status'/);
  assert.match(src, /\.sm-cache-notice\{[^}]*display:flex[^}]*flex-wrap:wrap/);
  assert.match(src, /catalogInfo && catalogInfo\.stale/);
  assert.match(src, /renderCatalogNotice\(\)/);
});

test('client: sidebar quick-open entry and a full-height main panel are registered for the market', () => {
  // Same panel id links the sidebar row to its main-slot page; both are injected through slots.
  assert.match(src, /safe\('slots:main', function \(\) \{\s*ctx\.slots\.inject\('main', function \(\) \{/);
  assert.match(src, /name: 'main',\s*key: 'skill-market',/);
  assert.match(src, /safe\('slots:sidebar\.panellist', function \(\) \{\s*ctx\.slots\.inject\('sidebar\.panellist', function \(\) \{/);
  assert.match(src, /name: 'sidebar\.panellist',\s*id: 'skill-market',/);
  assert.match(src, /label: function \(\) \{ return activeT\('nav'\); \},/);
  assert.match(src, /function MarketPanelIcon\(props\)/);
  assert.match(src, /stroke: 'currentColor'/);
  assert.match(src, /function SkillMarketPanel\(props\)/);
  assert.match(src, /className: 'sm-mainpage'/);
  assert.match(src, /className: 'sm-mainpage-scroll'/);
  assert.match(src, /className: 'sm-mainpage-inner'/);
  assert.match(src, /h\(ErrorBoundary, \{ t: tt \}, h\(SkillMarket, \{ t: tt \}\)\)/);
  assert.match(src, /\.sm-mainpage\{[^}]*height:100%[^}]*overflow:hidden/);
  assert.match(src, /\.sm-mainpage-scroll\{[^}]*overflow:auto/);
  // The Plugins tab registration must still exist next to the sidebar entry.
  assert.match(src, /safe\('slots:plugins\.tab', function \(\) \{/);
  assert.match(src, /name: 'plugins\.tab',\s*id: 'skill-market',/);
});
