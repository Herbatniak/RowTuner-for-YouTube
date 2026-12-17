# Chrome Web Store Listing — RowTuner for YouTube

> Last Updated: 2026-12-17

## Store Listing

**Extension Name** [REQUIRED]
RowTuner for YouTube

**Short Description** [REQUIRED]
Customize videos and Shorts per row on YouTube, hide channel avatars, show full video titles, and declutter feed shelves.

**Detailed Description** [REQUIRED]
Take control of your YouTube feed density and layout on any screen size, from compact laptops to ultrawide monitors.

Key features:
- Customize how many videos appear per row (1 to 12) for any screen size — Shorts shelves automatically scale and align edge-to-edge with your video rows
- Clean 1-row horizontal scrollable strips for Shorts, Podcasts, Live, and Music shelves with smooth navigation arrows and Shift+scroll support
- Optionally hide Shorts shelves completely with a single switch
- Smart responsive scaling automatically prevents cramped thumbnails on narrow windows and high-DPI laptop screens, with an optional toggle to force your exact column count
- Hide channel profile avatars to reclaim space and keep the focus on thumbnails and titles
- Show full, untruncated video titles without ellipsis cutoff
- Adjust text scale (80% to 120%) and enable compact spacing for high-density grids
- Optionally hide Community Posts and Playables (Games) shelves
- Choose where RowTuner is active: Home, Subscriptions, and Channel pages (Videos, Shorts, Live, Music, and Podcasts) — watch pages (`/watch`), search (`/results`), and the Shorts player remain untouched
- Live preview as you adjust sliders — no page reload required
- Minimalist pitch-black dark interface available in 8 languages (English, Polish, Spanish, German, French, Portuguese (Brazil), Japanese, and Korean) with automatic browser language detection
- Your settings sync across your signed-in browsers, with one-click JSON export and import for easy backup or transfer between browsers

How to use:
1. Install RowTuner for YouTube and pin it to your toolbar.
2. Open YouTube (Home, Subscriptions, or any Channel page).
3. Click the RowTuner icon to adjust columns, Shorts, avatars, full titles, font size, and shelf visibility in real time.

Privacy & permissions:
RowTuner only runs on www.youtube.com and only stores your layout preferences. It never tracks your watch history, never collects personal data, and never sends data to external servers.

Support & feedback:
Report bugs or suggest features via the support link listed on this page.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Customizes the number of videos and Shorts per row and card appearance on YouTube feeds.

**Primary Language** [REQUIRED]
English

*(Bundled localizations: English, Polish, Spanish, German, French, Portuguese (Brazil), Japanese, Korean)*

---

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `extension/icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-1-home-grid.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-2-popup-cards.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-3-before-after.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG (RGB) | ✅ Ready | `store-assets/promo-small-440x280.png` |

### Screenshot Notes
All 3 ready-to-upload **1280×800** 24-bit RGB PNG screenshots (plus the **440×280** Small Promo Tile) are pre-generated in `store-assets/`:
1. **Screenshot 1 (`screenshot-1-home-grid.png`)**: 6 videos per row, full titles, compact 1-row horizontal Shorts strip, and the live dark RowTuner popup.
2. **Screenshot 2 (`screenshot-2-popup-cards.png`)**: Card appearance showcase (hidden channel avatars, full multi-line titles, compact spacing) and 1-row scrollable Podcasts/Live/Music shelves.
3. **Screenshot 3 (`screenshot-3-before-after.png`)**: Side-by-side Before (3 giant thumbnails) vs. After (6 crisp full-title videos), plus Settings view showing all 8 languages, Ko-fi support link, and JSON export/import.

---

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Saves the user's chosen layout preferences (videos per row, auto-adjust mode, hide avatar, full title, font scale, compact spacing, shelf toggles, active pages, and interface language) and syncs them across the user's signed-in browsers. |
| `https://www.youtube.com/*` | content_scripts | Applies the user's chosen grid column counts, card styling, horizontal shelf scrolling, and shelf visibility toggles directly to YouTube's Home, Subscriptions, Channels, Live, Music, and Podcasts feeds. |

---

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | — | No |
| Health info | No | No | — | No |
| Financial info | No | No | — | No |
| Authentication info | No | No | — | No |
| Personal communications | No | No | — | No |
| Location | No | No | — | No |
| Web history | No | No | — | No |
| User activity | No | No | — | No |
| Website content | No | No | — | No |

> **Note on browser sync:** RowTuner stores only your extension layout preferences using the browser's built-in sync storage (`chrome.storage.sync`). When browser sync is enabled on your profile, your browser provider (e.g., Google Chrome Sync or Mozilla Sync) syncs those preference values across your own devices. No data is transmitted to the developer or any third-party servers.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

---

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://<your-github-username>.github.io/<your-repo>/privacy` *(Host `PRIVACY.md` via GitHub Pages or your website and replace this URL before submitting.)*

---

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
`<Your Name or Brand>`

**Contact Email** [REQUIRED]
`<your-email@example.com>`

**Support URL / Email** [RECOMMENDED]
`https://github.com/<your-github-username>/<your-repo>/issues`

**Homepage URL** [RECOMMENDED]
`https://github.com/<your-github-username>/<your-repo>`

---

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.14 | 2026-12-17 | Eliminated transient "Show more" button and layout flash when switching from a managed feed (e.g. Music, Podcasts, Live, Home) to an unmanaged route (e.g. Movies `/feed/storefront`, Watch, Shorts) by deferring RowTuner teardown until YouTube actually hides or replaces the departing `ytd-browse` DOM. | Draft |
| 1.0.13 | 2026-12-17 | Fixed lingering "Show more" buttons that appeared late or across SPA transitions by detecting late-mounted shelf footer buttons and hiding all footer wrappers on both shelf and section; improved interactivity (Shift+wheel horizontal scrolling, faster 90ms slider preview) and browser performance (CSS `contain: layout style`, skipped redundant style writes, 50ms mutation coalescing). | Draft |
| 1.0.12 | 2026-12-17 | Fixed a fast Shorts-to-Home SPA navigation bug where `ytd-rich-grid-renderer` itself could receive inline CSS Grid styles while `#contents` was still mounting (cramming the category chips into column 1 and the feed into a single narrow column); added strict `#contents`-only targeting and automatic SPA transition retry. | Draft |
| 1.0.11 | 2026-12-17 | Eliminated 1-frame scroll pull & snap-back jitter by temporarily setting `inert` on expanding shelves and debouncing scroll-triggered expansion (280ms); fixed multi-row `grid-shelf-view-model` shelves (e.g. "Most hyped videos this week") so newly expanded rows keep uniform card sizes and proper spacing instead of giant 2-column thumbnails. | Draft |
| 1.0.10 | 2026-12-17 | Pre-locked shelves to 1-row horizontal scrolling and hid bottom toggles before auto-expansion (eliminating vertical wrap-and-snap expand animations), disabled shelf CSS transitions, and gated viewport auto-expansion on hydrated shelf height (`>=180px`) to prevent document_start waterfall cascades. | Draft |
| 1.0.9 | 2026-12-17 | Fixed scroll-to-bottom jump and page lag on Podcasts and Live tabs by dispatching non-focusing clicks with scroll-position preservation, restricting auto-expansion strictly to in-viewport shelves, coalescing recheck timers, and disabling redundant ad-recheck timers on non-Home pages. | Draft |
| 1.0.8 | 2026-12-17 | Added YouTube Podcasts (`/podcasts`) support alongside Live and Music hubs, upgraded video/playlist shelves with viewport-aware lazy auto-expansion and horizontal scrollable strips (`‹`/`›` + arrow-less scrollbar), and optimized MutationObserver filtering to reduce browser CPU overhead. | Draft |
| 1.0.7 | 2026-12-17 | Upgraded Shorts shelf auto-expansion to reliably detect 2026 class-only bottom "Show more" buttons across all languages, hid the redundant bottom "Show less" vertical-toggle bar once horizontal scrolling is active, and removed native scrollbar arrows in Chromium. | Draft |
| 1.0.6 | 2026-12-17 | Added automatic in-place expansion of Shorts shelves (e.g. Subscriptions "Show more") and converted multi-item Shorts shelves into a sleek 1-row horizontal scrollable strip with scrollbar and left/right navigation buttons — zero hidden Shorts, 100% full width. | Draft |
| 1.0.5 | 2026-12-17 | Added proportional Short card width capping so standalone 5-item Shorts shelves (such as Subscriptions) stay compact and proportional to videos instead of stretching into oversized vertical cards, while keeping merged Home Shorts rows 100% full width. | Draft |
| 1.0.4 | 2026-12-16 | Merged nearby/adjacent YouTube Shorts shelves on Home and Subscriptions into a single compact, full-width Shorts row (cutting Shorts height by over 50% and eliminating duplicate stacked Shorts shelves), with full automatic restoration when disabled. | Draft |
| 1.0.3 | 2026-12-16 | Fixed Subscriptions "Most relevant" and other non-Shorts video shelves blowing up to full-screen width by scoping item rules and applying uniform CSS Grid columns; simplified popup by unifying Shorts scaling with Videos per row. | Draft |
| 1.0.2 | 2026-12-16 | Raised limits to 12 videos and 14 Shorts per row with improved Auto-Adjust thresholds, added inline grid enforcement and 0px adblock ghost-cell collapsing, filtered empty Shorts placeholders for 100% full-width Shorts shelves, and added 2026 camelCase full-title & avatar selectors. | Draft |
| 1.0.1 | 2026-12-16 | Rebuilt grid engine on native CSS Grid (`grid-auto-flow: dense`), added Shorts-to-videos sync toggle, 8 languages, Ko-fi support link, and full 2026 YouTube Home Shorts shelf (`ytdRichItemRendererHost`) compatibility. | Draft |
| 1.0.0 | 2026-12-16 | Initial release: customizable videos/Shorts per row, smart responsive scaling, hide channel avatar, full titles, font scale, compact layout, shelf hiding, per-page toggles, EN/PL localization, JSON export/import. | Draft |

---

## Review Notes

### Known Issues / Limitations
- Only modifies `www.youtube.com` feed grids (Home, Subscriptions, Channel Videos/Shorts/Live). Watch pages (`/watch`), Search (`/results`), and the Shorts player (`/shorts/...`) are intentionally left untouched.
- Requires no background script, no `tabs` permission, and no remote code.
