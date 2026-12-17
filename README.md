# RowTuner for YouTube

A minimalist **Manifest V3** browser extension for **Chrome, Edge, Brave, Opera, Vivaldi, and Firefox** that lets you customize how many videos appear per row on YouTube — with full video titles, optional avatar hiding, and clean horizontally scrollable shelves for Shorts, Podcasts, Live, and Music.

![RowTuner Home Grid Preview](store-assets/screenshot-1-home-grid.png)

## Features

- **Custom Videos per Row (1–12)** — full-width CSS Grid rows with zero hidden videos, compatible with and without AdBlock/uBlock Origin.
- **Smart Responsive Auto-Adjust** — automatically adapts column count on smaller laptop screens, DPI scaling, or split-screen windows (with an option to force exact columns).
- **Unified Shorts & Horizontal Shelves** — Shorts shelves automatically scale proportionally to your video rows; Shorts, Podcasts, Live, and Music shelves expand smoothly into clean 1-row horizontal strips with `‹` / `›` navigation buttons and `Shift + scroll` support.
- **Card Appearance Controls** — hide channel profile avatars, display **full untruncated titles**, enable compact spacing, and adjust font scale (`80%–120%`).
- **Shelf Decluttering** — optionally hide Shorts, Community Posts, or Playables (Games) shelves.
- **Per-Page Toggles** — independently toggle Home, Subscriptions, and Channel pages (including Live, Music, and Podcasts). Watch pages (`/watch`), search (`/results`), and the Shorts player (`/shorts/...`) remain untouched.
- **Pitch-Black Dark UI & 8 Languages** — available in English, Polski, Español, Deutsch, Français, Português (Brasil), 日本語, and 한국어 with automatic browser language detection.
- **Sync & Backup** — uses browser `storage.sync` (with `storage.local` fallback) plus one-click **JSON Export / Import**.

![Before and After Comparison](store-assets/screenshot-3-before-after.png)

## Local Installation

### Chrome / Edge / Brave / Opera / Vivaldi
1. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the `extension/` folder.
4. Open [YouTube](https://www.youtube.com/) and click the **RowTuner** icon in your toolbar.

### Firefox
1. Build the Firefox package:
   ```bash
   python scripts/build.py
   ```
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select `dist/firefox/manifest.json`.

## Building & Testing

Requirements: **Python 3.11+** (with `Pillow`) and **Node.js 20+**.

```bash
# Build and validate Chrome & Firefox ZIP archives into dist/
python scripts/build.py

# Run unit & security/privacy audit tests
node --test tests/rowtuner.test.mjs
```

## Privacy

RowTuner for YouTube does **not** collect, track, or transmit any personal data or browsing history. See the full [Privacy Policy](PRIVACY.md).

## Support

If you find RowTuner useful, you can optionally support its development on [Ko-fi](https://ko-fi.com/herbaciak).
