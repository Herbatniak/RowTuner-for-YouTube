# RowTuner for YouTube

Uniwersalna wtyczka Manifest V3 dla przeglądarek **Chromium** (Chrome, Edge, Brave, Opera, Vivaldi) oraz **Firefox**, pozwalająca dostosować gęstość siatki filmów i Shorts na YouTube na każdym monitorze.

## Funkcje / Features

- **Filmy w rzędzie (1–12)** z automatycznym skalowaniem i wyrównywaniem półek **Shorts** razem z siatką filmów (plus osobny przełącznik **Ukryj Shorts**).
- **Inteligentne dopasowanie (Smart Responsive)** — automatycznie chroni przed zbyt wąskimi miniaturami na małych ekranach laptopów, przy skalowaniu DPI i w oknach split-screen, z opcją **„Wymuś dokładną liczbę kolumn”**.
- **Karty filmów**: ukrywanie ikony profilu (awatara kanału), pokazywanie **całego tytułu bez ucinania**, skala czcionki (`80%–120%`) oraz tryb kompaktowych odstępów.
- **Porządkowanie półek**: opcjonalne całkowite ukrycie sekcji Shorts, Postów społeczności oraz Gier (Playables).
- **Zakres działania**: Strona główna, Subskrypcje, Podcasty oraz strony kanałów (Wideo / Shorts / Na żywo / Muzyka) z osobnymi przełącznikami — bez ingerencji w stronę odtwarzacza (`/watch`), wyniki wyszukiwania (`/results`) i odtwarzacz Shorts (`/shorts/...`).
- **Synchronizacja i przenoszenie**: `storage.sync` (synchronizacja przez konto przeglądarki) + **Eksport / Import JSON** między różnymi przeglądarkami.
- **Nowoczesny ciemny popup**: domyślnie ciemny interfejs w stylu ustawień z niebieskimi suwakami, podgląd na żywo bez przeładowywania strony, opcjonalny przycisk **Donate** (`https://ko-fi.com/herbaciak`) oraz **8 języków**: `English`, `Polski`, `Español`, `Deutsch`, `Français`, `Português (Brasil)`, `日本語`, `한국어` (z auto-wykrywaniem języka przeglądarki).

### Konfiguracja przycisku Donate
Adres wsparcia Ko-fi (`https://ko-fi.com/herbaciak`) jest ustawiony w pliku [extension/shared/config.js](extension/shared/config.js) (stała `DONATE_URL`) oraz w [extension/popup/popup.html](extension/popup/popup.html).

---

## Instalacja lokalna (do testów)

### Chrome / Edge / Brave / Opera / Vivaldi
1. Otwórz `chrome://extensions` (lub `edge://extensions` / `brave://extensions`).
2. Włącz **Tryb dewelopera** (Developer mode) w prawym górnym rogu.
3. Kliknij **Załaduj rozpakowane** (Load unpacked) i wybierz folder `extension/`.
4. Otwórz `https://www.youtube.com/` i kliknij ikonę **RowTuner** na pasku przeglądarki.

### Firefox
1. Najpierw zbuduj paczkę Firefox:
   ```powershell
   python scripts/build.py
   ```
2. Otwórz `about:debugging#/runtime/this-firefox`.
3. Kliknij **Wczytaj tymczasowy dodatek** (Load Temporary Add-on) i wybierz `dist/firefox/manifest.json`.

---

## Budowanie paczek do sklepów (Chrome Web Store & Firefox Add-ons)

Wymagania: **Python 3.11+** (z biblioteką `Pillow`) oraz **Node.js 20+** (do testów).

```powershell
# 1. (Opcjonalnie) Wygeneruj ponownie ikony PNG i grafikę promocyjną
python scripts/generate_icons.py

# 2. Zbuduj i zwaliduj paczki ZIP pod Chrome Web Store i Firefox AMO
python scripts/build.py

# 3. Uruchom testy automatyczne
node --test tests/rowtuner.test.mjs
```

Wygenerowane paczki gotowe do wgrania w panelu dewelopera znajdziesz w folderze `dist/`:
- `dist/rowtuner-for-youtube-v1.0.14-chrome.zip` — do **Chrome Web Store** (oraz Edge Add-ons)
- `dist/rowtuner-for-youtube-v1.0.14-firefox.zip` — do **Firefox Add-ons (AMO)**

### Publikacja w Chrome Web Store
Wszystkie gotowe teksty opisowe, uzasadnienia uprawnień, tabela prywatności i lista kontrolna znajdują się w pliku [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md), a gotowa polityka prywatności w [PRIVACY.md](PRIVACY.md). Przed wysłaniem do sklepu:
1. Zastąp dane kontaktowe (`<your-email@example.com>`) i opublikuj `PRIVACY.md` (np. na GitHub Pages).
2. Zrób 1–3 zrzuty ekranu `1280×800` działającej wtyczki na YouTube.
3. Wgraj `dist/rowtuner-for-youtube-v1.0.14-chrome.zip` w [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
