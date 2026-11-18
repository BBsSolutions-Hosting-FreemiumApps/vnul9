// Authoring-hulpmiddel: voegt de losse delen samen tot één zelfstandige index.html.
// Het resultaat heeft geen build-stap nodig; dit script bestaat alleen om iconen en de
// QR-bibliotheek exact (niet uit het hoofd) in te voegen.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const parts = (name) => fs.readFileSync(path.join(here, "parts", name), "utf8");
const tools = path.join(here, "tools", "node_modules");
const repo = process.argv[2] || path.join(here, "..");
const out = process.argv[3] || path.join(repo, "index.html");
// VARIANT=studio (standaard): met editor, voor het bedrijf zelf.
// VARIANT=public: dezelfde kaart zonder editor, voor bezoekers. SITE_URL = adres waar die variant staat.
const VARIANT = process.env.VARIANT || "studio";
const SITE_URL = process.env.SITE_URL || "";

function swap(text, old, replacement, label) {
    const count = text.split(old).length - 1;
    if (count !== 1) throw new Error(`[${VARIANT}] ${label}: ${count} treffers in plaats van 1`);
    return text.replace(old, () => replacement);
}
function cut(text, startMarker, endMarker, label) {
    const start = text.indexOf(startMarker), end = text.indexOf(endMarker, start + 1);
    if (start < 0 || end < 0 || text.indexOf(startMarker, start + 1) >= 0) throw new Error(`[${VARIANT}] ${label}: markering niet eenduidig`);
    return text.slice(0, start) + text.slice(end);
}

function publicJs(js) {
    js = swap(js, `   • Wat een bezoeker in de editor opslaat, komt via StorageAdapter in de opslag
     terecht en gaat vóór op deze standaard.`, `   • Dit is de publieke versie, zonder editor. Kaart aanpassen: open de bewerkversie,
     kies "Exporteer" en plak de inhoud van dat bestand hier over DEFAULT_CONFIG heen.`, "config-uitleg");
    js = swap(js, `storagePrefix: "vcard",`, `storagePrefix: "vcard-pub",`, "voorvoegsel opslag");
    js = swap(js, `        driver: "local",        // "local" = localStorage van deze browser | "rest" = eigen API (zie StorageAdapter)`,
        `        driver: "static",       // "static" = alleen DEFAULT_CONFIG | "rest" = eigen API, alleen lezen (zie StorageAdapter)`, "driver");
    js = swap(js, `    const drivers = {
        local: {`, `    const drivers = {
        static: {
            label: "deze pagina",
            async load() { return null; },   // niets opgeslagen: de kaart toont DEFAULT_CONFIG
            async save() { throw new Error("Deze kaart is alleen-lezen."); },
            async remove() { /* niets te verwijderen */ }
        },
        local: {`, "statische driver");
    js = swap(js, `    edit(config) {
        if (!config.options.showEditButton) return "";
        return \`<button type="button" class="icon-btn icon-btn--quiet" data-action="open-editor" aria-label="Kaart bewerken" title="Kaart bewerken">\${icon("gear-six")}</button>\`;
    }`, `    edit() {
        return "";   // de publieke kaart heeft geen editor
    }`, "tandwiel");
    js = swap(js, `    /* Alles achter een open sheet is niet bedienbaar; de editor alleen als hij open is. */`, `    /* Alles achter een open sheet is niet bedienbaar. */`, "inert-uitleg");
    js = swap(js, `
        $("#editor").toggleAttribute("inert", blocked || !Editor.isOpen);`, ``, "inert editor");
    js = cut(js, `/* ==========================================================================
   14. EDITOR`, `/* ==========================================================================
   15. ACTIES`, "editormodule");
    js = swap(js, `
    "open-editor": () => Editor.open(),`, ``, "actie open-editor");
    js = cut(js, `

    /* editor */
`, `
};`, "editoracties");
    js = swap(js, `
        else if (Editor.isOpen) Editor.requestClose();`, ``, "Escape editor");
    js = swap(js, `
    window.addEventListener("beforeunload", (event) => {
        if (Editor.isOpen && Editor.dirty) { event.preventDefault(); event.returnValue = ""; }
    });
    if (/^(1|true|ja|yes)$/i.test(params.get(APP.editParam) || "")) Editor.open();`, ``, "start editor");
    js = swap(js, `        Editor.refresh();`, `        Theme.apply();
        Card.cache = {};
        Card.render();
        VCard.preparePhoto();`, "reload");
    if (/\bEditor\b|open-editor|#editor/.test(js)) throw new Error("[public] er staat nog editorcode in de JavaScript");
    return js;
}
function publicCss(css) {
    css = cut(css, "/* ---------- 9. EDITOR ---------- */", "/* ---------- 10. TOASTS", "editor-CSS");
    css = swap(css, "                 9. Editor", "                 9. (editor: alleen in de bewerkversie)", "inhoudsopgave");
    css = swap(css, `.icon-btn[data-action="open-editor"]:hover .ico { transform: rotate(60deg); }`, ``, "tandwiel-hover");
    css = swap(css, `    .backdrop, .disc, .crop, .editor, .handoff,`, `    .backdrop, .disc, .crop, .handoff,`, "printregel");
    if (css.split(".card, .sheet, .editor, ").length !== 3) throw new Error("[public] terugval-regels voor glas niet gevonden");
    css = css.split(".card, .sheet, .editor, ").join(".card, .sheet, ");
    if (/\.editor|is-editing|is-spotlit/.test(css)) throw new Error("[public] er staat nog editor-CSS in");
    return css;
}
function publicHead(head) {
    head = head.replace(/"vcard:/g, '"vcard-pub:');
    if (!SITE_URL) throw new Error("[public] SITE_URL ontbreekt");
    head = swap(head, "https://bbssolutions-hosting-freemiumapps.github.io/vnul9/delen.jpg", SITE_URL.replace(/\/?$/, "/") + "delen.jpg", "og:image");
    return head;
}
function publicBody(body) {
    body = swap(body, `<!-- Sheet (delen / opslaan) en editor worden pas gevuld als ze nodig zijn -->`, `<!-- Sheet (delen / opslaan) wordt pas gevuld als het nodig is -->`, "body-uitleg");
    return swap(body, `
<aside class="editor" id="editor" aria-label="Kaart bewerken" inert></aside>`, ``, "editor-element");
}

// ---------- iconen ----------
const UI_ICONS = [
    "address-book", "phone", "whatsapp-logo", "envelope-simple", "map-pin", "navigation-arrow", "globe",
    "share-network", "export", "sun", "moon", "circle-half", "gear-six", "copy", "trash", "dots-six-vertical",
    "star", "image", "upload-simple", "download-simple", "arrow-counter-clockwise", "floppy-disk", "qr-code",
    "link", "link-simple", "clock", "buildings", "palette", "warning-circle", "info", "sparkle", "user",
    "sliders-horizontal", "squares-four", "arrow-square-out", "eye", "eye-slash", "text-aa", "images", "file-pdf", "device-mobile", "sun-horizon", "cookie",
    "megaphone", "paperclip", "sticker", "file", "chart-bar"
];
// Eigen iconen (zelfde raster van 256): de losse "f" van Facebook, zodat de knop eruitziet als het echte logo
const CUSTOM_ICONS = {
    "facebook-f": "M104 228V142H78V108H104V86C104 56 122 38 154 38C164 38 172 39 178 40V72H160C150 72 146 77 146 88V108H176L171 142H146V228Z",
    // de losse "in" van LinkedIn, net als de "f" van Facebook
    "linkedin-in": "M49 108H85V204H49ZM67 53A21 21 0 1 1 67 95A21 21 0 1 1 67 53ZM105 108H138V123C143 114 155 105 175 105C197 105 209 120 209 148V204H175V155C175 141 170 133 158 133C146 133 139 142 139 156V204H105Z"
};
const BOLD = ["x", "check", "caret-down", "caret-right", "caret-left", "plus", "arrow-up-right", "arrow-up", "arrow-down", "arrow-right"];
const FILL = ["star-fill", "check-circle-fill", "telegram-logo-fill"];

let js = [parts("app-1-config.js"), parts("app-2-core.js"), parts("app-3-card.js"), parts("app-4-editor.js")].join("");
if (VARIANT === "public") js = publicJs(js);

const linkIcons = [...js.match(/const LINK_ICONS = \[([\s\S]*?)\];/)[1].matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]);
const socialBlock = js.match(/const SOCIALS = \{([\s\S]*?)\n\};/)[1];
const socialIcons = [...socialBlock.matchAll(/icon: "([a-z0-9-]+)"/g)].map((m) => m[1]);

let names = [...new Set([...UI_ICONS, ...BOLD, ...FILL, ...linkIcons, ...socialIcons])];
// Publieke variant: alleen iconen waarvan de naam nog ergens in de code staat (editoriconen vallen weg)
if (VARIANT === "public") names = names.filter((name) => js.includes(`"${name}"`));
const iconDir = path.join(tools, "@phosphor-icons", "core", "assets");
const icons = {};
for (const name of names) {
    if (CUSTOM_ICONS[name]) { icons[name] = CUSTOM_ICONS[name]; continue; }
    const file = FILL.includes(name) ? `fill/${name}.svg` : BOLD.includes(name) ? `bold/${name}-bold.svg` : `regular/${name}.svg`;
    const svg = fs.readFileSync(path.join(iconDir, file), "utf8").trim();
    const match = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 256 256" fill="currentColor"><path d="([^"]+)"\/><\/svg>$/.exec(svg);
    if (!match) throw new Error(`Icoon ${name} bestaat niet uit precies één pad: ${svg.slice(0, 160)}`);
    icons[name] = match[1];
}

// Controle: elk icoon dat de code bij naam noemt, moet in de set zitten.
const used = new Set();
for (const m of js.matchAll(/icon\(\s*"([a-z0-9-]+)"/g)) used.add(m[1]);
for (const m of js.matchAll(/icon\([^()"]*\?\s*"([a-z0-9-]+)"\s*:\s*"([a-z0-9-]+)"/g)) { used.add(m[1]); used.add(m[2]); }
for (const m of js.matchAll(/\bicon: "([a-z0-9-]+)"/g)) used.add(m[1]);
for (const m of js.matchAll(/\[\s*"[a-z]+",\s*"[A-Z][^"]*",\s*"([a-z0-9-]+)"\s*\]/g)) used.add(m[1]);   // [waarde, Label, icoon]
for (const m of js.matchAll(/"(?:Bellen|WhatsApp|Mail|Route)",\s*"([a-z0-9-]+)"/g)) used.add(m[1]);
const missing = [...used].filter((name) => !(name in icons));
if (missing.length) throw new Error(`Ontbrekende iconen: ${missing.join(", ")}`);

const iconLiteral = "{\n" + Object.entries(icons).map(([name, d]) => `    ${JSON.stringify(name)}: ${JSON.stringify(d)}`).join(",\n") + "\n}";
if (!js.includes("/*__ICONS__*/{}")) throw new Error("ICONS-markering ontbreekt");
js = js.replace("/*__ICONS__*/{}", () => iconLiteral);

// ---------- logo ----------
const logo = "data:image/png;base64," + fs.readFileSync(path.join(repo, "logo.png")).toString("base64");
if (!js.includes("__LOGO_BASE64__")) throw new Error("Logo-markering ontbreekt");
js = js.replace("__LOGO_BASE64__", () => logo);

// init pas starten als ook het script eronder (QR-bibliotheek) is ingelezen
if (!js.includes("\ninit();\n")) throw new Error("init()-aanroep ontbreekt");
js = js.replace("\ninit();\n", () => '\nif (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);\nelse init();\n');

// ---------- QR-bibliotheek ----------
const leanSource = fs.readFileSync(path.join(tools, "lean-qr", "index.js"), "utf8").trim();
const leanVersion = JSON.parse(fs.readFileSync(path.join(tools, "lean-qr", "package.json"), "utf8")).version;
const phosphorVersion = JSON.parse(fs.readFileSync(path.join(tools, "@phosphor-icons", "core", "package.json"), "utf8")).version;
if (!leanSource.startsWith('"use strict";')) throw new Error("Onverwachte opbouw van lean-qr");
const lean = `const LeanQR = (() => {\n"use strict";\nconst exports = {};\n${leanSource.slice('"use strict";'.length)}\nreturn exports;\n})();`;

const license = `<!--
  ==========================================================================
  INGESLOTEN SOFTWARE VAN DERDEN
  ==========================================================================
  • lean-qr ${leanVersion} — berekent de QR-matrix. Ongewijzigd en geminificeerd overgenomen.
    Copyright (c) 2021-2025 David Evans — https://github.com/davidje13/lean-qr
  • Phosphor Icons ${phosphorVersion} — de iconen in ICONS (regular, bold en fill).
    Copyright (c) 2023 Phosphor Icons — https://phosphoricons.com

  Beide vallen onder de MIT License:

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
-->`;

// ---------- samenvoegen ----------
let css = parts("styles-1.css") + parts("styles-2.css");
let head = parts("head.html");
let body = parts("body.html");
if (VARIANT === "public") { css = publicCss(css); head = publicHead(head); body = publicBody(body); }
if (!head.includes("/*__CSS__*/")) throw new Error("CSS-markering ontbreekt");
head = head.replace("/*__CSS__*/\n", () => css);

const html = [
    head.trimEnd(),
    body.trimEnd(),
    "",
    "<!-- ====================== APPLICATIE ====================== -->",
    "<script>",
    js.trimEnd(),
    "</script>",
    "",
    license,
    "<script>",
    lean,
    "</script>",
    "</body>",
    "</html>",
    ""
].join("\n");

// ---------- controles ----------
for (const [label, source] of [["app", js], ["lean-qr", lean]]) {
    if (/<\/script/i.test(source)) throw new Error(`${label} bevat </script>`);
}
if (/__[A-Z_]+__/.test(html.replace(/__proto__/g, ""))) throw new Error("Er staat nog een invulmarkering in het bestand");
if (/\/\/ \.\.\.|\/\* \.\.\. \*\//.test(html)) throw new Error("Verkorte sectie gevonden");

fs.writeFileSync(out, html);

// ---------- app-manifest (Zet op beginscherm) ----------
// Naam uit DEFAULT_CONFIG; de iconen (icon-192.png enz.) staan naast index.html (zie make-icons.cjs).
{
    const configText = parts("app-1-config.js");
    const field = (key) => (configText.match(new RegExp(`"${key}": "([^"]*)"`)) || [])[1] || "";
    const name = [field("firstName"), field("lastName")].filter(Boolean).join(" "), company = field("company") || name;
    const manifest = {
        name: VARIANT === "public" ? [name, company].filter(Boolean).join(" – ") : `${company} – kaart bewerken`,
        short_name: VARIANT === "public" ? company : "Kaart bewerken",
        description: VARIANT === "public" ? `Digitale visitekaart van ${[name, company].filter(Boolean).join(", ")}` : `Bewerkversie van de digitale visitekaart van ${company}`,
        lang: "nl",
        dir: "ltr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#0f0b29",
        theme_color: "#0f0b29",
        icons: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
    };
    for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) {
        if (!fs.existsSync(path.join(path.dirname(out), icon))) console.warn(`let op: ${icon} ontbreekt naast ${out} (node make-icons.cjs)`);
    }
    fs.writeFileSync(path.join(path.dirname(out), "manifest.webmanifest"), JSON.stringify(manifest, null, 2) + "\n");
}
fs.writeFileSync(path.join(here, "app.check.js"), js);   // alleen ter controle (staat in .gitignore)
fs.writeFileSync(path.join(here, "lean.check.js"), lean);
console.log(`geschreven (${VARIANT}): ${out}`);
console.log(`grootte: ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB — regels: ${html.split("\n").length} — iconen: ${names.length} (${(Buffer.byteLength(iconLiteral) / 1024).toFixed(1)} kB) — css: ${(Buffer.byteLength(css) / 1024).toFixed(1)} kB — js: ${(Buffer.byteLength(js) / 1024).toFixed(1)} kB`);
