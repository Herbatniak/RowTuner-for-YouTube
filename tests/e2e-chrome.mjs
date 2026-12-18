/**
 * Real Headless Chrome CDP E2E Layout & Popup Test Suite (zero external dependencies)
 * Uses Node 22 built-in http, fetch, and WebSocket against local Google Chrome.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRATCH_DIR = process.env.ROWTUNER_SHOT_DIR || path.join(os.tmpdir(), 'rowtuner-e2e-shots');
const ALL_LOCALES = ['en', 'pl', 'es', 'de', 'fr', 'pt_BR', 'ja', 'ko'];
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function findBrowserExecutable() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge executable.');
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const relPath = urlPath === '/' ? 'tests/e2e-harness.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(ROOT, relPath);
      if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function launchChrome(browserExe, userDataDir) {
  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const port = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Chrome startup timeout. stderr: ${stderr}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}). stderr: ${stderr}`));
    });
  });

  return { proc, port };
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function waitFrames(cdp, count = 6) {
  await cdp.eval(`new Promise(r => {
    let n = ${count};
    function step() { if (--n <= 0) r(true); else requestAnimationFrame(step); }
    requestAnimationFrame(step);
  })`);
}

async function measureGridAboveShelf(cdp) {
  return await cdp.eval(`(() => {
    const container = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
    const containerRect = container.getBoundingClientRect();
    const videos = Array.from(document.querySelectorAll('ytd-rich-item-renderer[data-vid]'));
    const visibleVideos = videos.filter(v => getComputedStyle(v).display !== 'none' && v.getBoundingClientRect().width > 0);
    const adSlot = document.querySelector('ytd-rich-item-renderer[data-ad-slot="true"]');
    const adHidden = adSlot ? getComputedStyle(adSlot).display === 'none' : true;

    const shelf = document.querySelector('ytd-rich-section-renderer[data-test-shelf]');
    const shelfVisible = shelf && getComputedStyle(shelf).display !== 'none';
    const shelfTop = shelfVisible ? shelf.getBoundingClientRect().top : Infinity;

    // Group videos visually positioned above the visible shelf by row top coordinate
    const aboveShelf = visibleVideos
      .map(v => ({ vid: Number(v.dataset.vid), rect: v.getBoundingClientRect(), el: v }))
      .filter(x => x.rect.bottom <= shelfTop + 4)
      .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);

    const rows = [];
    for (const item of aboveShelf) {
      const existing = rows.find(r => Math.abs(r.top - item.rect.top) < 18);
      if (existing) existing.items.push(item);
      else rows.push({ top: item.rect.top, items: [item] });
    }

    const firstRow = rows[0]?.items || [];
    const firstRowLeftDelta = firstRow.length ? Math.abs(firstRow[0].rect.left - containerRect.left) : 999;
    const firstRowRightDelta = firstRow.length ? Math.abs(containerRect.right - firstRow[firstRow.length - 1].rect.right) : 999;

    const firstInnerMedia = visibleVideos[0]?.querySelector('ytd-rich-grid-media, yt-lockup-view-model');
    const firstVideoWidth = visibleVideos[0]?.getBoundingClientRect().width || 0;
    const firstInnerMediaWidth = firstInnerMedia?.getBoundingClientRect().width || 0;

    // Measure visible Shorts inside the shelf
    const shortsItems = Array.from(
      document.querySelectorAll('ytd-rich-shelf-renderer[is-shorts] ytd-rich-item-renderer[is-slim-media], .ytGridShelfViewModelGridShelfItem')
    ).filter(s => getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().width > 0);

    const shortsRects = shortsItems.map(el => el.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const shortsRows = [];
    for (const r of shortsRects) {
      const existing = shortsRows.find(sr => Math.abs(sr.top - r.top) < 18);
      if (existing) existing.items.push(r);
      else shortsRows.push({ top: r.top, items: [r] });
    }

    const shelfRect = shelfVisible ? shelf.getBoundingClientRect() : { left: 0, right: 0, width: 0 };
    const shortsScrollEl = shelf ? shelf.querySelector('[data-rt-inline-shelf-grid="true"]') : null;
    const shortsScrollable = shortsScrollEl ? shortsScrollEl.scrollWidth > shortsScrollEl.clientWidth + 2 : false;
    const inViewRects = shortsRects.filter(r => r.right <= shelfRect.right + 4);
    const shortsSpanRatio =
      shortsRows.length === 1 && shelfRect.width > 0 && inViewRects.length > 0
        ? (inViewRects[inViewRects.length - 1].right - inViewRects[0].left) / shelfRect.width
        : 0;

    return {
      totalRealVideos: videos.length,
      visibleVideoCount: visibleVideos.length,
      adHidden,
      shelfVisible,
      rowsAboveShelf: rows.map(r => r.items.length),
      orderedVidsAboveShelf: aboveShelf.map(x => x.vid),
      firstRowLeftDelta,
      firstRowRightDelta,
      firstVideoWidth,
      firstInnerMediaWidth,
      visibleShortsCount: shortsItems.length,
      shortsInViewCount: inViewRects.length,
      shortsRowCount: shortsRows.length,
      shortsSpanRatio,
      shortsScrollable,
      maxShortWidth: Math.max(0, ...shortsRects.map(r => r.width)),
    };
  })()`);
}

async function runTests() {
  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rowtuner-e2e-'));
  const { server, baseUrl } = await startStaticServer();
  let proc = null;
  let cdp = null;

  try {
    const launched = await launchChrome(browserExe, userDataDir);
    proc = launched.proc;
    const targets = await (await fetch(`http://127.0.0.1:${launched.port}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // -----------------------------------------------------------------------
    // 1. Legacy YouTube Home DOM (ytd-rich-grid-row + legacy Shorts + empty ad)
    // -----------------------------------------------------------------------
    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await new Promise((r) => setTimeout(r, 400));
    await waitFrames(cdp, 8);

    for (const cols of [2, 3, 4, 5, 6, 7, 8]) {
      await cdp.eval(`window.__rtSetSettings({
        enabled: true,
        videosPerRow: ${cols},
        shortsPerRow: 8,
        syncShortsWithVideos: false,
        forceExactColumns: true,
        applyHome: true,
        applySubscriptions: true,
        applyChannel: true,
        hideAvatar: false,
        showFullTitle: false,
        fontScale: 100,
        compactLayout: false,
        hideShorts: false,
        hidePosts: false,
        hidePlayables: false,
        language: 'en'
      })`);
      await waitFrames(cdp, 8);

      const m = await measureGridAboveShelf(cdp);
      assert.equal(m.visibleVideoCount, 18, `Legacy cols=${cols}: MUST NEVER hide real videos`);
      assert.equal(m.adHidden, true, `Legacy cols=${cols}: empty ad-blocked slot must collapse`);
      assert.ok(m.rowsAboveShelf.length >= 1, `Legacy cols=${cols}: expected at least 1 row above shelf`);
      for (const rowLen of m.rowsAboveShelf) {
        assert.equal(rowLen, cols, `Legacy cols=${cols}: incomplete row detected above shelf (${JSON.stringify(m.rowsAboveShelf)})`);
      }
      assert.ok(m.firstRowLeftDelta <= 2, `Legacy cols=${cols}: row left edge must align flush (${m.firstRowLeftDelta}px)`);
      assert.ok(m.firstRowRightDelta <= 3, `Legacy cols=${cols}: row right edge must fill 100% width (${m.firstRowRightDelta}px)`);
      assert.ok(
        m.firstInnerMediaWidth >= m.firstVideoWidth * 0.98,
        `Legacy cols=${cols}: inner media must defeat 360px cap (${m.firstInnerMediaWidth} vs ${m.firstVideoWidth})`
      );
      // Verify 100% original video order preserved
      for (let i = 0; i < m.orderedVidsAboveShelf.length; i++) {
        assert.equal(m.orderedVidsAboveShelf[i], i, `Legacy cols=${cols}: video order must remain strictly sequential`);
      }
      // Legacy Shorts shelf has 6 items, NEVER hides populated Shorts:
      // when 6 > synced -> horizontal scrollable 1-row strip; when 6 === synced -> 100% width; when 6 < synced -> compact size guard
      const expectedSynced = Math.min(14, Math.max(3, Math.round(cols * 1.5)));
      assert.equal(m.visibleShortsCount, 6, `Legacy cols=${cols}: MUST NEVER hide populated Shorts`);
      assert.equal(m.shortsRowCount, 1, `Legacy cols=${cols}: Shorts shelf must stay on 1 clean row`);
      if (expectedSynced < 6) {
        assert.equal(m.shortsScrollable, true, `Legacy cols=${cols}: Shorts shelf must be horizontally scrollable`);
        assert.ok(m.shortsSpanRatio >= 0.98, `Legacy cols=${cols}: visible Shorts must fill >=98% width (got ${m.shortsSpanRatio})`);
      } else if (expectedSynced === 6) {
        assert.ok(m.shortsSpanRatio >= 0.98, `Legacy cols=${cols}: Shorts must fill >=98% width (got ${m.shortsSpanRatio})`);
      } else {
        assert.ok(m.maxShortWidth <= 215, `Legacy cols=${cols}: partial Shorts shelf must stay compact <=215px wide (got ${Math.round(m.maxShortWidth)}px)`);
      }
    }
    console.log('PASS [E2E] Legacy YouTube DOM (cols 2..8): 100% full-width flush rows, 0 hidden videos, 0 ad/Shorts gaps');

    // -----------------------------------------------------------------------
    // 2. Modern 2026 YouTube Home DOM (yt-lockup-view-model + multi-row grid-shelf-view-model)
    //    Tests AdBlock ON, AdBlock OFF, Shorts Sync ON/OFF, and dynamic scroll append!
    // -----------------------------------------------------------------------
    await cdp.eval(`window.__rtMountScenario('modern')`);
    await waitFrames(cdp, 8);

    for (const cols of [2, 5, 6, 7, 8]) {
      await cdp.eval(`window.__rtSetSettings({
        enabled: true,
        videosPerRow: ${cols},
        shortsPerRow: 4,
        syncShortsWithVideos: true,
        forceExactColumns: true,
        applyHome: true,
        applySubscriptions: true,
        applyChannel: true,
        hideAvatar: false,
        showFullTitle: false,
        fontScale: 100,
        compactLayout: false,
        hideShorts: false,
        hidePosts: false,
        hidePlayables: false,
        language: 'en'
      })`);
      await waitFrames(cdp, 8);

      const expectedSyncedShorts = Math.min(14, Math.max(3, Math.round(cols * 1.5)));
      const m = await measureGridAboveShelf(cdp);
      assert.equal(m.visibleVideoCount, 18, `Modern cols=${cols}: MUST NEVER hide real videos`);
      assert.equal(m.adHidden, true, `Modern cols=${cols}: AdBlock-hidden ad slot must collapse`);
      for (const rowLen of m.rowsAboveShelf) {
        assert.equal(rowLen, cols, `Modern cols=${cols}: incomplete row above shelf (${JSON.stringify(m.rowsAboveShelf)})`);
      }
      assert.ok(m.firstRowLeftDelta <= 2, `Modern cols=${cols}: row left edge must align flush`);
      assert.ok(m.firstRowRightDelta <= 3, `Modern cols=${cols}: row right edge must fill 100% width`);
      assert.ok(
        m.firstInnerMediaWidth >= m.firstVideoWidth * 0.98,
        `Modern cols=${cols}: inner lockup must defeat 360px cap`
      );
      // Multi-row modern Shorts flattened to 1 single horizontal row (0 hidden Shorts!)
      assert.equal(m.visibleShortsCount, 10, `Modern cols=${cols}: MUST NEVER hide populated Shorts`);
      assert.equal(m.shortsRowCount, 1, `Modern cols=${cols}: multi-row modern Shorts shelf must flatten to 1 row`);
      if (expectedSyncedShorts < 10) {
        assert.equal(m.shortsScrollable, true, `Modern cols=${cols}: excess Shorts must be horizontally scrollable`);
      }
      assert.ok(m.shortsSpanRatio >= 0.98, `Modern cols=${cols}: visible Shorts must fill >=98% width (got ${m.shortsSpanRatio})`);
    }

    // Verify AdBlock OFF (visible sponsored ad card fits neatly in 1 grid column, 0 broken rows)
    await cdp.eval(`window.__rtSetAdVisible(true)`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 6,
      shortsPerRow: 8,
      syncShortsWithVideos: true,
      forceExactColumns: true,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: false,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'en'
    })`);
    await waitFrames(cdp, 8);
    const adOffCheck = await cdp.eval(`(() => {
      const adItem = document.querySelector('ytd-rich-item-renderer[data-ad-slot="true"]');
      const vid0 = document.querySelector('ytd-rich-item-renderer[data-vid="0"]');
      return {
        adDisplay: getComputedStyle(adItem).display,
        adWidth: adItem.getBoundingClientRect().width,
        vidWidth: vid0.getBoundingClientRect().width,
      };
    })()`);
    assert.notEqual(adOffCheck.adDisplay, 'none', 'AdBlock OFF: visible ad card must stay visible');
    assert.ok(
      Math.abs(adOffCheck.adWidth - adOffCheck.vidWidth) <= 2,
      `AdBlock OFF: ad card width (${adOffCheck.adWidth}) must match video card width (${adOffCheck.vidWidth})`
    );
    await cdp.eval(`window.__rtSetAdVisible(false)`);

    // Verify Dynamic Infinite-Scroll Append (no order:0 teleportation to top!)
    await cdp.eval(`window.__rtAppendVideos(6)`);
    await waitFrames(cdp, 6);
    const scrollCheck = await cdp.eval(`(() => {
      const v0 = document.querySelector('ytd-rich-item-renderer[data-vid="0"]').getBoundingClientRect();
      const v23 = document.querySelector('ytd-rich-item-renderer[data-vid="23"]').getBoundingClientRect();
      return { v0Top: v0.top, v23Top: v23.top };
    })()`);
    assert.ok(scrollCheck.v23Top > scrollCheck.v0Top, 'Newly appended videos must stay at bottom, never teleport to top');

    // Verify Hide Avatar & Show Full Title on Modern ViewModel cards
    const beforeCard = await cdp.eval(`(() => {
      const av = document.querySelector('.yt-lockup-metadata-view-model__avatar');
      const title = document.querySelector('.yt-lockup-metadata-view-model__title');
      return { avatarW: av.getBoundingClientRect().width, titleH: title.getBoundingClientRect().height };
    })()`);
    assert.ok(beforeCard.avatarW > 20, 'Avatar should be visible before toggling hideAvatar');

    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 6,
      shortsPerRow: 8,
      forceExactColumns: true,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: true,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: true,
      hideShorts: true,
      hidePosts: false,
      hidePlayables: false,
      language: 'en'
    })`);
    await waitFrames(cdp, 8);

    const afterCard = await cdp.eval(`(() => {
      const av = document.querySelector('.yt-lockup-metadata-view-model__avatar');
      const title = document.querySelector('.yt-lockup-metadata-view-model__title');
      const shelf = document.querySelector('ytd-rich-section-renderer[data-test-shelf]');
      return {
        avatarW: av.getBoundingClientRect().width,
        titleH: title.getBoundingClientRect().height,
        shelfDisplay: getComputedStyle(shelf).display,
      };
    })()`);
    assert.equal(afterCard.avatarW, 0, 'hideAvatar must hide modern ViewModel channel avatar');
    assert.ok(afterCard.titleH > beforeCard.titleH + 15, 'showFullTitle must expand full multi-line title height');
    assert.equal(afterCard.shelfDisplay, 'none', 'hideShorts must hide modern Shorts shelf');

    // Capture modern 6-column grid screenshot with visible Shorts shelf for visual inspection
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 6,
      shortsPerRow: 8,
      forceExactColumns: true,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: true,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: true,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'en'
    })`);
    await waitFrames(cdp, 8);
    fs.mkdirSync(SCRATCH_DIR, { recursive: true });
    const gridShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SCRATCH_DIR, 'grid-modern-6cols.png'), Buffer.from(gridShot.data, 'base64'));
    console.log('PASS [E2E] Modern 2026 YouTube DOM: 100% full width, multi-row Shorts flattened, hideAvatar, showFullTitle, hideShorts verified');

    // -----------------------------------------------------------------------
    // 2b. Channel /shorts Tab E2E verification (14 slim items at 7 per row)
    // -----------------------------------------------------------------------
    await cdp.eval(`window.__rtMountScenario('channel-shorts')`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 5,
      shortsPerRow: 7,
      syncShortsWithVideos: false,
      forceExactColumns: true,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: false,
      fontScale: 100,
      compactLayout: false,
      hideShorts: true,
      hidePosts: false,
      hidePlayables: false,
      language: 'en'
    })`);
    await waitFrames(cdp, 8);
    const chShorts = await cdp.eval(`(() => {
      const container = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      const cRect = container.getBoundingClientRect();
      const items = Array.from(document.querySelectorAll('ytd-rich-item-renderer[data-channel-short]'));
      const vis = items.filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
      const rows = [];
      for (const el of vis) {
        const r = el.getBoundingClientRect();
        const existing = rows.find(row => Math.abs(row.top - r.top) < 18);
        if (existing) existing.items.push(r);
        else rows.push({ top: r.top, items: [r] });
      }
      const firstRow = rows[0]?.items.sort((a, b) => a.left - b.left) || [];
      const spanRatio = firstRow.length && cRect.width > 0
        ? (firstRow[firstRow.length - 1].right - firstRow[0].left) / cRect.width
        : 0;
      return {
        visibleCount: vis.length,
        rowCounts: rows.map(r => r.items.length),
        spanRatio,
      };
    })()`);
    assert.equal(chShorts.visibleCount, 16, 'Channel /shorts tab must keep all 16 Shorts visible even when hideShorts is ON');
    assert.deepEqual(chShorts.rowCounts, [8, 8], 'Channel /shorts tab must render 2 exact full rows of 8 (synced from 5 videos)');
    assert.ok(chShorts.spanRatio >= 0.98, `Channel /shorts tab must fill >=98% width (got ${chShorts.spanRatio})`);
    const chShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SCRATCH_DIR, 'grid-channel-shorts.png'), Buffer.from(chShot.data, 'base64'));
    console.log('PASS [E2E] Channel /shorts tab: 2 full edge-to-edge rows of 8 verified');

    // -----------------------------------------------------------------------
    // 2d. Subscriptions "Najtrafniejsze" ("Most relevant") Non-Shorts Video Shelf Regression
    // -----------------------------------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.eval(`window.__rtMountScenario('subscriptions-2026')`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 6,
      shortsPerRow: 8,
      syncShortsWithVideos: true,
      forceExactColumns: false,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'pl'
    })`);
    await waitFrames(cdp, 12);
    await new Promise((r) => setTimeout(r, 300));
    await waitFrames(cdp, 6);

    const subsCheck = await cdp.eval(`(() => {
      const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      const cRect = contents.getBoundingClientRect();
      const mainVid = contents.querySelector(':scope > ytd-rich-item-renderer[data-vid="0"]');
      const mainVidW = mainVid.getBoundingClientRect().width;

      const mostRel = contents.querySelector('[data-test-video-shelf="most-relevant"]');
      const mostRelItems = Array.from(mostRel.querySelectorAll('ytd-rich-item-renderer'))
        .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
        .map(el => el.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const mostRelSpan = mostRelItems.length
        ? (mostRelItems[mostRelItems.length - 1].right - mostRelItems[0].left) / cRect.width
        : 0;
      const mostRelMaxW = Math.max(0, ...mostRelItems.map(r => r.width));

      const singleShelf = contents.querySelector('[data-test-video-shelf="single-item"]');
      const singleItem = singleShelf.querySelector('ytd-rich-item-renderer');
      const singleW = singleItem.getBoundingClientRect().width;

      const subsShortsShelf = contents.querySelector('[data-test-shelf="shorts-real-2026"]');
      const subsShortsGrid = subsShortsShelf.querySelector('[data-rt-inline-shelf-grid="true"]');
      const subsShortsItems = Array.from(subsShortsShelf.querySelectorAll('ytd-rich-item-renderer'))
        .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 20)
        .map(el => el.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const subsShortsInView = subsShortsItems.filter(r => r.right <= cRect.right + 4);
      const nextBtn = subsShortsShelf.querySelector('.rt-scroll-next');
      const footerToggle = subsShortsShelf.querySelector('.yt-shelf-expand-footer');

      return {
        mainVidW,
        mostRelCount: mostRelItems.length,
        mostRelSpan,
        mostRelWidthDelta: Math.abs(mostRelMaxW - mainVidW),
        singleWidthDelta: Math.abs(singleW - mainVidW),
        singleW,
        subsShortsCount: subsShortsItems.length,
        subsShortsInViewCount: subsShortsInView.length,
        subsShortsScrollable: subsShortsGrid ? subsShortsGrid.scrollWidth > subsShortsGrid.clientWidth + 2 : false,
        hasNextBtn: Boolean(nextBtn && !nextBtn.hidden),
        footerToggleHidden: footerToggle ? getComputedStyle(footerToggle).display === 'none' : false,
        subsShortMaxW: Math.max(0, ...subsShortsItems.map(r => r.width)),
        subsShortMaxH: Math.max(0, ...subsShortsItems.map(r => r.height)),
      };
    })()`);

    assert.equal(subsCheck.mostRelCount, 6, `Subscriptions "Najtrafniejsze" must reveal all 6 videos in 1 row (got ${subsCheck.mostRelCount})`);
    assert.ok(subsCheck.mostRelSpan >= 0.99, `Subscriptions "Najtrafniejsze" must span >=99% width (got ${subsCheck.mostRelSpan})`);
    assert.ok(subsCheck.mostRelWidthDelta <= 2, `Subscriptions "Najtrafniejsze" card width must match main feed (${subsCheck.mostRelWidthDelta}px delta)`);
    assert.ok(subsCheck.singleWidthDelta <= 2, `1-video shelf must NEVER blow up to full screen (singleW=${subsCheck.singleW} vs mainVidW=${subsCheck.mainVidW})`);
    assert.equal(subsCheck.subsShortsCount, 12, `Subscriptions Shorts shelf must auto-expand 5+7=12 real Shorts (got ${subsCheck.subsShortsCount})`);
    assert.equal(subsCheck.subsShortsInViewCount, 9, `Subscriptions Shorts shelf must display 9 compact Shorts across 100% width (got ${subsCheck.subsShortsInViewCount})`);
    assert.equal(subsCheck.subsShortsScrollable, true, 'Subscriptions Shorts shelf must be horizontally scrollable');
    assert.equal(subsCheck.hasNextBtn, true, 'Subscriptions Shorts shelf must show right scroll button');
    assert.equal(subsCheck.footerToggleHidden, true, 'Redundant bottom "Pokaż mniej" footer toggle must be hidden when horizontal scroll strip is active');
    assert.ok(subsCheck.subsShortMaxW <= 215, `Subscriptions Shorts must stay compact <=215px wide (got ${Math.round(subsCheck.subsShortMaxW)}px)`);
    assert.ok(subsCheck.subsShortMaxH <= 390, `Subscriptions Shorts must stay compact <=390px tall (got ${Math.round(subsCheck.subsShortMaxH)}px)`);

    const subsShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SCRATCH_DIR, 'grid-subscriptions-2026.png'), Buffer.from(subsShot.data, 'base64'));

    // Verify clicking the right scroll button actually scrolls the Shorts strip horizontally
    await cdp.eval(`document.querySelector('[data-test-shelf="shorts-real-2026"] .rt-scroll-next').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const scrolledLeft = await cdp.eval(`document.querySelector('[data-test-shelf="shorts-real-2026"] [data-rt-inline-shelf-grid="true"]').scrollLeft`);
    assert.ok(scrolledLeft > 100, `Clicking .rt-scroll-next must scroll Shorts strip horizontally (got scrollLeft=${scrolledLeft})`);
    console.log(`PASS [E2E] Subscriptions "Najtrafniejsze" + auto-expanded 12-Short scrollable strip (${Math.round(subsCheck.subsShortMaxW)}x${Math.round(subsCheck.subsShortMaxH)}px, scrollLeft=${Math.round(scrolledLeft)}) verified`);

    // -----------------------------------------------------------------------
    // 2e. Podcasts / Live / Music Video Shelf Auto-Expand & Horizontal Scroll
    // -----------------------------------------------------------------------
    await cdp.eval(`window.__rtMountScenario('music-live-podcasts-2026')`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 6,
      shortsPerRow: 9,
      syncShortsWithVideos: true,
      forceExactColumns: false,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'pl'
    })`);
    await waitFrames(cdp, 12);
    await new Promise((r) => setTimeout(r, 300));
    await waitFrames(cdp, 6);

    const podCheck = await cdp.eval(`(() => {
      const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      const cRect = contents.getBoundingClientRect();
      const shelf = contents.querySelector('[data-test-video-shelf="podcasts-recommended"]');
      const grid = shelf.querySelector('[data-rt-inline-shelf-grid="true"]');
      const items = Array.from(shelf.querySelectorAll('ytd-rich-item-renderer'))
        .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 20)
        .map(el => el.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const inView = items.filter(r => r.right <= cRect.right + 4);
      const span = inView.length ? (inView[inView.length - 1].right - inView[0].left) / cRect.width : 0;
      const footer = shelf.querySelector('.yt-shelf-expand-footer');
      const offscreenShelf = contents.querySelector('[data-test-video-shelf="podcasts-offscreen"]');
      const offscreenCount = offscreenShelf ? offscreenShelf.querySelectorAll('ytd-rich-item-renderer').length : -1;
      return {
        active: document.documentElement.getAttribute('data-rt-active'),
        scrollY: window.scrollY,
        totalCount: items.length,
        inViewCount: inView.length,
        span,
        scrollable: grid ? grid.scrollWidth > grid.clientWidth + 2 : false,
        footerHidden: footer ? getComputedStyle(footer).display === 'none' : false,
        offscreenCount,
      };
    })()`);
    assert.equal(podCheck.active, 'true', 'RowTuner must activate on /podcasts');
    assert.equal(podCheck.scrollY, 0, `Auto-expanding visible shelf must NEVER scroll the page down (got scrollY=${podCheck.scrollY})`);
    assert.equal(podCheck.totalCount, 10, `Podcasts shelf must auto-expand 3+7=10 videos (got ${podCheck.totalCount})`);
    assert.equal(podCheck.inViewCount, 6, `Podcasts shelf must show 6 videos across 100% width (got ${podCheck.inViewCount})`);
    assert.ok(podCheck.span >= 0.99, `Podcasts shelf must span >=99% width (got ${podCheck.span})`);
    assert.equal(podCheck.scrollable, true, 'Podcasts shelf must be horizontally scrollable');
    assert.equal(podCheck.footerHidden, true, 'Podcasts bottom "Pokaż mniej" bar must be hidden');
    assert.equal(podCheck.offscreenCount, 3, `Offscreen shelf far below fold must NOT cascade-expand prematurely (got ${podCheck.offscreenCount})`);
    // Verify "Gry RPG" (3->4 at 6 cols) expands to 4, NEVER re-collapses back to 3 after retry cooldown, and hides "Pokaż mniej"!
    await new Promise((r) => setTimeout(r, 1400));
    await waitFrames(cdp, 6);
    const rpgState = await cdp.eval(`(() => {
      const sec = document.querySelector('[data-test-video-shelf="podcasts-small-rpg"]');
      const count = sec.querySelectorAll('ytd-rich-item-renderer').length;
      const lessCont = sec.querySelectorAll('.button-container')[1];
      return { count, lessHidden: lessCont ? getComputedStyle(lessCont).display === 'none' : true };
    })()`);
    assert.equal(rpgState.count, 4, `Gry RPG (3->4) MUST stay at 4 items and NEVER re-collapse via "Pokaż mniej" (got ${rpgState.count})`);
    assert.equal(rpgState.lessHidden, true, 'Gry RPG redundant "Pokaż mniej" button must be hidden');
    // Scrolling down into view MUST auto-expand offscreen shelf 3->10 with ZERO unwanted auto-scroll drift!
    await cdp.eval(`window.scrollTo(0, 1750)`);
    const targetScrollY = await cdp.eval(`window.scrollY`);
    await new Promise((r) => setTimeout(r, 450));
    await waitFrames(cdp, 8);
    const afterScrollState = await cdp.eval(`({
      count: document.querySelectorAll('[data-test-video-shelf="podcasts-offscreen"] ytd-rich-item-renderer').length,
      footerHidden: getComputedStyle(document.querySelector('[data-test-video-shelf="podcasts-offscreen"] .yt-shelf-expand-footer')).display === 'none',
      scrollY: window.scrollY,
    })`);
    assert.equal(afterScrollState.count, 10, `Offscreen shelf MUST auto-expand 3->10 once scrolled into view (got ${afterScrollState.count})`);
    assert.equal(afterScrollState.footerHidden, true, 'Expanded offscreen shelf footer must be hidden');
    assert.ok(Math.abs(afterScrollState.scrollY - targetScrollY) <= 2, `Expanding scrolled-in shelf must NEVER auto-scroll the page (expected ${targetScrollY}, got ${afterScrollState.scrollY})`);
    await cdp.eval(`window.scrollTo(0, 0)`);
    await waitFrames(cdp, 4);
    await cdp.eval(`document.querySelector('[data-test-video-shelf="podcasts-recommended"] .rt-scroll-next').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const podScrollLeft = await cdp.eval(`document.querySelector('[data-test-video-shelf="podcasts-recommended"] [data-rt-inline-shelf-grid="true"]').scrollLeft`);
    assert.ok(podScrollLeft > 100, `Clicking .rt-scroll-next on Podcasts must scroll horizontally (got ${podScrollLeft})`);

    // Simulate YouTube streaming in a late "Pokaż więcej" button after SPA expansion — must auto-hide!
    await cdp.eval(`(() => {
      const shelf = document.querySelector('[data-test-video-shelf="podcasts-recommended"] ytd-rich-shelf-renderer > #dismissible');
      const lateWrap = document.createElement('div');
      lateWrap.className = 'yt-late-show-more-footer';
      lateWrap.style.cssText = 'display:flex;justify-content:center;padding:8px 0;';
      const lateBtn = document.createElement('button');
      lateBtn.type = 'button';
      lateBtn.style.cssText = 'min-width:140px;height:36px;';
      lateBtn.textContent = 'Pokaż więcej';
      lateWrap.appendChild(lateBtn);
      shelf.appendChild(lateWrap);
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await waitFrames(cdp, 6);
    const lateFooterHidden = await cdp.eval(`getComputedStyle(document.querySelector('.yt-late-show-more-footer')).display === 'none'`);
    assert.equal(lateFooterHidden, true, 'Late-mounted "Pokaż więcej" footer button must auto-hide once shelf is scrollable');

    // Simulate SPA navigation from Music/Podcasts -> Movies (/feed/storefront) while old ytd-browse is still visible!
    // Must NEVER flash back "Pokaż więcej" buttons before YouTube hides the old ytd-browse DOM.
    await cdp.eval(`(() => {
      history.replaceState({}, '', '/feed/storefront?bp=ogUCKAU%3D');
      window.dispatchEvent(new Event('yt-navigate-start'));
      window.dispatchEvent(new Event('yt-navigate-finish'));
    })()`);
    await waitFrames(cdp, 8);
    const duringNavFlash = await cdp.eval(`({
      active: document.documentElement.getAttribute('data-rt-active'),
      origFooterHidden: getComputedStyle(document.querySelector('.yt-shelf-expand-footer')).display === 'none',
      lateFooterHidden: getComputedStyle(document.querySelector('.yt-late-show-more-footer')).display === 'none',
    })`);
    assert.equal(duringNavFlash.active, 'true', 'Must keep RowTuner active on departing browse until YouTube hides/swaps it');
    assert.equal(duringNavFlash.origFooterHidden, true, 'Original "Pokaż więcej" footer must NOT flash visible while next route loads');
    assert.equal(duringNavFlash.lateFooterHidden, true, 'Late "Pokaż więcej" footer must NOT flash visible while next route loads');

    // Now simulate YouTube actually hiding the old ytd-browse (Movies page takes over) -> must tear down cleanly!
    await cdp.eval(`document.querySelector('ytd-browse:not([hidden])').setAttribute('hidden', '')`);
    await waitFrames(cdp, 8);
    const afterNavSwap = await cdp.eval(`document.documentElement.getAttribute('data-rt-active')`);
    assert.equal(afterNavSwap, null, 'RowTuner must cleanly deactivate once departing ytd-browse is hidden');
    console.log(`PASS [E2E] Podcasts/Live/Music shelf: auto-expanded 3->10, 6/6 full-width scrollable strip (scrollLeft=${Math.round(podScrollLeft)}) + late footer auto-hide + zero SPA nav flash verified`);

    // -----------------------------------------------------------------------
    // 2f. Hype ("Najbardziej podbijane filmy w tym tygodniu") Multi-Row Expand Regression
    //     Starts with 1 row of 7 videos -> clicking expand adds Row 2 of 2 videos!
    // -----------------------------------------------------------------------
    await cdp.eval(`window.__rtMountScenario('hype-expand-2026')`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 7,
      shortsPerRow: 11,
      syncShortsWithVideos: true,
      forceExactColumns: false,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'pl'
    })`);
    await waitFrames(cdp, 10);
    // Simulate user clicking "Pokaż więcej" to append Row 2 (2 videos)
    await cdp.eval(`document.getElementById('hypeExpandBtn').click()`);
    await waitFrames(cdp, 12);
    const hypeCheck = await cdp.eval(`(() => {
      const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      const mainVidW = contents.querySelector(':scope > ytd-rich-item-renderer[data-vid="0"]').getBoundingClientRect().width;
      const shelf = contents.querySelector('[data-test-hype="true"]');
      const items = Array.from(shelf.querySelectorAll('.ytGridShelfViewModelGridShelfItemV2'))
        .map(el => el.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const widths = items.map(r => r.width);
      const maxW = Math.max(0, ...widths);
      const minW = Math.min(...widths);
      const gap01 = items.length >= 2 ? items[1].left - items[0].right : 0;
      const grid = shelf.querySelector('[data-rt-inline-shelf-grid="true"]');
      const scrollable = grid ? grid.scrollWidth > grid.clientWidth + 2 : false;
      return { count: items.length, mainVidW, maxW, minW, gap01, scrollable };
    })()`);
    assert.equal(hypeCheck.count, 9, `Hype shelf must contain all 9 videos after expand (got ${hypeCheck.count})`);
    assert.ok(Math.abs(hypeCheck.maxW - hypeCheck.mainVidW) <= 2, `Hype expanded cards must match main feed width (maxW=${hypeCheck.maxW} vs mainVidW=${hypeCheck.mainVidW})`);
    assert.ok(Math.abs(hypeCheck.minW - hypeCheck.mainVidW) <= 2, `Hype cards must all be uniform width (minW=${hypeCheck.minW} vs mainVidW=${hypeCheck.mainVidW})`);
    assert.ok(hypeCheck.gap01 >= 14, `Hype Row 1 cards must have >=14px gap (never 0px squeezed, got ${hypeCheck.gap01}px)`);
    assert.equal(hypeCheck.scrollable, true, 'Hype 9-video shelf at 7 cols must flatten into 1 scrollable row');
    console.log(`PASS [E2E] Hype multi-row expand: 9/9 uniform cards (${Math.round(hypeCheck.maxW)}px, gap=${Math.round(hypeCheck.gap01)}px), 0 giant 2-col row verified`);

    // -----------------------------------------------------------------------
    // 2f-2. Home grid-shelf-view-model Regression ("Najbardziej podbijane" + "Oglądaj z innymi")
    //       Verifies click-before-hide auto-expand, direct-child-with-header consolidation,
    //       nested expandable wrapper flattening, hidden footers, and live scroll button targets!
    // -----------------------------------------------------------------------
    await cdp.eval(`window.__rtMountScenario('hype-watch-together-2026')`);
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 5,
      shortsPerRow: 8,
      syncShortsWithVideos: true,
      forceExactColumns: false,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: true,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'pl'
    })`);
    await new Promise((r) => setTimeout(r, 450));
    await waitFrames(cdp, 12);

    const modernShelvesCheck = await cdp.eval(`(() => {
      const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      const mainVidW = contents.querySelector(':scope > ytd-rich-item-renderer[data-vid="0"]').getBoundingClientRect().width;
      const inspect = (sel) => {
        const sec = contents.querySelector(sel);
        const items = Array.from(sec.querySelectorAll('.ytGridShelfViewModelGridShelfItemV2'))
          .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 20)
          .map(el => el.getBoundingClientRect())
          .sort((a, b) => a.left - b.left);
        const tops = items.map(r => Math.round(r.top));
        const uniqueRows = new Set(tops.map(t => Math.round(t / 20))).size;
        const widths = items.map(r => r.width);
        const footer = sec.querySelector('button-view-model');
        const grid = sec.querySelector('[data-rt-inline-shelf-grid="true"]');
        return {
          count: items.length,
          uniqueRows,
          minW: Math.min(...widths),
          maxW: Math.max(...widths),
          footerHidden: footer ? getComputedStyle(footer).display === 'none' : false,
          scrollable: grid ? grid.scrollWidth > grid.clientWidth + 2 : false,
        };
      };
      return {
        mainVidW,
        hype: inspect('[data-test-hype-direct="true"]'),
        watchTogether: inspect('[data-test-watch-together="true"]'),
      };
    })()`);
    assert.equal(modernShelvesCheck.hype.count, 12, `Hype shelf must auto-expand 3->12 items (got ${modernShelvesCheck.hype.count})`);
    assert.equal(modernShelvesCheck.hype.uniqueRows, 1, `Hype 12 items must sit in 1 single horizontal row (got ${modernShelvesCheck.hype.uniqueRows} rows)`);
    assert.ok(Math.abs(modernShelvesCheck.hype.maxW - modernShelvesCheck.mainVidW) <= 2, 'Hype cards must match main feed width');
    assert.equal(modernShelvesCheck.hype.footerHidden, true, 'Hype Show More footer must be hidden');
    assert.equal(modernShelvesCheck.hype.scrollable, true, 'Hype shelf must be horizontally scrollable');

    assert.equal(modernShelvesCheck.watchTogether.count, 9, `Watch Together shelf must auto-expand 3->9 items (got ${modernShelvesCheck.watchTogether.count})`);
    assert.equal(modernShelvesCheck.watchTogether.uniqueRows, 1, `Watch Together 9 items must flatten into 1 row across nested wrapper (got ${modernShelvesCheck.watchTogether.uniqueRows} rows)`);
    assert.ok(Math.abs(modernShelvesCheck.watchTogether.maxW - modernShelvesCheck.mainVidW) <= 2, 'Watch Together cards must match main feed width');
    assert.equal(modernShelvesCheck.watchTogether.footerHidden, true, 'Watch Together Show More footer must be hidden');
    assert.equal(modernShelvesCheck.watchTogether.scrollable, true, 'Watch Together shelf must be horizontally scrollable');

    // Verify .rt-scroll-next actually scrolls Watch Together even after gridEl switched rows[0] -> lca!
    await cdp.eval(`document.querySelector('[data-test-watch-together="true"] .rt-scroll-next').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const wtScrollLeft = await cdp.eval(`document.querySelector('[data-test-watch-together="true"] [data-rt-inline-shelf-grid="true"]').scrollLeft`);
    assert.ok(wtScrollLeft > 100, `Watch Together .rt-scroll-next must scroll active container (got ${wtScrollLeft})`);
    console.log(`PASS [E2E] Home Hype (3->12) & Watch Together (3->9): auto-expanded into 1-row uniform scrollable strips (scrollLeft=${Math.round(wtScrollLeft)}), 0 Show More footers verified`);

    // -----------------------------------------------------------------------
    // 2g. Fast /shorts -> Home SPA Transition Regression
    //     Reproduces #contents having offsetWidth === 0 for 1 frame while ytd-rich-grid-renderer is visible!
    // -----------------------------------------------------------------------
    await cdp.eval(`(() => {
      history.replaceState({}, '', '/shorts/test123');
      window.dispatchEvent(new Event('yt-navigate-finish'));
    })()`);
    await waitFrames(cdp, 4);
    await cdp.eval(`(() => {
      window.__rtMountScenario('modern');
      const grid = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer');
      const header = document.createElement('div');
      header.id = 'header';
      header.style.cssText = 'display:block;width:100%;height:40px;';
      grid.insertBefore(header, grid.firstChild);
      // Temporarily collapse #contents (offsetWidth === 0) while ytd-rich-grid-renderer stays wide
      const contents = grid.querySelector(':scope > #contents');
      contents.style.display = 'none';
      window.dispatchEvent(new Event('yt-navigate-finish'));
    })()`);
    await waitFrames(cdp, 6);
    const midTransition = await cdp.eval(`(() => {
      const grid = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer');
      return {
        gridHasInlineAttr: grid.hasAttribute('data-rt-inline-grid'),
        gridDisplay: getComputedStyle(grid).display,
      };
    })()`);
    assert.equal(midTransition.gridHasInlineAttr, false, 'ytd-rich-grid-renderer MUST NEVER receive data-rt-inline-grid during SPA transition');
    assert.notEqual(midTransition.gridDisplay, 'grid', 'ytd-rich-grid-renderer MUST NEVER be turned into display:grid');

    // Now finish mounting #contents and verify automatic retry styles #contents cleanly at full width!
    await cdp.eval(`(() => {
      const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
      contents.style.removeProperty('display');
    })()`);
    await new Promise((r) => setTimeout(r, 420));
    await waitFrames(cdp, 6);
    const afterTransition = await cdp.eval(`(() => {
      const grid = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer');
      const header = grid.querySelector(':scope > #header');
      const contents = grid.querySelector(':scope > #contents');
      return {
        gridDisplay: getComputedStyle(grid).display,
        headerWidth: header.getBoundingClientRect().width,
        contentsDisplay: getComputedStyle(contents).display,
        contentsWidth: contents.getBoundingClientRect().width,
      };
    })()`);
    assert.notEqual(afterTransition.gridDisplay, 'grid', 'ytd-rich-grid-renderer must remain block after SPA transition');
    assert.ok(afterTransition.headerWidth >= 1800, `Header chip bar must keep full width (got ${afterTransition.headerWidth}px)`);
    assert.equal(afterTransition.contentsDisplay, 'grid', '#contents must automatically switch to CSS Grid once mounted');
    assert.ok(afterTransition.contentsWidth >= 1700, `#contents must span full width (got ${afterTransition.contentsWidth}px)`);
    console.log('PASS [E2E] Fast /shorts -> Home SPA transition: ytd-rich-grid-renderer untouched, #contents auto-recovered to full width');

    // -----------------------------------------------------------------------
    // 2c. Exact 2026 YouTube Home DOM Regression (from user's real console dump!)
    //     [Ad(none), V0, V1, Shorts#1(5 .ytdRichItemRendererHost), V2..V4, Ad(none), V5..V6, Shorts#2(5), V7..V13]
    // -----------------------------------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.eval(`window.__rtMountScenario('real-home-2026')`);
    for (const cols of [6, 8, 9]) {
      await cdp.eval(`window.__rtSetSettings({
        enabled: true,
        videosPerRow: ${cols},
        shortsPerRow: 10,
        syncShortsWithVideos: true,
        forceExactColumns: false,
        applyHome: true,
        applySubscriptions: true,
        applyChannel: true,
        hideAvatar: false,
        showFullTitle: true,
        fontScale: 100,
        compactLayout: false,
        hideShorts: false,
        hidePosts: false,
        hidePlayables: false,
        language: 'pl'
      })`);
      await waitFrames(cdp, 10);

      const realHome = await cdp.eval(`(() => {
        const contents = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer > #contents');
        const cRect = contents.getBoundingClientRect();
        const shelves = Array.from(contents.querySelectorAll('ytd-rich-section-renderer[data-test-shelf="shorts-real-2026"]'));
        const s1Rect = shelves[0].getBoundingClientRect();
        const s2Display = getComputedStyle(shelves[1]).display;
        const vids = Array.from(contents.querySelectorAll(':scope > ytd-rich-item-renderer[data-vid]'))
          .map(el => ({ vid: Number(el.dataset.vid), rect: el.getBoundingClientRect() }));
        const ghost = contents.querySelector('[data-ublock-ghost="true"]');
        const ghostCollapsed = ghost ? getComputedStyle(ghost).display === 'none' : false;

        const row1 = vids.filter(v => v.rect.bottom <= s1Rect.top + 4).sort((a, b) => a.rect.left - b.rect.left);
        const belowS1 = vids.filter(v => v.rect.top >= s1Rect.bottom - 4).sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
        const firstBelowRow = belowS1.length
          ? belowS1.filter(v => Math.abs(v.rect.top - belowS1[0].rect.top) < 18)
          : [];

        const s1Grid = shelves[0].querySelector('[data-rt-inline-shelf-grid="true"]');
        const s1Scrollable = s1Grid ? s1Grid.scrollWidth > s1Grid.clientWidth + 2 : false;
        const s1Items = Array.from(shelves[0].querySelectorAll('ytd-rich-item-renderer'))
          .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 20)
          .map(el => el.getBoundingClientRect())
          .sort((a, b) => a.left - b.left);
        const s1InView = s1Items.filter(r => r.right <= cRect.right + 4);

        const row1Span = row1.length ? (row1[row1.length - 1].rect.right - row1[0].rect.left) / cRect.width : 0;
        const belowSpan = firstBelowRow.length
          ? (firstBelowRow[firstBelowRow.length - 1].rect.right - firstBelowRow[0].rect.left) / cRect.width
          : 0;
        const s1Span = s1InView.length ? (s1InView[s1InView.length - 1].right - s1InView[0].left) / cRect.width : 0;
        const s1MaxHeight = Math.max(0, ...s1Items.map(r => r.height));
        return {
          ghostCollapsed,
          s2Display,
          row1Count: row1.length,
          belowRowCount: firstBelowRow.length,
          row1Span,
          belowSpan,
          s1ItemCount: s1Items.length,
          s1InViewCount: s1InView.length,
          s1Scrollable,
          s1Span,
          s1MaxHeight,
          s1EdgeDelta: s1InView.length && row1.length
            ? Math.abs(s1InView[s1InView.length - 1].right - row1[row1.length - 1].rect.right)
            : 999,
        };
      })()`);

      const expectedInView = Math.min(10, Math.round(cols * 1.5));
      assert.equal(realHome.ghostCollapsed, true, `Real Home cols=${cols}: 0px uBlock ghost lockup must collapse`);
      assert.equal(realHome.s2Display, 'none', `Real Home cols=${cols}: duplicate Shorts #2 shelf must be merged and hidden`);
      assert.equal(realHome.row1Count, cols, `Real Home cols=${cols}: Row 1 must backfill to ${cols} full videos (got ${realHome.row1Count})`);
      assert.equal(realHome.belowRowCount, cols, `Real Home cols=${cols}: Row below Shorts must be ${cols} full videos (got ${realHome.belowRowCount})`);
      assert.ok(realHome.row1Span >= 0.99, `Real Home cols=${cols}: Row 1 must span >=99% width (got ${realHome.row1Span})`);
      assert.ok(realHome.belowSpan >= 0.99, `Real Home cols=${cols}: Row below Shorts must span >=99% width (got ${realHome.belowSpan})`);
      assert.equal(realHome.s1ItemCount, 10, `Real Home cols=${cols}: merged Shorts shelf must keep all 10 Shorts (0 hidden, got ${realHome.s1ItemCount})`);
      if (cols === 6) {
        // Simulate YouTube Polymer dom-repeat yanking 5 merged Shorts back into the hidden donor shelf:
        // RowTuner MUST detect removedNodes and re-claim all 10 Shorts automatically!
        await cdp.eval(`(() => {
          const shelves = Array.from(document.querySelectorAll('ytd-rich-section-renderer[data-test-shelf="shorts-real-2026"]'));
          const donorGrid = shelves[1].querySelector('#contents');
          const moved = Array.from(shelves[0].querySelectorAll('[data-rt-merged-short="true"]'));
          for (const el of moved) donorGrid.appendChild(el);
        })()`);
        await new Promise((r) => setTimeout(r, 150));
        await waitFrames(cdp, 8);
        const reclaimedCount = await cdp.eval(`(() => {
          const s0 = document.querySelectorAll('ytd-rich-section-renderer[data-test-shelf="shorts-real-2026"]')[0];
          return Array.from(s0.querySelectorAll('ytd-rich-item-renderer')).filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 20).length;
        })()`);
        assert.equal(reclaimedCount, 10, `RowTuner must immediately re-claim Polymer-recaptured Shorts back to 10 (got ${reclaimedCount})`);
      }
      assert.equal(realHome.s1InViewCount, expectedInView, `Real Home cols=${cols}: ${expectedInView} Shorts must fill viewport width (got ${realHome.s1InViewCount})`);
      if (expectedInView < 10) {
        assert.equal(realHome.s1Scrollable, true, `Real Home cols=${cols}: extra Shorts must be scrollable horizontally`);
      }
      assert.ok(realHome.s1Span >= 0.99, `Real Home cols=${cols}: Shorts #1 must span >=99% width with 0 right gap (got ${realHome.s1Span})`);
      assert.ok(realHome.s1EdgeDelta <= 2, `Real Home cols=${cols}: Shorts right edge must align pixel-for-pixel with Row 1 (${realHome.s1EdgeDelta}px)`);
      if (expectedInView >= 10) {
        assert.ok(realHome.s1MaxHeight < 360, `Real Home cols=${cols}: 10-Short merged row must be compact (<360px tall, got ${Math.round(realHome.s1MaxHeight)}px)`);
      }

      if (cols === 8) {
        const realHomeShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SCRATCH_DIR, 'grid-real-home-2026-8cols.png'), Buffer.from(realHomeShot.data, 'base64'));
      }
    }

    // Verify clean restoration of merged Shorts when RowTuner is disabled
    await cdp.eval(`window.__rtSetSettings({ enabled: false })`);
    await waitFrames(cdp, 6);
    const restoreCheck = await cdp.eval(`(() => {
      const shelves = Array.from(document.querySelectorAll('ytd-rich-section-renderer[data-test-shelf="shorts-real-2026"]'));
      return {
        s2Display: getComputedStyle(shelves[1]).display,
        s2RealCount: shelves[1].querySelectorAll('a[href*="/shorts/"]').length,
        s1RealCount: shelves[0].querySelectorAll('a[href*="/shorts/"]').length,
      };
    })()`);
    assert.notEqual(restoreCheck.s2Display, 'none', 'Disabling RowTuner must unhide Shorts #2');
    assert.equal(restoreCheck.s2RealCount, 5, 'Disabling RowTuner must restore all 5 Shorts back to Shorts #2');
    assert.equal(restoreCheck.s1RealCount, 5, 'Disabling RowTuner must leave original 5 Shorts in Shorts #1');
    console.log('PASS [E2E] Real 2026 YouTube Home regression (cols 6, 8, 9): merged 10-Short compact strip, 0 duplicate shelf, clean disable restore');

    // Verify Smart Auto-Adjust on narrow 640px viewport
    await cdp.eval(`window.__rtMountScenario('modern')`);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 640,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.eval(`window.__rtSetSettings({
      enabled: true,
      videosPerRow: 8,
      shortsPerRow: 10,
      forceExactColumns: false,
      applyHome: true,
      applySubscriptions: true,
      applyChannel: true,
      hideAvatar: false,
      showFullTitle: false,
      fontScale: 100,
      compactLayout: false,
      hideShorts: false,
      hidePosts: false,
      hidePlayables: false,
      language: 'en'
    })`);
    await waitFrames(cdp, 8);
    const narrow = await measureGridAboveShelf(cdp);
    assert.ok(narrow.firstVideoWidth >= 130, `Auto-adjust must keep cards readable on 640px viewport (got ${narrow.firstVideoWidth}px)`);
    console.log(`PASS [E2E] Smart Auto-Adjust on 640px viewport: card width = ${Math.round(narrow.firstVideoWidth)}px`);

    // -----------------------------------------------------------------------
    // 3. Popup UI E2E verification across ALL 8 languages + Donate + Screenshots
    // -----------------------------------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 356,
      height: 590,
      deviceScaleFactor: 2,
      mobile: false,
    });
    const pageErrors = [];
    cdp.events = [];
    await cdp.send('Page.navigate', { url: `${baseUrl}/extension/popup/popup.html` });
    await new Promise((r) => setTimeout(r, 400));
    await waitFrames(cdp, 4);

    for (const ev of cdp.events) {
      if (ev.method === 'Runtime.exceptionThrown') pageErrors.push(ev.params);
    }
    assert.equal(pageErrors.length, 0, `Popup threw runtime errors: ${JSON.stringify(pageErrors)}`);

    // Intercept window.open to verify Donate click calls it cleanly without errors
    await cdp.eval(`(() => {
      window.__rtOpenedUrls = [];
      window.open = (url) => { window.__rtOpenedUrls.push(url); return null; };
    })()`);

    for (const lang of ALL_LOCALES) {
      const check = await cdp.eval(`(() => {
        const sel = document.getElementById('languageSelect');
        sel.value = '${lang}';
        sel.dispatchEvent(new Event('change'));
        const bg = getComputedStyle(document.body).backgroundColor;
        const pct = document.getElementById('videosPerRow').style.getPropertyValue('--pct');
        const overflowX = document.documentElement.scrollWidth > document.documentElement.clientWidth;
        const headerRect = document.querySelector('.header').getBoundingClientRect();
        const brandRect = document.querySelector('.brand').getBoundingClientRect();
        const donateRect = document.getElementById('donateBtn').getBoundingClientRect();
        const switchRect = document.querySelector('.header .switch').getBoundingClientRect();
        const gearRect = document.getElementById('settingsToggleBtn').getBoundingClientRect();
        const donateHref = document.getElementById('donateBtn').href;
        const settingsDonateHref = document.getElementById('settingsDonateBtn').href;
        const hasShortsSlider = Boolean(document.getElementById('shortsPerRow'));
        const hasSyncShortsToggle = Boolean(document.getElementById('syncShortsWithVideos'));
        const hasHideShortsToggle = Boolean(document.getElementById('hideShorts'));
        return {
          bg,
          pct,
          overflowX,
          headerHeight: headerRect.height,
          noOverlapBrandDonate: donateRect.left >= brandRect.right - 1,
          noOverlapDonateSwitch: switchRect.left >= donateRect.right - 1,
          noOverlapSwitchGear: gearRect.left >= switchRect.right - 1,
          donateHeight: donateRect.height,
          donateHref,
          settingsDonateHref,
          hasShortsSlider,
          hasSyncShortsToggle,
          hasHideShortsToggle,
        };
      })()`);

      assert.equal(check.bg, 'rgb(0, 0, 0)', `${lang}: Popup must be pitch-black dark by default`);
      assert.equal(check.hasShortsSlider, false, `${lang}: Separate Shorts slider must be removed`);
      assert.equal(check.hasSyncShortsToggle, false, `${lang}: Separate Sync Shorts toggle must be removed`);
      assert.equal(check.hasHideShortsToggle, true, `${lang}: Hide Shorts toggle must remain present`);
      assert.ok(check.pct.endsWith('%'), `${lang}: Filled blue slider must set --pct CSS variable`);
      assert.equal(check.overflowX, false, `${lang}: Popup must have zero horizontal overflow`);
      assert.ok(check.headerHeight <= 58, `${lang}: Header wrapped/too tall (${check.headerHeight}px)`);
      assert.ok(check.donateHeight <= 32, `${lang}: Donate pill wrapped (${check.donateHeight}px)`);
      assert.equal(check.noOverlapBrandDonate, true, `${lang}: Brand overlaps Donate button`);
      assert.equal(check.noOverlapDonateSwitch, true, `${lang}: Donate button overlaps master switch`);
      assert.equal(check.noOverlapSwitchGear, true, `${lang}: Master switch overlaps gear button`);
      assert.ok(check.donateHref.startsWith('https://'), `${lang}: Donate href must be https://`);
      assert.equal(check.donateHref, check.settingsDonateHref, `${lang}: Settings Donate href must match header Donate href`);

      if (['en', 'pl', 'de', 'ja'].includes(lang)) {
        await waitFrames(cdp, 2);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SCRATCH_DIR, `popup-${lang}.png`), Buffer.from(shot.data, 'base64'));
      }
    }

    // Verify Donate click + Settings view + screenshot
    const settingsCheck = await cdp.eval(`(() => {
      document.getElementById('donateBtn').click();
      document.getElementById('settingsToggleBtn').click();
      const settingsVisible = !document.getElementById('settingsView').hidden;
      const mainHidden = document.getElementById('mainView').hidden;
      document.getElementById('settingsDonateBtn').click();
      return {
        settingsVisible,
        mainHidden,
        openedUrls: window.__rtOpenedUrls,
      };
    })()`);
    assert.equal(settingsCheck.settingsVisible, true, 'Gear button must open settings view');
    assert.equal(settingsCheck.mainHidden, true, 'Gear button must hide main view');
    assert.equal(settingsCheck.openedUrls.length, 2, 'Both Donate buttons must trigger external URL open');
    assert.equal(settingsCheck.openedUrls[0], 'https://ko-fi.com/herbaciak', 'Donate URL must match user Ko-fi');
    assert.equal(settingsCheck.openedUrls[1], 'https://ko-fi.com/herbaciak', 'Settings Donate URL must match user Ko-fi');

    await waitFrames(cdp, 2);
    const settingsShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SCRATCH_DIR, 'popup-settings.png'), Buffer.from(settingsShot.data, 'base64'));

    console.log('PASS [E2E] Popup UI (all 8 languages): dark default, Donate buttons, 1-line header, zero overflow, screenshots saved');

    console.log('\nALL HEADLESS CHROME E2E TESTS PASSED.');
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      proc.kill();
      await new Promise((r) => {
        proc.once('exit', r);
        setTimeout(r, 1000);
      });
    }
    server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch {
      // Ignore transient Windows temp profile lock
    }
  }
}

runTests().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
