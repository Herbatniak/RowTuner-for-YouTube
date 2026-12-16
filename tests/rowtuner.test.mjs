import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const DIST_DIR = path.join(ROOT, 'dist');

const Config = require(path.join(EXT_DIR, 'shared', 'config.js'));
const Settings = require(path.join(EXT_DIR, 'shared', 'settings.js'));
const GridMath = require(path.join(EXT_DIR, 'shared', 'grid-math.js'));
const I18n = require(path.join(EXT_DIR, 'shared', 'i18n.js'));

const ALL_LOCALES = ['en', 'pl', 'es', 'de', 'fr', 'pt_BR', 'ja', 'ko'];

test('sanitizeSettings returns defaults for empty or invalid input', () => {
  assert.deepEqual(Settings.sanitizeSettings(null), Settings.DEFAULT_SETTINGS);
  assert.deepEqual(Settings.sanitizeSettings([]), Settings.DEFAULT_SETTINGS);
  assert.deepEqual(Settings.sanitizeSettings('invalid'), Settings.DEFAULT_SETTINGS);
});

test('sanitizeSettings clamps numbers, snaps fontScale, validates types, strips unknown keys', () => {
  const result = Settings.sanitizeSettings({
    enabled: 'yes',
    videosPerRow: 99,
    shortsPerRow: 0,
    forceExactColumns: true,
    fontScale: 93,
    hideAvatar: true,
    showFullTitle: true,
    language: 'zz',
    unknownKey: 'should-be-dropped',
  });

  assert.equal(result.enabled, true); // fallback default because 'yes' is not boolean
  assert.equal(result.videosPerRow, 12);
  assert.equal(result.shortsPerRow, 2);
  assert.equal(Settings.sanitizeSettings({ shortsPerRow: 99 }).shortsPerRow, 14);
  assert.equal(result.forceExactColumns, true);
  assert.equal(result.fontScale, 95); // snapped to nearest 5
  assert.equal(result.hideAvatar, true);
  assert.equal(result.showFullTitle, true);
  assert.equal(result.language, 'auto');
  assert.equal('unknownKey' in result, false);

  for (const lang of ['auto', ...ALL_LOCALES]) {
    assert.equal(Settings.sanitizeSettings({ language: lang }).language, lang);
  }
});

test('parseImportedJson validates valid and invalid payloads', () => {
  const valid = Settings.parseImportedJson(JSON.stringify({ videosPerRow: 6, hideAvatar: true }));
  assert.equal(valid.ok, true);
  assert.equal(valid.settings.videosPerRow, 6);
  assert.equal(valid.settings.hideAvatar, true);

  assert.equal(Settings.parseImportedJson('').ok, false);
  assert.equal(Settings.parseImportedJson('{bad json').ok, false);
  assert.equal(Settings.parseImportedJson('[1, 2, 3]').ok, false);
  assert.equal(Settings.parseImportedJson('"hello"').ok, false);
});

test('detectYouTubePage classifies routes accurately', () => {
  assert.equal(GridMath.detectYouTubePage('/'), 'home');
  assert.equal(GridMath.detectYouTubePage('/index'), 'home');
  assert.equal(GridMath.detectYouTubePage('/feed/subscriptions'), 'subscriptions');
  assert.equal(GridMath.detectYouTubePage('/feed/subscriptions/'), 'subscriptions');
  assert.equal(GridMath.detectYouTubePage('/@mkbhd'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/@mkbhd/shorts'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/channel/UC12345/videos'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/c/SomeCreator'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/user/OldUser'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/podcasts'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/podcasts/popular'), 'channel');
  assert.equal(GridMath.detectYouTubePage('/watch'), 'other');
  assert.equal(GridMath.detectYouTubePage('/results'), 'other');
  assert.equal(GridMath.detectYouTubePage('/shorts/abc123'), 'other');
  assert.equal(GridMath.detectYouTubePage('/playlist'), 'other');
});

test('shouldApplyOnPage respects master toggle and per-page flags', () => {
  const base = { ...Settings.DEFAULT_SETTINGS };
  assert.equal(GridMath.shouldApplyOnPage('home', base), true);
  assert.equal(GridMath.shouldApplyOnPage('subscriptions', base), true);
  assert.equal(GridMath.shouldApplyOnPage('channel', base), true);
  assert.equal(GridMath.shouldApplyOnPage('other', base), false);

  assert.equal(GridMath.shouldApplyOnPage('home', { ...base, enabled: false }), false);
  assert.equal(GridMath.shouldApplyOnPage('subscriptions', { ...base, applySubscriptions: false }), false);
  assert.equal(GridMath.shouldApplyOnPage('channel', { ...base, applyChannel: false }), false);
});

test('computeEffectiveColumns adapts responsively and respects forceExactColumns', () => {
  // Wide 1920px container -> 6 videos & 8 shorts fit easily
  const wide = GridMath.computeEffectiveColumns({
    containerWidth: 1680,
    videosPerRow: 6,
    shortsPerRow: 8,
    forceExactColumns: false,
    compactLayout: false,
  });
  assert.equal(wide.effectiveVideos, 6);
  assert.equal(wide.effectiveShorts, 8);
  assert.equal(wide.clamped, false);

  // 1080p YouTube #contents (~1630px) with Auto-Adjust ON allows 8, 9, and 10 columns cleanly
  for (const cols of [8, 9, 10]) {
    const hd = GridMath.computeEffectiveColumns({
      containerWidth: 1630,
      videosPerRow: cols,
      shortsPerRow: 12,
      forceExactColumns: false,
      compactLayout: false,
    });
    assert.equal(hd.effectiveVideos, cols, `1630px container must allow ${cols} columns with Auto-Adjust ON`);
  }

  // Narrow 640px split-screen -> clamps down to readable columns
  const narrow = GridMath.computeEffectiveColumns({
    containerWidth: 640,
    videosPerRow: 8,
    shortsPerRow: 10,
    forceExactColumns: false,
    compactLayout: false,
  });
  assert.equal(narrow.effectiveVideos, 4);
  assert.equal(narrow.effectiveShorts, 5);
  assert.equal(narrow.clamped, true);

  // Compact layout allows more columns at narrow 540px width
  const narrowNormal540 = GridMath.computeEffectiveColumns({
    containerWidth: 540,
    videosPerRow: 8,
    shortsPerRow: 10,
    forceExactColumns: false,
    compactLayout: false,
  });
  const narrowCompact540 = GridMath.computeEffectiveColumns({
    containerWidth: 540,
    videosPerRow: 8,
    shortsPerRow: 10,
    forceExactColumns: false,
    compactLayout: true,
  });
  assert.equal(narrowNormal540.effectiveVideos, 3);
  assert.equal(narrowCompact540.effectiveVideos, 4);
  assert.equal(narrowCompact540.effectiveShorts, 5);
  assert.equal(narrowCompact540.clamped, true);

  // Force exact bypasses clamping
  const forced = GridMath.computeEffectiveColumns({
    containerWidth: 640,
    videosPerRow: 6,
    shortsPerRow: 8,
    forceExactColumns: true,
    compactLayout: false,
  });
  assert.equal(forced.effectiveVideos, 6);
  assert.equal(forced.effectiveShorts, 8);
  assert.equal(forced.clamped, false);

  // Hidden/0px container guard does not collapse to 1 column
  const hiddenGuard = GridMath.computeEffectiveColumns({
    containerWidth: 0,
    videosPerRow: 5,
    shortsPerRow: 7,
    forceExactColumns: false,
    compactLayout: false,
  });
  assert.equal(hiddenGuard.effectiveVideos, 5);
  assert.equal(hiddenGuard.effectiveShorts, 7);
  assert.equal(hiddenGuard.clamped, false);
});

test('computeSyncedShortsCount and isChannelShortsPath work accurately', () => {
  assert.equal(Settings.DEFAULT_SETTINGS.syncShortsWithVideos, true);
  assert.equal(GridMath.computeSyncedShortsCount(2), 3);
  assert.equal(GridMath.computeSyncedShortsCount(4), 6);
  assert.equal(GridMath.computeSyncedShortsCount(5), 8);
  assert.equal(GridMath.computeSyncedShortsCount(6), 9);
  assert.equal(GridMath.computeSyncedShortsCount(7), 11);
  assert.equal(GridMath.computeSyncedShortsCount(8), 12);
  assert.equal(GridMath.computeSyncedShortsCount(9), 14);
  assert.equal(GridMath.computeSyncedShortsCount(12), 14);

  const synced = GridMath.computeEffectiveColumns({
    containerWidth: 1800,
    videosPerRow: 6,
    shortsPerRow: 4,
    syncShortsWithVideos: true,
    forceExactColumns: true,
    compactLayout: false,
  });
  assert.equal(synced.effectiveVideos, 6);
  assert.equal(synced.effectiveShorts, 9);

  assert.equal(GridMath.isChannelShortsPath('/@mkbhd/shorts'), true);
  assert.equal(GridMath.isChannelShortsPath('/channel/UC123/shorts/'), true);
  assert.equal(GridMath.isChannelShortsPath('/@mkbhd/videos'), false);
  assert.equal(GridMath.isChannelShortsPath('/shorts/abc123'), false);
});

test('config exposes exact Ko-fi HTTPS donate URL', () => {
  assert.equal(Config.DONATE_URL, 'https://ko-fi.com/herbaciak');
});

test('security and sensitive-data audit across extension, scripts, tests, and built ZIPs', () => {
  const allowedExtensionUrls = [
    'https://www.youtube.com/*',
    'https://ko-fi.com/herbaciak',
    'http://www.w3.org/2000/svg',
  ];

  const sensitivePatterns = [
    { name: 'Windows user path', re: /[A-Z]:\\Users\\/i },
    { name: 'macOS user path', re: /\/Users\/[a-z0-9._-]+\//i },
    { name: 'Linux home path', re: /\/home\/[a-z0-9._-]+\//i },
    { name: 'Private key header', re: /BEGIN [A-Z ]*PRIVATE KEY/ },
    { name: 'OpenAI/Anthropic key', re: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
    { name: 'GitHub PAT', re: /\bghp_[A-Za-z0-9]{20,}\b/ },
    { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
    { name: 'Bearer token', re: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/ },
  ];

  const forbiddenRuntimePatterns = [
    { name: 'eval()', re: /\beval\s*\(/ },
    { name: 'new Function', re: /\bnew\s+Function\s*\(/ },
    { name: 'innerHTML', re: /\.innerHTML\s*=/ },
    { name: 'document.write', re: /\bdocument\.write\s*\(/ },
  ];

  const textExts = new Set(['.js', '.mjs', '.css', '.html', '.json', '.py']);
  function walkTextFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkTextFiles(full));
      else if (textExts.has(path.extname(entry.name))) out.push(full);
    }
    return out;
  }

  // 1. Scan extension/, scripts/, tests/ for sensitive data / local user paths
  for (const dir of [EXT_DIR, path.join(ROOT, 'scripts'), path.join(ROOT, 'tests')]) {
    for (const file of walkTextFiles(dir)) {
      if (path.basename(file) === 'rowtuner.test.mjs') continue; // skip self regex definitions
      const content = fs.readFileSync(file, 'utf8');
      for (const { name, re } of sensitivePatterns) {
        assert.equal(re.test(content), false, `Sensitive pattern (${name}) found in ${path.relative(ROOT, file)}`);
      }
    }
  }

  // 2. Scan extension/ strictly for forbidden DOM/eval APIs and unauthorized external URLs
  for (const file of walkTextFiles(EXT_DIR)) {
    const content = fs.readFileSync(file, 'utf8');
    for (const { name, re } of forbiddenRuntimePatterns) {
      assert.equal(re.test(content), false, `Forbidden API (${name}) found in ${path.relative(ROOT, file)}`);
    }
    const urls = content.match(/https?:\/\/[^\s"'<>`]+/g) || [];
    for (const url of urls) {
      const cleaned = url.replace(/[),.;]+$/, '');
      assert.ok(
        allowedExtensionUrls.includes(cleaned),
        `Unauthorized external URL '${cleaned}' in ${path.relative(ROOT, file)}`
      );
    }
  }
});

test('i18n has matching non-empty keys across all 8 languages', () => {
  const enKeys = Object.keys(I18n.TRANSLATIONS.en).sort();
  assert.deepEqual(
    I18n.SUPPORTED_LANGUAGES.map((l) => l.code),
    ALL_LOCALES
  );
  for (const locale of ALL_LOCALES) {
    const dict = I18n.TRANSLATIONS[locale];
    assert.ok(dict, `Missing i18n dictionary for ${locale}`);
    assert.deepEqual(Object.keys(dict).sort(), enKeys, `Key mismatch in locale ${locale}`);
    for (const [k, v] of Object.entries(dict)) {
      assert.ok(typeof v === 'string' && v.trim().length > 0, `Empty translation ${locale}.${k}`);
    }
  }
});

test('manifest, all 8 locales, and popup HTML satisfy MV3 & CWS constraints', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'RowTuner for YouTube');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal('browser_specific_settings' in manifest, false);

  for (const locale of ALL_LOCALES) {
    const msg = JSON.parse(
      fs.readFileSync(path.join(EXT_DIR, '_locales', locale, 'messages.json'), 'utf8')
    );
    assert.equal(msg.extName.message, 'RowTuner for YouTube');
    assert.ok(
      msg.extDescription.message.length > 0 && msg.extDescription.message.length <= 132,
      `Locale ${locale} description length ${msg.extDescription.message.length} exceeds 132`
    );
  }

  const popupHtml = fs.readFileSync(path.join(EXT_DIR, 'popup', 'popup.html'), 'utf8');
  // No inline script blocks or inline event handlers
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(popupHtml), false);
  assert.equal(/\bon[a-z]+\s*=/i.test(popupHtml), false);
});

test('built Chrome and Firefox ZIP archives contain valid POSIX paths, all 8 locales, and exclude dev files', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  const chromeZip = path.join(DIST_DIR, `rowtuner-for-youtube-v${manifest.version}-chrome.zip`);
  const firefoxZip = path.join(DIST_DIR, `rowtuner-for-youtube-v${manifest.version}-firefox.zip`);

  assert.equal(fs.existsSync(chromeZip), true, 'Chrome ZIP must exist');
  assert.equal(fs.existsSync(firefoxZip), true, 'Firefox ZIP must exist');

  for (const [label, zipFile] of [
    ['chrome', chromeZip],
    ['firefox', firefoxZip],
  ]) {
    const out = execFileSync(
      'python',
      [
        '-c',
        'import sys, zipfile, json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({"names": z.namelist(), "manifest": json.loads(z.read("manifest.json").decode("utf-8"))}))',
        zipFile,
      ],
      { encoding: 'utf8' }
    );
    const { names, manifest: zManifest } = JSON.parse(out);

    assert.ok(names.includes('manifest.json'), `${label} ZIP missing manifest.json`);
    assert.ok(names.includes('icons/icon-128.png'), `${label} ZIP missing icons/icon-128.png`);
    assert.ok(names.includes('popup/popup.html'), `${label} ZIP missing popup/popup.html`);
    assert.ok(names.includes('shared/config.js'), `${label} ZIP missing shared/config.js`);
    assert.ok(names.includes('content/content.js'), `${label} ZIP missing content/content.js`);
    for (const locale of ALL_LOCALES) {
      assert.ok(names.includes(`_locales/${locale}/messages.json`), `${label} ZIP missing _locales/${locale}/messages.json`);
    }

    for (const entry of names) {
      assert.equal(entry.includes('\\'), false, `${label} ZIP contains backslash path: ${entry}`);
      assert.equal(entry.includes('CHROMEWEBSTORE.md'), false);
      assert.equal(entry.includes('README.md'), false);
      assert.equal(entry.includes('store-assets'), false);
    }

    if (label === 'chrome') {
      assert.equal('browser_specific_settings' in zManifest, false);
    } else {
      assert.equal(zManifest.browser_specific_settings?.gecko?.id, 'rowtuner-for-youtube@rowtuner.dev');
      assert.deepEqual(
        zManifest.browser_specific_settings?.gecko?.data_collection_permissions?.required,
        ['none']
      );
    }
  }
});
