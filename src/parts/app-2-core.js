(() => {
"use strict";

/* ==========================================================================
   1. HULPFUNCTIES
   ========================================================================== */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const isObj = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
/* Sommige knoppen staan twee keer in de pagina (in de kaart en eronder); dit geeft de zichtbare */
const visible = (selector) => $$(selector).find((node) => node.getClientRects().length > 0) || null;
const clone = (value) => JSON.parse(JSON.stringify(value));
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const uid = () => Math.random().toString(36).slice(2, 9);
const getPath = (object, path) => path.split(".").reduce((o, key) => (o == null ? undefined : o[key]), object);
const setPath = (object, path, value) => {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, key) => o[key], object)[last] = value;
};
const debounce = (fn, ms) => {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
};

/* Alle tekst uit de config gaat door esc() voordat hij in HTML terechtkomt. */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

/* Links uit de config: alleen http(s), mailto, tel en sms. Een kaal domein ("voorbeeld.nl") krijgt https://. */
function safeUrl(value) {
    let v = String(value == null ? "" : value).trim();
    if (!v) return "";
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[./#?]/.test(v) && /^[\w-]+(\.[\w-]+)+/.test(v)) v = "https://" + v;
    try {
        const url = new URL(v, location.href);
        return ["http:", "https:", "mailto:", "tel:", "sms:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
        return "";
    }
}
/* Afbeeldingen: een data-URL van een afbeelding, of een gewone (relatieve) URL. */
function safeImg(value) {
    const v = String(value == null ? "" : value).trim();
    if (!v) return "";
    if (/^data:/i.test(v)) return /^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml)[;,]/i.test(v) ? v : "";
    try {
        const url = new URL(v, location.href);
        return ["http:", "https:", "blob:", "file:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
        return "";
    }
}
const isExternal = (href) => /^https?:/i.test(href);

const UA = navigator.userAgent || "";
const Platform = {
    ios: /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /Android/i.test(UA),
    /* Ingebouwde browsers van apps blokkeren vaak downloads; daar wijzen we de bezoeker op. */
    inApp: (() => {
        const match = /Instagram|FBAN|FBAV|FB_IAB|LinkedInApp|Snapchat|TikTok|musical_ly|MicroMessenger|Line\//i.exec(UA);
        if (!match) return "";
        const name = match[0].toLowerCase();
        if (name.startsWith("fb")) return "Facebook";
        if (name === "musical_ly" || name === "tiktok") return "TikTok";
        if (name === "linkedinapp") return "LinkedIn";
        if (name === "micromessenger") return "WeChat";
        if (name === "line/") return "LINE";
        return match[0];
    })(),
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)"),
    finePointer: matchMedia("(hover: hover) and (pointer: fine)")
};

const Color = {
    parse(hex, fallback = [124, 92, 255]) {
        const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
        if (!match) return fallback;
        let h = match[1];
        if (h.length === 3) h = h.replace(/./g, "$&$&");
        const n = parseInt(h, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    },
    hex: (rgb) => "#" + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join(""),
    css: (rgb) => rgb.map((v) => Math.round(clamp(v, 0, 255))).join(" "),
    luminance(rgb) {
        const [r, g, b] = rgb.map((v) => {
            const c = v / 255;
            return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
        });
        return .2126 * r + .7152 * g + .0722 * b;
    },
    contrast(a, b) {
        const [hi, lo] = [Color.luminance(a), Color.luminance(b)].sort((x, y) => y - x);
        return (hi + .05) / (lo + .05);
    },
    mix: (a, b, t) => a.map((v, i) => v + (b[i] - v) * t),
    /* Inkt of wit: wat op alle opgegeven achtergronden het best leesbaar blijft. */
    on(...backgrounds) {
        const ink = [22, 18, 46], white = [255, 255, 255];
        const worst = (fg) => Math.min(...backgrounds.map((bg) => Color.contrast(fg, bg)));
        return worst(ink) >= worst(white) ? ink : white;
    },
    /* Schuift een kleur naar wit of zwart tot hij als tekst leesbaar is op de achtergrond (WCAG AA). */
    readable(color, background, min = 4.5) {
        const target = Color.luminance(background) < .4 ? [255, 255, 255] : [12, 10, 30];
        let out = color;
        for (let step = 1; step <= 20 && Color.contrast(out, background) < min; step++) out = Color.mix(color, target, step / 20);
        return out;
    },
    toHsl([r, g, b]) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
        if (!d) return [0, 0, l];
        const s = d / (1 - Math.abs(2 * l - 1));
        let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h = (h * 60 + 360) % 360;
        return [h, s, l];
    },
    fromHsl([h, s, l]) {
        const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
        const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
    },
    /* Derde inkt: de tint tegenover het midden van de twee merkkleuren (geel + magenta geeft cyaan). */
    third(p, s) {
        const [hp, sp] = Color.toHsl(p), [hs, ss] = Color.toHsl(s);
        const rad = (deg) => (deg * Math.PI) / 180;
        const x = Math.cos(rad(hp)) + Math.cos(rad(hs)), y = Math.sin(rad(hp)) + Math.sin(rad(hs));
        const middle = Math.hypot(x, y) < .2 ? hp + 90 : (Math.atan2(y, x) * 180) / Math.PI;
        return Color.fromHsl([(middle + 180 + 360) % 360, clamp((sp + ss) / 2, .55, .85), .5]);
    }
};

const fullName = (config) => [config.profile.firstName, config.profile.lastName].filter(Boolean).join(" ").trim();
const displayName = (config) => fullName(config) || config.profile.company || "Digitale visitekaart";
const initials = (config) => {
    const words = (fullName(config) || config.profile.company || "?").split(/\s+/).filter(Boolean);
    return ((words[0] || "?")[0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
};
const slug = (text) => String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "contact";
const digits = (phone) => String(phone || "").replace(/[^\d+]/g, "");
function formatPhone(phone) {
    const nl = /^\+316(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(digits(phone));
    return nl ? `+31 6 ${nl[1]} ${nl[2]} ${nl[3]} ${nl[4]}` : String(phone || "").trim();
}
const addressLines = (address) => [address.street, [address.postalCode, address.city].filter(Boolean).join(" "), address.country].filter(Boolean);
function mapsUrl(address, kind) {
    const query = encodeURIComponent(addressLines(address).join(", "));
    if (kind === "apple") return safeUrl(address.appleMapsUrl) || `https://maps.apple.com/?daddr=${query}`;
    return safeUrl(address.googleMapsUrl) || `https://www.google.com/maps/dir/?api=1&destination=${query}`;
}
function whatsappUrl(whatsapp) {
    const number = digits(whatsapp.number).replace(/^\+/, "");
    if (!number) return "";
    return `https://wa.me/${number}${whatsapp.message ? `?text=${encodeURIComponent(whatsapp.message)}` : ""}`;
}
/* Reviewlink: de eigen link uit Google Bedrijfsprofiel, of anders de bedrijfsvermelding op Google Maps */
function reviewUrl(config) {
    const own = safeUrl(config.reviews.url);
    if (own) return own;
    const name = (config.profile.company || displayName(config)).trim(), address = config.contact.address;
    if (!name) return "";
    const query = [name, address.street, address.city].filter((part) => part && part.trim()).join(", ");
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
function shareUrl() {
    const custom = safeUrl(state.config.options.shareUrl);
    if (custom) return custom;
    const url = new URL(location.href);
    url.searchParams.delete(APP.editParam);
    url.hash = "";
    return url.href;
}

async function copyText(text) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (error) { /* geen toestemming: probeer de oude methode */ }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
    area.remove();
    return ok;
}
function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const haptic = (ms = 12) => {
    if (navigator.vibrate && !Platform.reducedMotion.matches) navigator.vibrate(ms);
};

/* ==========================================================================
   2. ICONEN
   Inline, zodat de kaart zonder extra verzoeken en ook offline compleet is.
   Bron: Phosphor Icons 2.1.1 (MIT). Elke waarde is het d-attribuut van één pad
   op een raster van 256 × 256.
   ========================================================================== */
const ICONS = /*__ICONS__*/{};
const icon = (name, className = "") =>
    `<svg class="ico${className ? " " + className : ""}" viewBox="0 0 256 256" aria-hidden="true" focusable="false"><path d="${ICONS[name] || ICONS.link}"/></svg>`;

/* Iconen waaruit een klant in de editor kan kiezen voor een link */
const LINK_ICONS = [
    "link", "globe", "file-text", "calendar-check", "shopping-cart", "shopping-bag", "storefront", "receipt",
    "credit-card", "tag", "gift", "star", "heart", "chat-circle-text", "envelope-simple", "phone",
    "map-pin", "clock", "camera", "image", "play-circle", "music-notes", "book-open", "newspaper",
    "graduation-cap", "briefcase", "handshake", "users", "t-shirt", "printer", "palette", "package",
    "truck", "wrench", "house", "car", "coffee", "fork-knife", "first-aid", "scissors",
    "leaf", "lightning", "rocket", "trophy", "ticket", "megaphone", "question", "download-simple",
    "paper-plane-tilt", "swatches", "buildings", "lightbulb", "bank", "newspaper-clipping"
];

/* Social media: label, icoon en merkkleur (voor de hover) */
const SOCIALS = {
    linkedin: { label: "LinkedIn", icon: "linkedin-in", color: "#0A66C2" },
    instagram: { label: "Instagram", icon: "instagram-logo", color: "#E4405F", gradient: "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%)" },
    facebook: { label: "Facebook", icon: "facebook-f", color: "#1877F2" },
    x: { label: "X", icon: "x-logo", color: "#000000" },
    tiktok: { label: "TikTok", icon: "tiktok-logo", color: "#000000" },
    youtube: { label: "YouTube", icon: "youtube-logo", color: "#FF0000" },
    github: { label: "GitHub", icon: "github-logo", color: "#181717" },
    threads: { label: "Threads", icon: "threads-logo", color: "#000000" },
    pinterest: { label: "Pinterest", icon: "pinterest-logo", color: "#BD081C" },
    snapchat: { label: "Snapchat", icon: "snapchat-logo", color: "#FFFC00" },
    telegram: { label: "Telegram", icon: "telegram-logo-fill", color: "#26A5E4" },
    messenger: { label: "Messenger", icon: "messenger-logo", color: "#0084FF" },
    discord: { label: "Discord", icon: "discord-logo", color: "#5865F2" },
    twitch: { label: "Twitch", icon: "twitch-logo", color: "#9146FF" },
    spotify: { label: "Spotify", icon: "spotify-logo", color: "#1DB954" },
    soundcloud: { label: "SoundCloud", icon: "soundcloud-logo", color: "#FF5500" },
    behance: { label: "Behance", icon: "behance-logo", color: "#1769FF" },
    dribbble: { label: "Dribbble", icon: "dribbble-logo", color: "#EA4C89" },
    medium: { label: "Medium", icon: "medium-logo", color: "#000000" },
    mastodon: { label: "Mastodon", icon: "mastodon-logo", color: "#6364FF" },
    bluesky: { label: "Bluesky", icon: "butterfly", color: "#0085FF" },
    reddit: { label: "Reddit", icon: "reddit-logo", color: "#FF4500" },
    google: { label: "Google-reviews", icon: "google-logo", color: "#4285F4" },
    website: { label: "Website", icon: "globe", color: "#64748B" }
};

/* ==========================================================================
   3. STATE
   ========================================================================== */
const params = new URLSearchParams(location.search);
const state = {
    profileId: (params.get(APP.profileParam) || "default").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 64) || "default",
    config: null,        // de config waarmee de kaart nu getekend wordt (in de editor: de werkversie)
    savedJson: "",       // laatst opgeslagen versie, om "niet opgeslagen" te kunnen tonen
    photo: null,         // { dataUrl, base64 }: vierkante JPEG voor het .vcf-bestand, de QR-code en het favicon
    ui: { mode: null, textScale: 0, hoursOpen: false, moreOpen: false }   // voorkeuren van de bezoeker, los van de config
};

const Prefs = {
    key: `${APP.storagePrefix}:prefs`,
    load() {
        let stored = {}, legacy = null;
        try {
            stored = JSON.parse(localStorage.getItem(this.key) || "null") || {};
            legacy = localStorage.getItem("bigText");   // instelling van de vorige versie van deze kaart
        } catch (error) { /* opslag geblokkeerd: standaardwaarden */ }
        state.ui.mode = ["dark", "light", "warm"].includes(stored.mode) ? stored.mode : null;
        let scale = stored.textScale;
        if (scale == null && legacy != null) scale = Number(legacy) || 0;
        if (scale == null) scale = this.defaultScale();
        state.ui.textScale = [0, 1, 2].includes(scale) ? scale : 0;
    },
    /* Zonder eigen keuze: op een computerscherm iets grotere letters (A+), op een telefoon normaal (A) */
    defaultScale() {
        return matchMedia("(min-width: 1000px)").matches ? 1 : 0;
    },
    save() {
        try {
            localStorage.setItem(this.key, JSON.stringify({ mode: state.ui.mode, textScale: state.ui.textScale }));
        } catch (error) { /* opslag geblokkeerd: de voorkeur geldt alleen voor dit bezoek */ }
    }
};

/* ==========================================================================
   4. CONFIG VALIDEREN
   normalizeConfig() maakt van willekeurige invoer (opslag, import, API) een
   complete, veilige config. Ontbrekende velden worden leeg, nooit gevuld met
   gegevens van een andere klant.
   ========================================================================== */
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_SHORT = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];
const DAY_LONG = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const MONTH_SHORT = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/* Datums als "JJJJ-MM-DD". Gerekend in UTC, zodat zomer- en wintertijd niet meetellen. */
const DateKey = {
    valid(value) {
        const v = String(value == null ? "" : value).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "";
        return this.format(this.parse(v)) === v ? v : "";
    },
    parse(key) { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); },
    format(date) { return date.toISOString().slice(0, 10); },
    add(key, days) { const date = this.parse(key); date.setUTCDate(date.getUTCDate() + days); return this.format(date); },
    weekday(key) { return (this.parse(key).getUTCDay() + 6) % 7; },   // 0 = maandag
    /* "vr 25 dec" */
    label(key) { const date = this.parse(key); return `${DAY_SHORT[this.weekday(key)].toLowerCase()} ${date.getUTCDate()} ${MONTH_SHORT[date.getUTCMonth()]}`; }
};

/* Officiële Nederlandse feestdagen waarop de meeste bedrijven dicht zijn. Pasen volgens de Gregoriaanse rekenregel. */
const Holidays = {
    cache: {},
    year(y) {
        if (this.cache[y]) return this.cache[y];
        const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
        const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
        const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
        const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
        const easter = DateKey.format(new Date(Date.UTC(y, month - 1, day)));
        const king = DateKey.weekday(`${y}-04-27`) === 6 ? `${y}-04-26` : `${y}-04-27`;   // op zondag: een dag eerder
        this.cache[y] = {
            [`${y}-01-01`]: "Nieuwjaarsdag",
            [easter]: "Eerste Paasdag",
            [DateKey.add(easter, 1)]: "Tweede Paasdag",
            [king]: "Koningsdag",
            [DateKey.add(easter, 39)]: "Hemelvaartsdag",
            [DateKey.add(easter, 49)]: "Eerste Pinksterdag",
            [DateKey.add(easter, 50)]: "Tweede Pinksterdag",
            [`${y}-12-25`]: "Eerste Kerstdag",
            [`${y}-12-26`]: "Tweede Kerstdag"
        };
        return this.cache[y];
    },
    name(key) { return this.year(Number(key.slice(0, 4)))[key] || ""; }
};

const CARD_STYLES = ["glass", "bento", "minimal"];
const THEME_MODES = ["dark", "light", "warm", "auto"];
/* Wat een bezoeker kan kiezen: [waarde, naam, icoon, uitleg] */
const THEME_CHOICES = [
    ["light", "Licht", "sun", "Helder en fris, fijn overdag"],
    ["warm", "Warm", "sun-horizon", "Zachte, warme tinten, rustig voor je ogen"],
    ["dark", "Donker", "moon", "Prettig in het donker en 's avonds"]
];

function normalizeConfig(raw) {
    const src = isObj(raw) ? raw : {};
    const obj = (value) => (isObj(value) ? value : {});
    const list = (value) => (Array.isArray(value) ? value : []);
    const str = (value, max = 300) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "").slice(0, max);
    const bool = (value, fallback) => (typeof value === "boolean" ? value : fallback);
    const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
    const hex = (value, fallback) => (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(str(value).trim()) ? str(value).trim() : fallback);
    const image = (value) => (typeof value === "string" && /^data:image\//i.test(value) && value.length < 2000000 ? value : "");
    const num = (value, min, max, fallback) => (typeof value === "number" && Number.isFinite(value) ? clamp(Math.round(value), min, max) : fallback);
    const time = (value, fallback) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback);

    const profile = obj(src.profile), photo = obj(profile.photo), cover = obj(profile.cover);
    const theme = obj(src.theme), background = obj(theme.background);
    const contact = obj(src.contact), address = obj(contact.address);
    const whatsapp = typeof contact.whatsapp === "string" ? { number: contact.whatsapp } : obj(contact.whatsapp);
    const email = typeof contact.email === "string" ? { address: contact.email } : obj(contact.email);
    const hours = obj(src.hours), business = obj(src.business), vcard = obj(src.vcard), reviews = obj(src.reviews), quote = obj(src.quote);
    const labels = obj(src.labels), options = obj(src.options);

    return {
        schemaVersion: 1,
        profile: {
            firstName: str(profile.firstName, 60),
            lastName: str(profile.lastName, 60),
            company: str(profile.company, 80),
            jobTitle: str(profile.jobTitle, 80),
            tagline: str(profile.tagline, 120),
            bio: str(profile.bio, 400),
            photo: {
                url: str(photo.url, 2000),
                base64: image(photo.base64),
                fit: pick(photo.fit, ["cover", "contain"], "cover"),
                shape: pick(photo.shape, ["circle", "rounded"], "circle"),
                background: hex(photo.background, "#1e293b"),
                link: pick(photo.link, ["", "website", "custom", ...Object.keys(SOCIALS)], ""),
                linkUrl: str(photo.linkUrl, 2000)
            },
            cover: {
                url: str(cover.url, 2000),
                base64: image(cover.base64),
                focusX: num(cover.focusX, 0, 100, 50),
                focusY: num(cover.focusY, 0, 100, 50),
                link: pick(cover.link, ["", "website", "custom", ...Object.keys(SOCIALS)], ""),
                linkUrl: str(cover.linkUrl, 2000)
            }
        },
        theme: {
            primary: hex(theme.primary, "#FFC42E"),
            secondary: hex(theme.secondary, "#F0409A"),
            font: pick(theme.font, Object.keys(FONTS), "bricolage"),
            mode: pick(theme.mode, THEME_MODES, "dark"),
            cardStyle: pick(theme.cardStyle, CARD_STYLES, "glass"),
            desktopLayout: pick(theme.desktopLayout, ["landscape", "wide"], "landscape"),
            background: {
                mode: pick(background.mode, ["ink", "color", "photo"], "ink"),
                color: hex(background.color, "#1B1640"),
                url: str(background.url, 2000),
                base64: image(background.base64),
                dim: num(background.dim, 0, 80, 35),
                blur: num(background.blur, 0, 24, 0)
            }
        },
        contact: {
            phone: str(contact.phone, 40),
            whatsapp: { number: str(whatsapp.number, 40), message: str(whatsapp.message, 500) },
            email: { address: str(email.address, 120), subject: str(email.subject, 150) },
            website: str(contact.website, 2000),
            address: {
                street: str(address.street, 120),
                postalCode: str(address.postalCode, 20),
                city: str(address.city, 80),
                country: str(address.country, 60),
                googleMapsUrl: str(address.googleMapsUrl, 2000),
                appleMapsUrl: str(address.appleMapsUrl, 2000)
            },
            buttons: Object.fromEntries(["call", "whatsapp", "mail", "route"].map((key) => [key, bool(obj(contact.buttons)[key], true)])),
            /* volgorde: geldige sleutels uit de config, ontbrekende achteraan */
            order: [...new Set([...list(contact.order).filter((key) => ["call", "whatsapp", "mail", "route"].includes(key)), "call", "whatsapp", "mail", "route"])]
        },
        hours: {
            show: bool(hours.show, false),
            timezone: str(hours.timezone, 60) || "Europe/Amsterdam",
            days: DAY_KEYS.map((day, index) => {
                const entry = obj(list(hours.days).find((item) => isObj(item) && item.day === day) || list(hours.days)[index]);
                return { day, open: time(entry.open, "09:00"), close: time(entry.close, "17:00"), closed: bool(entry.closed, false) };
            }),
            holidays: bool(hours.holidays, true),
            exceptions: list(hours.exceptions).filter(isObj).map((item) => {
                const from = DateKey.valid(item.from), to = DateKey.valid(item.to);
                return { from, to: to && to > from ? to : "", closed: bool(item.closed, true), open: time(item.open, "09:00"), close: time(item.close, "17:00"), note: str(item.note, 40) };
            }).slice(0, 30)   // een nieuwe regel in de editor heeft nog geen datum: die telt pas mee als hij is ingevuld
        },
        links: list(src.links).filter(isObj).slice(0, 24).map((link) => ({
            id: str(link.id, 40) || uid(),
            title: str(link.title, 80),
            subtitle: str(link.subtitle, 120),
            icon: pick(link.icon, Object.keys(ICONS), "link"),
            url: str(link.url, 2000),
            featured: bool(link.featured, false),
            popover: bool(link.popover, false),
            quote: bool(link.quote, false),
            active: bool(link.active, true)
        })),
        quote: {
            products: list(quote.products).map((item) => str(item, 60).trim()).filter(Boolean).slice(0, 12)
        },
        moreLinks: list(src.moreLinks).filter(isObj).slice(0, 8).map((link) => ({
            id: str(link.id, 40) || uid(),
            title: str(link.title, 80),
            subtitle: str(link.subtitle, 120),
            icon: pick(link.icon, Object.keys(ICONS), "link"),
            url: str(link.url, 2000),
            active: bool(link.active, true)
        })),
        socials: list(src.socials).filter(isObj).slice(0, 16).map((social) => ({
            platform: pick(social.platform, Object.keys(SOCIALS), "website"),
            url: str(social.url, 2000),
            active: bool(social.active, true)
        })),
        gallery: list(src.gallery).filter(isObj).slice(0, 12).map((item) => ({
            id: str(item.id, 40) || uid(),
            url: str(item.url, 2000),
            base64: image(item.base64),
            caption: str(item.caption, 120),
            active: bool(item.active, true)
        })),
        announcements: list(src.announcements).filter(isObj).slice(0, 12).map((item) => ({
            id: str(item.id, 40) || uid(),
            text: str(item.text, 120),
            from: DateKey.valid(item.from),
            to: DateKey.valid(item.to),
            link: pick(item.link, ["", "quote", "website", "custom"], ""),
            linkUrl: str(item.linkUrl, 2000),
            active: bool(item.active, true)
        })),
        stats: {
            provider: pick(obj(src.stats).provider, ["", "goatcounter", "umami"], ""),
            site: str(obj(src.stats).site, 200).trim()
        },
        reviews: {
            show: bool(reviews.show, true),
            url: str(reviews.url, 2000),
            label: str(reviews.label, 60).trim() || "Laat een review achter"
        },
        business: {
            show: bool(business.show, false),
            kvk: str(business.kvk, 40),
            vat: str(business.vat, 40),
            iban: str(business.iban, 50)
        },
        vcard: {
            note: str(vcard.note, 500),
            categories: list(vcard.categories).map((item) => str(item, 40).trim()).filter(Boolean).slice(0, 12)
        },
        labels: {
            saveContact: str(labels.saveContact, 40).trim() || "Opslaan in contacten",
            /* de oude standaardzin uit een eerder opgeslagen versie wordt de nieuwe */
            saveHint: str(labels.saveHint, 120) === "Tik, open het bestand en bevestig = klaar!" ? DEFAULT_CONFIG.labels.saveHint : str(labels.saveHint, 120),
            moreLinks: str(labels.moreLinks, 40).trim() || "Handige links",
            gallery: str(labels.gallery, 40).trim() || "Ons werk"
        },
        visible: Object.fromEntries(["tagline", "bio", "saveHint", "cover", "gallery", "moreLinks", "handoff"].map((key) => [key, bool(obj(src.visible)[key], true)])),
        options: {
            shareUrl: str(options.shareUrl, 2000),
            showTextSize: bool(options.showTextSize, true),
            showEditButton: bool(options.showEditButton, true),
            cookieNotice: bool(options.cookieNotice, true)
        }
    };
}

/* ==========================================================================
   5. AUTH — voorbereid op inloggen
   Nu mag iedereen de editor openen en blijft alles in de eigen browser. Zodra
   er een backend onder hangt: toon in canEdit() het inlogscherm en geef in
   getToken() het sessietoken terug. De rest van de code hoeft niet te wijzigen.
   ========================================================================== */
const Auth = {
    async getToken() { return null; },
    async canEdit() { return true; }
};

/* ==========================================================================
   6. STORAGEADAPTER — de enige plek die weet waar profielen staan
   --------------------------------------------------------------------------
   De UI gebruikt uitsluitend deze vijf functies:
     loadProfile(id)          → { config, source, savedAt, error }
     saveProfile(config, id)  → het opgeslagen record
     resetProfile(id)         → de standaardconfig
     exportJSON(config)       → JSON-tekst
     importJSON(text)         → gevalideerde config (gooit een Error met uitleg)
   Daaronder zit een driver met drie async-functies: load, save en remove.
   Een andere backend aansluiten = een driver toevoegen, de UI blijft gelijk:
     • REST: zet APP.storage.driver op "rest" en vul baseUrl in.
     • Supabase/Firebase: StorageAdapter.use({ label, load, save, remove }), bijv.
         load:   (id) => supabase.from("profiles").select("record").eq("id", id).maybeSingle().then((r) => r.data && r.data.record)
         save:   (id, record) => supabase.from("profiles").upsert({ id, record })
         remove: (id) => supabase.from("profiles").delete().eq("id", id)
   Een record is { schemaVersion, savedAt, config }.
   ========================================================================== */
const StorageAdapter = (() => {
    const key = (id) => `${APP.storagePrefix}:profile:${id}`;
    const endpoint = (id) => `${APP.storage.rest.baseUrl.replace(/\/+$/, "")}/profiles/${encodeURIComponent(id)}`;
    const authHeaders = async () => {
        const token = await Auth.getToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
    };
    const request = async (id, init = {}) => {
        const response = await fetch(endpoint(id), { ...init, headers: { ...(init.headers || {}), ...(await authHeaders()) } });
        if (response.status === 404 && (!init.method || init.method === "GET")) return null;
        if (!response.ok) throw new Error(`De server gaf een fout (${response.status}).`);
        return response.status === 204 ? null : response.json().catch(() => null);
    };

    const drivers = {
        local: {
            label: "deze browser",
            async load(id) {
                const stored = localStorage.getItem(key(id));
                return stored ? JSON.parse(stored) : null;
            },
            async save(id, record) { localStorage.setItem(key(id), JSON.stringify(record)); },
            async remove(id) { localStorage.removeItem(key(id)); }
        },
        rest: {
            label: "de cloud",
            load: (id) => request(id),
            save: (id, record) => request(id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(record) }),
            remove: (id) => request(id, { method: "DELETE" })
        }
    };
    let driver = drivers[APP.storage.driver] || drivers.local;

    return {
        /* Tekst voor de UI, bijvoorbeeld "Opgeslagen in deze browser". */
        get label() { return driver.label || "de opslag"; },
        get isLocal() { return driver === drivers.local; },
        use(custom) { driver = custom; },

        async loadProfile(id = state.profileId) {
            try {
                const record = await driver.load(id);
                if (record && isObj(record.config)) return { config: normalizeConfig(record.config), source: "saved", savedAt: record.savedAt || null, error: null };
            } catch (error) {
                return { config: normalizeConfig(DEFAULT_CONFIG), source: "default", savedAt: null, error };
            }
            return { config: normalizeConfig(DEFAULT_CONFIG), source: "default", savedAt: null, error: null };
        },

        async saveProfile(config, id = state.profileId) {
            const record = { schemaVersion: DEFAULT_CONFIG.schemaVersion, savedAt: new Date().toISOString(), config: normalizeConfig(config) };
            await driver.save(id, record);
            return record;
        },

        async resetProfile(id = state.profileId) {
            await driver.remove(id);
            return normalizeConfig(DEFAULT_CONFIG);
        },

        exportJSON(config) {
            return JSON.stringify(normalizeConfig(config), null, 2);
        },

        importJSON(text) {
            let data;
            try {
                data = JSON.parse(text);
            } catch (error) {
                throw new Error("Dit is geen geldig JSON-bestand.");
            }
            if (isObj(data) && isObj(data.config)) data = data.config;   // een volledig record mag ook
            if (!isObj(data) || !isObj(data.profile)) throw new Error("Dit bestand bevat geen kaartconfiguratie.");
            return normalizeConfig(data);
        }
    };
})();

/* ==========================================================================
   7. THEMA — kleuren, lettertype, donker/licht, lettergrootte
   ========================================================================== */
const FONT_FALLBACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const FONTS = {
    bricolage: { label: "Bricolage", note: "Karaktervol", display: '"Bricolage Grotesque"', body: '"Figtree"', query: "family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Figtree:wght@400..800" },
    jakarta: { label: "Jakarta", note: "Modern", display: '"Plus Jakarta Sans"', body: '"Plus Jakarta Sans"', query: "family=Plus+Jakarta+Sans:wght@400..800" },
    sora: { label: "Sora", note: "Strak", display: '"Sora"', body: '"Inter"', query: "family=Sora:wght@500..800&family=Inter:wght@400..700" },
    outfit: { label: "Outfit", note: "Rond en vriendelijk", display: '"Outfit"', body: '"Outfit"', query: "family=Outfit:wght@400..800" },
    space: { label: "Space", note: "Technisch", display: '"Space Grotesk"', body: '"DM Sans"', query: "family=Space+Grotesk:wght@500..700&family=DM+Sans:opsz,wght@9..40,400..700" },
    manrope: { label: "Manrope", note: "Zakelijk", display: '"Manrope"', body: '"Manrope"', query: "family=Manrope:wght@400..800" },
    fraunces: { label: "Fraunces", note: "Warm, met schreef", display: '"Fraunces"', body: '"Figtree"', query: "family=Fraunces:opsz,wght@9..144,500..800&family=Figtree:wght@400..800" },
    playfair: { label: "Playfair", note: "Klassiek", display: '"Playfair Display"', body: '"Source Sans 3"', query: "family=Playfair+Display:wght@500..800&family=Source+Sans+3:wght@400..700" },
    system: { label: "Systeem", note: "Geen download", display: "system-ui", body: "system-ui", query: "" }
};

const Theme = {
    lightQuery: matchMedia("(prefers-color-scheme: light)"),

    /* Wat de bezoeker kiest gaat vóór op de standaard uit de config. */
    mode() {
        const mode = state.ui.mode || state.config.theme.mode;
        return mode === "auto" ? (this.lightQuery.matches ? "light" : "dark") : mode;
    },

    apply() {
        const root = document.documentElement;
        const theme = state.config.theme;
        const mode = this.mode();
        const font = FONTS[theme.font] || FONTS.bricolage;
        const surface = mode === "dark" ? [26, 21, 66] : mode === "warm" ? [255, 249, 240] : [250, 249, 253];
        const p = Color.parse(theme.primary), s = Color.parse(theme.secondary), p2 = Color.mix(p, s, .28);
        const bg = theme.background, bgColor = Color.parse(bg.color);
        const photo = bg.mode === "photo" ? safeImg(bg.base64) || safeImg(bg.url) : "";
        const vars = {
            "--bg-color": Color.css(bgColor),
            "--bg-color2": Color.css(Color.mix(bgColor, [0, 0, 0], .45)),
            "--bg-dim": String(bg.dim / 100),
            "--bg-blur": `${bg.blur}px`,
            "--p": Color.css(p),
            "--p2": Color.css(p2),
            "--s": Color.css(s),
            "--t": Color.css(Color.third(p, s)),
            "--on-p": Color.css(Color.on(p, p2)),
            "--p-ink": Color.css(Color.readable(p, surface)),
            "--s-ink": Color.css(Color.readable(s, surface)),
            "--font-display": `${font.display}, ${font.body}, ${FONT_FALLBACK}`,
            "--font-body": `${font.body}, ${FONT_FALLBACK}`
        };
        root.dataset.theme = mode;
        root.dataset.cardStyle = theme.cardStyle;
        root.dataset.desktop = theme.desktopLayout;
        root.dataset.bg = bg.mode === "photo" && !photo ? "ink" : bg.mode;   // foto gekozen maar nog niet ingesteld: standaard
        root.dataset.text = String(state.ui.textScale);
        Object.entries(vars).forEach(([name, value]) => root.style.setProperty(name, value));
        this.photo(photo);

        const fontLink = $("#font-link");
        const href = font.query ? `https://fonts.googleapis.com/css2?${font.query}&display=swap` : "";
        if (href && fontLink.getAttribute("href") !== href) fontLink.setAttribute("href", href);
        if (!href) fontLink.removeAttribute("href");

        const themeColor = $('meta[name="theme-color"]');
        if (themeColor) themeColor.setAttribute("content", mode === "dark" ? "#0f0b29" : mode === "warm" ? "#f6ecdc" : "#f4f2fa");

        /* Kleine cache voor het script in de <head>, zodat een volgend bezoek meteen goed opent. */
        try {
            localStorage.setItem(`${APP.storagePrefix}:theme:${state.profileId}`, JSON.stringify({ mode: theme.mode, cardStyle: theme.cardStyle, desktop: theme.desktopLayout, bg: root.dataset.bg, vars }));
        } catch (error) { /* geen opslag: niet erg */ }
    },

    /* De achtergrondfoto staat op één element, niet in een CSS-variabele: zo'n lange data-URL
       zou anders door elk element op de pagina worden geërfd. Alleen bijwerken als hij verandert. */
    photoKey: "",
    photo(src) {
        const node = $(".backdrop__photo");
        const key = src ? `${src.length}|${src.slice(0, 80)}|${src.slice(-80)}` : "";
        if (!node || key === this.photoKey) return;
        this.photoKey = key;
        node.style.backgroundImage = src ? `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")` : "";
    },

    /* Licht, warm of donker; de nieuwe weergave loopt als een cirkel uit vanaf de gekozen knop */
    set(next, origin) {
        if (!THEME_CHOICES.some(([key]) => key === next) || next === this.mode()) return;
        const commit = () => {
            state.ui.mode = next;
            Prefs.save();
            this.apply();
            Card.render();
            const button = visible('[data-menu="theme"]');
            if (button) { button.classList.add("is-swapped"); button.focus({ preventScroll: true }); }
        };
        const root = document.documentElement;
        if (!document.startViewTransition || Platform.reducedMotion.matches) {
            root.classList.add("theme-fade");
            commit();
            setTimeout(() => root.classList.remove("theme-fade"), 500);
            return;
        }
        const rect = origin && origin.isConnected ? origin.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        document.startViewTransition(commit).ready.then(() => {
            root.animate(
                { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                { duration: 620, easing: "cubic-bezier(.22, 1, .36, 1)", pseudoElement: "::view-transition-new(root)" }
            );
        }).catch(() => { /* overgang afgebroken: het thema is al gewisseld */ });
    },

    setTextScale(level) {
        state.ui.textScale = level;
        Prefs.save();
        document.documentElement.dataset.text = String(level);
        Card.render();
        /* op de telefoon is het lijstje na de keuze dicht: dan terug naar de knop die het opende */
        const button = visible(`[data-action="text-scale"][data-level="${level}"]`) || visible('[data-menu="size"]');
        if (button) button.focus({ preventScroll: true });
    }
};

/* ==========================================================================
   8. OPENINGSTIJDEN
   ========================================================================== */
const Hours = {
    /* Dag (0 = maandag) en minuten sinds middernacht, in de tijdzone van het bedrijf. */
    now(timezone) {
        try {
            const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
            const part = (type) => (parts.find((item) => item.type === type) || {}).value;
            const index = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(part("weekday"));
            const date = DateKey.valid(`${part("year")}-${part("month")}-${part("day")}`);
            if (index < 0 || !date) throw new Error("onbekende dag");
            return { index, date, minutes: (parseInt(part("hour"), 10) % 24) * 60 + parseInt(part("minute"), 10) };
        } catch (error) {
            const now = new Date();   // onbekende tijdzone: reken met de tijd van het toestel
            const date = DateKey.format(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
            return { index: (now.getDay() + 6) % 7, date, minutes: now.getHours() * 60 + now.getMinutes() };
        }
    },

    /* De tijden van één datum: eigen uitzondering gaat voor een feestdag, een feestdag voor de gewone week */
    day(hours, key) {
        const custom = key ? hours.exceptions.find((item) => item.from && key >= item.from && key <= (item.to || item.from)) : null;
        if (custom) return custom.closed
            ? { closed: true, note: custom.note || "Afwijkend gesloten", special: "custom" }
            : { closed: false, open: custom.open, close: custom.close, note: custom.note || "Afwijkende tijden", special: "custom" };
        const holiday = key && hours.holidays ? Holidays.name(key) : "";
        if (holiday) return { closed: true, note: holiday, special: "holiday" };
        const regular = hours.days[key ? DateKey.weekday(key) : 0];
        return { closed: regular.closed, open: regular.open, close: regular.close, note: "", special: "" };
    },

    status(hours) {
        const { minutes, date } = this.now(hours.timezone);
        const toMinutes = (text) => { const [h, m] = text.split(":").map(Number); return h * 60 + m; };
        const today = this.day(hours, date), yesterday = this.day(hours, DateKey.add(date, -1));
        const note = today.special ? ` · ${today.note}` : "";
        if (!today.closed) {
            const opens = toMinutes(today.open), closes = toMinutes(today.close);
            const openNow = closes > opens ? minutes >= opens && minutes < closes : minutes >= opens;   // sluit na middernacht
            if (openNow) return { open: true, label: "Nu open", detail: `Sluit om ${today.close}${note}` };
        }
        if (!yesterday.closed && toMinutes(yesterday.close) <= toMinutes(yesterday.open) && minutes < toMinutes(yesterday.close)) {
            return { open: true, label: "Nu open", detail: `Sluit om ${yesterday.close}` };
        }
        /* Vandaag dicht vanwege een feestdag of vakantie: dat staat er eerst bij */
        const reason = today.special && today.closed ? `${today.note} · ` : "";
        for (let offset = 0; offset <= 62; offset++) {
            const key = DateKey.add(date, offset), day = this.day(hours, key);
            if (day.closed || (offset === 0 && minutes >= toMinutes(day.open))) continue;
            const when = offset === 0 ? "" : offset === 1 ? "morgen " : offset < 7 ? `${DAY_LONG[DateKey.weekday(key)]} ` : `${DateKey.label(key)} `;
            return { open: false, label: "Nu gesloten", detail: `${reason}${reason ? "opent" : "Opent"} ${when}om ${day.open}` };
        }
        return { open: false, label: "Gesloten", detail: today.special ? today.note : "" };
    },

    /* Komende afwijkende dagen (feestdagen en eigen uitzonderingen), samengevoegd tot periodes.
       Een feestdag waarop je toch al dicht bent (zondag), laten we weg. */
    upcoming(hours, { days = 60, max = 4 } = {}) {
        const { date } = this.now(hours.timezone), out = [];
        for (let offset = 0; offset < days; offset++) {
            const key = DateKey.add(date, offset), day = this.day(hours, key);
            if (!day.special || (day.special === "holiday" && hours.days[DateKey.weekday(key)].closed)) continue;
            const value = day.closed ? "gesloten" : `${day.open}–${day.close}`;
            const last = out[out.length - 1];
            if (last && last.note === day.note && last.value === value && DateKey.add(last.to, 1) === key) last.to = key;
            else out.push({ from: key, to: key, note: day.note, value });
        }
        return out.slice(0, max).map((range) => ({
            label: range.note,
            value: `${DateKey.label(range.from)}${range.to !== range.from ? ` – ${DateKey.label(range.to)}` : ""}: ${range.value}`
        }));
    },

    /* Opeenvolgende dagen met dezelfde tijden worden één regel: "Ma–Vr 09:00–17:00". */
    groups(hours) {
        const { index } = this.now(hours.timezone);
        const groups = [];
        hours.days.forEach((day, i) => {
            const value = day.closed ? "Gesloten" : `${day.open}–${day.close}`;
            const last = groups[groups.length - 1];
            if (last && last.value === value) last.to = i;
            else groups.push({ from: i, to: i, value });
        });
        return groups.map((group) => ({
            label: group.from === group.to ? DAY_SHORT[group.from] : `${DAY_SHORT[group.from]}–${DAY_SHORT[group.to]}`,
            value: group.value,
            today: index >= group.from && index <= group.to
        }));
    },

    summary(hours) {
        return this.groups(hours).map((group) => `${group.label} ${group.value.toLowerCase()}`).join(", ");
    }
};

