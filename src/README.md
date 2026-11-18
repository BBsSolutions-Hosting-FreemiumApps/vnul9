# Bron van de kaart

`index.html` (in de map erboven, en in de repo `vb`) wordt gebouwd uit de delen in `parts/`. Pas dus de delen aan en bouw opnieuw; of pas `index.html` direct aan als je geen build wilt gebruiken.

## Bouwen
```bash
cd src/tools && npm ci && cd ..
node build.mjs                      # studio-versie met editor -> ../index.html
VARIANT=public SITE_URL=https://bbssolutions-hosting-freemiumapps.github.io/vb/ node build.mjs .. /pad/naar/vb/index.html   # publieke versie zonder editor
```
`node make-icons.cjs` maakt de app-iconen (icon-192.png enz.).

## Delen
- `parts/head.html`, `body.html`: HTML
- `parts/styles-1.css`, `styles-2.css`: CSS (sectie "9. EDITOR" wordt in de publieke versie weggelaten)
- `parts/app-1-config.js`: standaardgegevens (DEFAULT_CONFIG)
- `parts/app-2-core.js`, `app-3-card.js`: kaart, uitlijning (Align), QR, delen
- `parts/app-4-editor.js`: editor (alleen studio)

## Testen (Playwright + Chromium)
```bash
node test/server.cjs .. 4173 vnul9 &          # studio
node test/server.cjs /pad/naar/vb 4174 vb &   # publiek
OUT=out node test/functional.cjs              # en de andere bestanden in test/
```
