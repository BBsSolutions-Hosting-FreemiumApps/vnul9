/* ==========================================================================
   9. VCARD — het contactbestand (.vcf, vCard 3.0)
   Versie 3.0 wordt door iOS, Android, Outlook en Google Contacten het breedst
   gelezen. Regels eindigen op CRLF en worden op 75 bytes afgebroken (RFC 2426).
   ========================================================================== */
function loadImage(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        if (/^https?:/i.test(src) && new URL(src).origin !== location.origin) image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("De afbeelding kon niet worden geladen."));
        image.src = src;
    });
}

const VCard = {
    photoSignature: "",

    /* Tekstwaarde: backslash, komma, puntkomma en regeleinden ontsnappen. */
    text: (value) => String(value == null ? "" : value).replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;"),

    /* Lange regels afbreken; een vervolgregel begint met een spatie. Telt bytes, zodat een teken met accent heel blijft. */
    fold(line) {
        const encoder = new TextEncoder();
        const out = [];
        let current = "", bytes = 0;
        for (const ch of line) {
            const size = ch.charCodeAt(0) < 128 ? 1 : encoder.encode(ch).length;
            if (bytes + size > 75) {
                out.push(current);
                current = " " + ch;
                bytes = 1 + size;
            } else {
                current += ch;
                bytes += size;
            }
        }
        out.push(current);
        return out.join("\r\n");
    },

    note(config) {
        const parts = [];
        if (config.vcard.note || config.profile.tagline) parts.push(config.vcard.note || config.profile.tagline);
        if (config.hours.show) parts.push(`Openingstijden: ${Hours.summary(config.hours)}.`);
        if (config.business.show) {
            const facts = [["KvK", config.business.kvk], ["Btw", config.business.vat], ["IBAN", config.business.iban]]
                .filter(([, value]) => value.trim()).map(([label, value]) => `${label} ${value.trim()}`);
            if (facts.length) parts.push(`${facts.join(", ")}.`);
        }
        return parts.join("\n");
    },

    /* compact: alleen de kern, zonder foto en notitie. Voor de QR-code, die klein moet blijven. */
    build(config, { compact = false } = {}) {
        const { profile, contact } = config;
        const t = this.text;
        const name = fullName(config);
        const lines = ["BEGIN:VCARD", "VERSION:3.0"];
        lines.push(`N:${t(profile.lastName)};${t(profile.firstName)};;;`);
        lines.push(`FN:${t(name || profile.company)}`);
        if (profile.company) lines.push(`ORG:${t(profile.company)}`);
        if (!name && profile.company) lines.push("X-ABShowAs:COMPANY");
        if (profile.jobTitle) lines.push(`TITLE:${t(profile.jobTitle)}`);

        let group = 0;
        const phone = digits(contact.phone), whatsapp = digits(contact.whatsapp.number);
        if (phone) lines.push(`TEL;TYPE=${/^(\+316|06)/.test(phone) ? "CELL" : "WORK,VOICE"}:${phone}`);
        if (whatsapp && whatsapp !== phone) {
            group++;
            lines.push(`item${group}.TEL:${whatsapp}`, `item${group}.X-ABLabel:WhatsApp`);
        }
        if (contact.email.address.trim()) lines.push(`EMAIL;TYPE=INTERNET,WORK:${t(contact.email.address.trim())}`);
        const website = safeUrl(contact.website);
        if (website) lines.push(`URL:${website}`);
        const address = contact.address;
        if (address.street || address.city || address.postalCode) {
            lines.push(`ADR;TYPE=WORK:;;${t(address.street)};${t(address.city)};;${t(address.postalCode)};${t(address.country)}`);
        }

        if (!compact) {
            config.socials.forEach((social) => {
                const url = safeUrl(social.url);
                if (!url || social.active === false) return;
                group++;
                lines.push(`item${group}.URL:${url}`, `item${group}.X-ABLabel:${t(SOCIALS[social.platform].label)}`);
            });
            if (config.vcard.categories.length) lines.push(`CATEGORIES:${config.vcard.categories.map(t).join(",")}`);
            const note = this.note(config);
            if (note) lines.push(`NOTE:${t(note)}`);
            if (state.photo) lines.push(`PHOTO;ENCODING=b;TYPE=JPEG:${state.photo.base64}`);
            lines.push(`REV:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`);
        }
        lines.push("END:VCARD");
        return lines.map((line) => this.fold(line)).join("\r\n") + "\r\n";
    },

    filename: (config) => `${slug(displayName(config))}.vcf`,

    /* Start de download direct in de klik, zodat ook iOS hem toelaat. */
    download(config) {
        downloadBlob(this.filename(config), new Blob([this.build(config)], { type: "text/vcard;charset=utf-8" }));
    },

    file(config) {
        return new File([this.build(config)], this.filename(config), { type: "text/vcard" });
    },

    canShareFile(config) {
        try {
            return !!(navigator.canShare && navigator.canShare({ files: [this.file(config)] }));
        } catch (error) {
            return false;
        }
    },

    /*
       Maakt vooraf een vierkante JPEG van de profielfoto. Die gaat mee in het .vcf-bestand
       (een contact-app haalt geen foto van een URL), in het midden van de QR-code en in het favicon.
       Eerst de URL; komt die van een andere site zonder CORS, dan de ingebouwde base64-versie.
    */
    async preparePhoto() {
        const photo = state.config.profile.photo;
        const signature = [photo.url, photo.base64.length, photo.base64.slice(-24), photo.fit, photo.background].join("|");
        if (signature === this.photoSignature) return;
        this.photoSignature = signature;
        let result = null;
        for (const src of [safeImg(photo.url), safeImg(photo.base64)].filter(Boolean)) {
            try {
                const image = await loadImage(src);
                const size = 400, contain = photo.fit === "contain";
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = size;
                const ctx = canvas.getContext("2d");
                ctx.fillStyle = contain ? photo.background : "#ffffff";
                ctx.fillRect(0, 0, size, size);
                const w = image.naturalWidth || size, h = image.naturalHeight || size;
                const scale = contain ? Math.min((size * .74) / w, (size * .74) / h) : Math.max(size / w, size / h);
                ctx.drawImage(image, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
                const dataUrl = canvas.toDataURL("image/jpeg", .86);
                result = { dataUrl, base64: dataUrl.split(",")[1] };
                break;
            } catch (error) { /* deze bron lukt niet: probeer de volgende */ }
        }
        if (this.photoSignature !== signature) return;   // intussen is er een nieuwere foto gekozen
        state.photo = result;
        const defaults = DEFAULT_CONFIG.profile.photo;
        const favicon = $('link[rel="icon"]');
        if (favicon && result && (photo.url !== defaults.url || photo.base64 !== defaults.base64)) {
            favicon.type = "image/jpeg";
            favicon.href = result.dataUrl;
        }
        ShareSheet.renderQr();
        Card.render();   // de QR-code onder de kaart krijgt het logo
    }
};
VCard.preparePhotoSoon = debounce(() => VCard.preparePhoto(), 400);

/* ==========================================================================
   10. QR-CODE
   De matrix komt van lean-qr (onderaan dit bestand); hier wordt hij getekend
   als raster van ronde punten, met afgeronde hoekogen en optioneel het logo.
   ========================================================================== */
const QR = {
    roundSize: .3,   // doorsnede van een rond logo, als deel van de breedte (getest t/m .34: leesbaar met Q en H)
    /* level: foutcorrectie "L" | "M" | "Q" | "H". Met logo minimaal "Q" (beter "H"), want het logo dekt punten af.
       round: rond logo zoals de profielfoto; de punten lopen er netjes omheen. */
    layout(text, { level = "M", logo = false, round = false } = {}) {
        const code = LeanQR.generate(text, { minCorrectionLevel: LeanQR.correction[level] });
        const n = code.size;
        const hole = logo ? Math.max(5, Math.round(n * (round ? this.roundSize : .2)) | 1) : 0;   // oneven aantal modules, precies in het midden
        const from = (n - hole) / 2, to = from + hole, c = n / 2;
        const badge = hole / 2 - .25, cut = badge + .65;   // wit rondje en de afstand die de punten ervan houden
        const inEye = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
        const inHole = (x, y) => hole > 0 && (round ? Math.hypot(x + .5 - c, y + .5 - c) < cut : x >= from && x < to && y >= from && y < to);
        const dots = [];
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) if (code.get(x, y) && !inEye(x, y) && !inHole(x, y)) dots.push([x, y]);
        }
        return { n, dots, hole, from, badge, round: hole > 0 && round };
    },

    svg(text, { level = "M", logo = "", round = false } = {}) {
        const { n, dots: points, hole, from, badge: radius, round: isRound } = this.layout(text, { level, logo: !!logo, round });
        const quiet = 3, total = n + quiet * 2, c = n / 2;
        /* Ronde punten die elkaar net raken: kleiner leest slechter (getest met jsQR en ZXing op 150–400 px) */
        const dots = points.map(([x, y]) => `M${x} ${y}.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0`).join("");
        const eye = (x, y) =>
            `<path fill-rule="evenodd" d="M${x + 2.2} ${y}h2.6a2.2 2.2 0 0 1 2.2 2.2v2.6a2.2 2.2 0 0 1-2.2 2.2h-2.6a2.2 2.2 0 0 1-2.2-2.2v-2.6a2.2 2.2 0 0 1 2.2-2.2z` +
            `M${x + 2.3} ${y + 1}h2.4a1.3 1.3 0 0 1 1.3 1.3v2.4a1.3 1.3 0 0 1-1.3 1.3h-2.4a1.3 1.3 0 0 1-1.3-1.3v-2.4a1.3 1.3 0 0 1 1.3-1.3z"/>` +
            `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".9"/>`;
        const clip = `qr-clip-${uid()}`, r = (radius - .55).toFixed(3);
        const badge = !hole ? "" : isRound
            ? `<circle cx="${c}" cy="${c}" r="${radius.toFixed(3)}" fill="#fff"/>` +
              `<clipPath id="${clip}"><circle cx="${c}" cy="${c}" r="${r}"/></clipPath>` +
              `<image href="${esc(logo)}" x="${(c - r).toFixed(3)}" y="${(c - r).toFixed(3)}" width="${(2 * r).toFixed(3)}" height="${(2 * r).toFixed(3)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`
            : `<rect x="${from + .25}" y="${from + .25}" width="${hole - .5}" height="${hole - .5}" rx="${(hole * .24).toFixed(2)}" fill="#fff"/>` +
              `<clipPath id="${clip}"><rect x="${from + .8}" y="${from + .8}" width="${hole - 1.6}" height="${hole - 1.6}" rx="${(hole * .18).toFixed(2)}"/></clipPath>` +
              `<image href="${esc(logo)}" x="${from + .8}" y="${from + .8}" width="${hole - 1.6}" height="${hole - 1.6}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-quiet} ${-quiet} ${total} ${total}" role="img" aria-label="QR-code">` +
            `<rect x="${-quiet}" y="${-quiet}" width="${total}" height="${total}" fill="#fff"/>` +
            `<g fill="#16122e"><path d="${dots}"/>${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}</g>${badge}</svg>`;
    },

    /* Zet de SVG om naar een PNG (voor drukwerk, stickers of een e-mailhandtekening). */
    async png(svg, size = 1024) {
        const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
        const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        canvas.getContext("2d").drawImage(image, 0, 0, size, size);
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("De PNG kon niet worden gemaakt."))), "image/png");
        });
    }
};

/* ==========================================================================
   11. TOASTS
   ========================================================================== */
function toast(message, { tone = "ok", duration = 2800 } = {}) {
    const host = $("#toasts");
    const node = document.createElement("div");
    node.className = `toast${tone === "error" ? " toast--error" : ""}`;
    node.innerHTML = `${icon(tone === "error" ? "warning-circle" : "check-circle-fill")}<span>${esc(message)}</span>`;
    host.appendChild(node);
    while (host.children.length > 3) host.firstElementChild.remove();
    setTimeout(() => {
        node.classList.add("is-leaving");
        setTimeout(() => node.remove(), 260);
    }, duration);
}

/* ==========================================================================
   12. DE KAART
   De kaart bestaat uit vakken ("slots"). Elk vak heeft een functie die HTML
   teruggeeft op basis van de config. render() vervangt alleen de vakken waarvan
   de HTML is veranderd, zodat typen in de editor de rest met rust laat.
   ========================================================================== */
const prettyUrl = (url) => String(url).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");

/* Toont eerst de ingebouwde afbeelding en wisselt naar de URL zodra die geladen is. */
function upgradeImage(image) {
    const url = image && image.dataset.upgrade;
    if (!url) return;
    const probe = new Image();
    probe.onload = () => { if (image.isConnected) image.src = url; };
    probe.src = url;
}

/* Directe acties: label, icoon en kleur. De kleur is herkenbaar per kanaal (WhatsApp in zijn eigen groen). */
const QUICK = {
    call: { label: "Bellen", icon: "phone", color: "#2563EB" },
    whatsapp: { label: "WhatsApp", icon: "whatsapp-logo", color: "#25D366" },
    mail: { label: "Mail", icon: "envelope-simple", color: "#7C3AED" },
    route: { label: "Route", icon: "navigation-arrow", color: "#E11D48" }
};
function quickItems(config) {
    const contact = config.contact, list = [];
    const phone = digits(contact.phone), whatsapp = whatsappUrl(contact.whatsapp), mail = contact.email.address.trim();
    const mailHref = mail ? safeUrl(`mailto:${mail}${contact.email.subject ? `?subject=${encodeURIComponent(contact.email.subject)}` : ""}`) : "";
    const on = contact.buttons || {};   // tijdelijk verborgen knoppen (oogje in de editor)
    const has = { call: !!phone, whatsapp: !!whatsapp, mail: !!mailHref, route: !!(contact.address.street || contact.address.city) };
    (contact.order || ["call", "whatsapp", "mail", "route"]).forEach((key) => { if (has[key] && on[key] !== false) list.push({ key }); });
    return list.map((item) => {
        const meta = QUICK[item.key], rgb = Color.parse(meta.color);
        return { ...item, ...meta, rgb: Color.css(rgb), on: Color.css(Color.on(rgb)) };
    });
}

/*
   Popover onder de directe acties. Telefoon: tik opent hem, de hoofdactie staat groot bovenaan
   (een tik extra, maar geen per ongeluk gebelde nummers en meteen kopiëren). Desktop: hover opent
   hem na een korte pauze, klikken zet hem vast. Sluiten: buiten tikken, Escape of het kruisje.
*/
const QuickPop = {
    el: null,
    kind: "",
    pinned: false,
    openTimer: 0,
    closeTimer: 0,

    get isOpen() { return !!this.el && !this.el.hidden; },

    content(kind, config) {
        const contact = config.contact;
        const copy = (value, label, what) =>
            `<button type="button" class="btn btn--soft" data-action="copy" data-copy="${esc(value)}" data-label="${esc(label)}">${icon("copy")}<span>Kopieer<span class="sr-only"> ${what}</span></span></button>`;
        const go = (href, name, text, external) =>
            `<a class="btn qa-pop__go" href="${esc(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${icon(name)}<span>${text}</span></a>`;
        let label = "", value = "", note = "", actions = "";
        if (kind === "call") {
            const shown = formatPhone(contact.phone);
            label = "Telefoon";
            value = esc(shown);
            actions = go(`tel:${digits(contact.phone)}`, "phone", "Bel nu") + copy(shown, "Telefoonnummer", "nummer");
        } else if (kind === "whatsapp") {
            const shown = formatPhone(contact.whatsapp.number);
            label = "WhatsApp";
            value = esc(shown);
            if (contact.whatsapp.message) note = `<p class="qa-pop__note">Je bericht staat al klaar: “${esc(contact.whatsapp.message)}”</p>`;
            actions = go(whatsappUrl(contact.whatsapp), "whatsapp-logo", "Open WhatsApp", true) + copy(shown, "Nummer", "nummer");
        } else if (kind === "mail") {
            const mail = contact.email.address.trim();
            label = "E-mail";
            value = esc(mail).replace("@", "@<wbr>");
            actions = go(safeUrl(`mailto:${mail}${contact.email.subject ? `?subject=${encodeURIComponent(contact.email.subject)}` : ""}`), "envelope-simple", "Stuur e-mail")
                + copy(mail, "E-mailadres", "e-mailadres");
        } else if (kind.startsWith("link:")) {
            const link = config.links.find((entry) => entry.id === kind.slice(5));
            const href = safeUrl(link.url);
            label = esc(link.title.trim() || "Website");
            value = esc(prettyUrl(href));
            actions = go(href, "arrow-square-out", "Open website", isExternal(href)) + copy(href, "Link", "link");
            return `
            <span class="qa-pop__arrow" aria-hidden="true"></span>
            <div class="qa-pop__head">
                <span class="qa-pop__ico" aria-hidden="true">${icon(link.icon)}</span>
                <p class="qa-pop__text"><span class="qa-pop__label">${label}</span><span class="qa-pop__value qa-pop__value--long">${value}</span></p>
            </div>
            <button type="button" class="icon-btn icon-btn--quiet qa-pop__close" data-action="quick-close" aria-label="Sluiten">${icon("x")}</button>
            <div class="qa-pop__actions">${actions}</div>`;
        } else if (kind === "route") {
            const lines = addressLines(contact.address);
            const maps = [["apple", "Apple Maps"], ["google", "Google Maps"]];
            if (!Platform.ios) maps.reverse();   // de kaarten-app van het toestel eerst
            label = "Adres";
            value = `${esc(lines[0] || "")}${lines.length > 1 ? `<span class="sr-only">, </span><small>${esc(lines.slice(1).join(", "))}</small>` : ""}`;
            actions = go(mapsUrl(contact.address, maps[0][0]), "navigation-arrow", `Route via ${maps[0][1]}`, true)
                + `<a class="btn btn--soft" href="${esc(mapsUrl(contact.address, maps[1][0]))}" target="_blank" rel="noopener noreferrer">${icon("map-pin")}<span>${maps[1][1]}</span></a>`
                + copy(lines.join(", "), "Adres", "adres");
        }
        return `
            <span class="qa-pop__arrow" aria-hidden="true"></span>
            <div class="qa-pop__head">
                <span class="qa-pop__ico" aria-hidden="true">${icon(QUICK[kind].icon)}</span>
                <p class="qa-pop__text"><span class="qa-pop__label">${label}</span><span class="qa-pop__value${kind === "mail" ? " qa-pop__value--long" : ""}">${value}</span></p>
            </div>
            <button type="button" class="icon-btn icon-btn--quiet qa-pop__close" data-action="quick-close" aria-label="Sluiten">${icon("x")}</button>
            ${note}
            <div class="qa-pop__actions">${actions}</div>`;
    },

    /* Werkt voor de vier directe acties (data-kind) en voor links met een popover (data-id). */
    open(button, { pinned = false, focus = false } = {}) {
        const isLink = button.dataset.action === "link-pop";
        const kind = isLink ? `link:${button.dataset.id}` : button.dataset.kind;
        const item = isLink ? state.config.links.find((link) => `link:${link.id}` === kind) : quickItems(state.config).find((entry) => entry.key === kind);
        if (!item) return;
        clearTimeout(this.openTimer);
        clearTimeout(this.closeTimer);
        const target = $(isLink ? "#link-pop" : "#qa-pop");
        if (this.el && this.el !== target) this.close();
        this.el = target;
        if (this.kind !== kind || this.el.hidden) {
            this.el.innerHTML = this.content(kind, state.config);
            this.el.style.setProperty("--c", isLink ? "var(--p)" : item.rgb);
            this.el.style.setProperty("--on-c", isLink ? "var(--on-p)" : item.on);
            this.el.setAttribute("aria-label", isLink ? item.title || "Website" : item.label);
        }
        this.kind = kind;
        this.pinned = pinned;
        $$(".qa, .link--pop").forEach((node) => node.setAttribute("aria-expanded", String(node === button)));
        this.el.hidden = false;
        this.el.parentElement.classList.add("has-pop");   // het vak met de open popover ligt boven de rest (ook boven de contactknoppen)
        if (isLink) {
            /* onder de link, met het pijltje bij het icoon; past dat niet meer in de kaart, dan erboven */
            this.el.classList.remove("qa-pop--up");
            this.el.style.top = `${button.offsetTop + button.offsetHeight + 12}px`;
            const ico = $(".link__ico", button);   // het pijltje wijst naar het icoon, waar dat ook staat (de tekst is gecentreerd)
            this.el.style.setProperty("--ax", `${button.offsetLeft + (ico ? ico.offsetLeft + ico.offsetWidth / 2 : 33)}px`);
            const card = $("#card").getBoundingClientRect(), pop = this.el.getBoundingClientRect();
            if (pop.bottom > card.bottom - 8 && button.offsetTop - pop.height - 12 > 0) {
                this.el.style.top = `${button.offsetTop - pop.height - 12}px`;
                this.el.classList.add("qa-pop--up");
            }
        } else {
            const box = this.el.parentElement.getBoundingClientRect(), rect = button.getBoundingClientRect();
            this.el.style.setProperty("--ax", `${Math.round(rect.left + rect.width / 2 - box.left)}px`);
        }
        if (focus) $(".qa-pop__go", this.el).focus();
    },

    close({ restoreFocus = false } = {}) {
        clearTimeout(this.openTimer);
        clearTimeout(this.closeTimer);
        if (!this.isOpen) return;
        this.el.hidden = true;
        this.el.parentElement.classList.remove("has-pop");
        this.pinned = false;
        $$(".qa, .link--pop").forEach((node) => node.setAttribute("aria-expanded", "false"));
        const button = this.kind.startsWith("link:") ? $(`.link--pop[data-id="${this.kind.slice(5)}"]`) : $(`.qa[data-kind="${this.kind}"]`);
        if (restoreFocus && button) button.focus();
    },

    /* Met een muis: openen bij hover, sluiten als de muis zowel de knop als de popover heeft verlaten. */
    bind() {
        const card = $("#card");
        const mouse = (event) => event.pointerType === "mouse" && Platform.finePointer.matches;
        card.addEventListener("pointerover", (event) => {
            if (!mouse(event)) return;
            const button = event.target.closest(".qa, .link--pop");
            if (event.target.closest(".qa-pop")) { clearTimeout(this.closeTimer); return; }
            if (!button || (this.pinned && this.isOpen)) return;
            clearTimeout(this.closeTimer);
            clearTimeout(this.openTimer);
            this.openTimer = setTimeout(() => this.open(button), this.isOpen ? 60 : 160);
        });
        card.addEventListener("pointerout", (event) => {
            if (!mouse(event) || !event.target.closest(".qa, .link--pop, .qa-pop")) return;
            const next = event.relatedTarget;
            if (next && next.closest && next.closest(".qa, .link--pop, .qa-pop")) return;
            clearTimeout(this.openTimer);
            if (!this.pinned) this.closeTimer = setTimeout(() => this.close(), 300);
        });
        document.addEventListener("pointerdown", (event) => {
            if (this.isOpen && !event.target.closest(".qa-pop, .qa, .link--pop")) this.close();
        });
    }
};

/* Knoppen die op twee plekken staan: in de kaart (telefoon) en in de regel onder de kaart (computer) */
const Controls = {
    /* Weergave: één knop met het icoon van nu; het menu toont licht, warm en donker met uitleg */
    theme(where = "bar") {
        const mode = Theme.mode(), current = THEME_CHOICES.find(([key]) => key === mode) || THEME_CHOICES[2], id = `theme-menu-${where}`;
        return `
            <div class="thememenu menu">
                <button type="button" class="icon-btn" data-action="menu" data-menu="theme" aria-expanded="false" aria-controls="${id}" aria-label="Weergave: ${current[1].toLowerCase()}. Kies licht, warm of donker">${icon(current[2])}</button>
                <div class="thememenu__list" id="${id}" role="group" aria-label="Weergave" hidden>
                    <p class="thememenu__title">Weergave</p>
                    ${THEME_CHOICES.map(([key, label, name, hint]) => `<button type="button" class="thememenu__item" data-action="set-theme" data-mode="${key}" aria-pressed="${mode === key}">${icon(name)}<span class="thememenu__text"><strong>${label}</strong><small>${hint}</small></span></button>`).join("")}
                </div>
            </div>`;
    },
    textSize(config, ui) {
        if (!config.options.showTextSize) return "";
        const labels = ["normale letters", "grotere letters", "nog grotere letters"];
        return `<div class="textsize" role="group" aria-label="Lettergrootte">${["A", "A+", "A++"].map((text, level) =>
            `<button type="button" class="textsize__btn" data-action="text-scale" data-level="${level}" aria-pressed="${ui.textScale === level}">${text}<span class="sr-only"> ${labels[level]}</span></button>`).join("")}</div>`;
    },
    /* Telefoon en tablet: één knop in het midden; A, A+ en A++ klappen onder elkaar open (omhoog) */
    textSizeMenu(config, ui) {
        if (!config.options.showTextSize) return "";
        const names = ["A", "A+", "A++"], labels = ["Normaal", "Groter", "Nog groter"];
        return `
            <div class="sizemenu menu">
                <button type="button" class="sizemenu__btn" data-action="menu" data-menu="size" aria-expanded="false" aria-controls="size-menu">
                    ${icon("text-aa")}<span class="sr-only">Lettergrootte: </span><span class="sizemenu__now">${names[ui.textScale]}</span>${icon("caret-down", "sizemenu__caret")}
                </button>
                <div class="sizemenu__list" id="size-menu" role="group" aria-label="Lettergrootte" hidden>
                    ${names.map((text, level) => `<button type="button" class="sizemenu__item" data-action="text-scale" data-level="${level}" aria-pressed="${ui.textScale === level}"><span class="sizemenu__a">${text}</span><span class="sizemenu__label">${labels[level]}</span></button>`).join("")}
                </div>
            </div>`;
    },
    share() {
        return `<button type="button" class="btn btn--ghost btn--sm" data-action="share">${icon("share-network")}Deel</button>`;
    },
    edit(config) {
        if (!config.options.showEditButton) return "";
        return `<button type="button" class="icon-btn icon-btn--quiet" data-action="open-editor" aria-label="Kaart bewerken" title="Kaart bewerken">${icon("gear-six")}</button>`;
    }
};

/* Openingstijden en Handige links klappen open en dicht; er staat er hooguit één open */
const Fold = {
    keys: { hours: "hoursOpen", more: "moreOpen" },
    set(kind, open) {
        state.ui[this.keys[kind]] = open;
        const slot = $(`#slot-${kind}`);
        if (slot) {
            slot.classList.toggle("is-open", open);
            const head = $(`[data-action="toggle-${kind}"]`, slot);
            if (head) head.setAttribute("aria-expanded", String(open));
        }
        Card.cache[kind] = Card.slots[kind](state.config, state.ui);   // de HTML klopt al: niet opnieuw tekenen, anders breekt de animatie af
    },
    toggle(kind) {
        const open = !state.ui[this.keys[kind]];
        if (open) Object.keys(this.keys).filter((other) => other !== kind && state.ui[this.keys[other]]).forEach((other) => this.set(other, false));
        this.set(kind, open);
    }
};

/* Kleine uitklapmenu's (weergave, lettergrootte). Tik of klik opent; met de muis opent het weergavemenu
   al bij hover en sluit het als de muis weggaat, tenzij je erop hebt geklikt. */
const Menu = {
    hover: null,
    timer: 0,
    current() { return $$("[data-menu]").find((button) => button.getAttribute("aria-expanded") === "true") || null; },
    get isOpen() { return !!this.current(); },
    list(button) { return document.getElementById(button.getAttribute("aria-controls")); },
    open(button, { focus = false, hover = false } = {}) {
        const other = this.current();
        if (other && other !== button) this.close();
        const list = this.list(button);
        if (!list) return;
        button.setAttribute("aria-expanded", "true");
        list.hidden = false;
        this.hover = hover ? button : null;
        if (focus) {   // met het toetsenbord geopend: focus op de huidige keuze
            const pressed = $('[aria-pressed="true"]', list) || $("button", list);
            if (pressed) pressed.focus({ preventScroll: true });
        }
    },
    toggle(button, event) {
        clearTimeout(this.timer);
        if (button.getAttribute("aria-expanded") === "true") {
            if (this.hover === button) { this.hover = null; return; }   // open door de muis: een klik zet hem vast
            this.close();
            return;
        }
        this.open(button, { focus: !!event && event.detail === 0 });
    },
    close({ restoreFocus = false } = {}) {
        clearTimeout(this.timer);
        const button = this.current();
        this.hover = null;
        if (!button) return;
        button.setAttribute("aria-expanded", "false");
        const list = this.list(button);
        if (list) list.hidden = true;
        if (restoreFocus) button.focus({ preventScroll: true });
    },
    bindHover(root) {
        root.addEventListener("pointerenter", (event) => {
            if (event.pointerType !== "mouse" || !Platform.finePointer.matches) return;
            clearTimeout(this.timer);
            const button = $("[data-menu]", root);
            if (button && button.getAttribute("aria-expanded") !== "true") this.timer = setTimeout(() => this.open(button, { hover: true }), 120);
        });
        root.addEventListener("pointerleave", (event) => {
            if (event.pointerType !== "mouse") return;
            clearTimeout(this.timer);
            const button = $("[data-menu]", root);
            if (button && this.hover === button) this.timer = setTimeout(() => { if (this.hover === button) this.close(); }, 300);
        });
    }
};

/* Computer: na 7 seconden springt de QR-code (om de kaart op de telefoon te openen) even groot op,
   na 3 seconden wordt hij een kleine QR-code onder de lettergrootte. Klik erop en de grote komt terug;
   die blijft staan tot je nog eens klikt, ergens anders klikt of op Escape drukt. */
const Handoff = {
    get node() { return $("#slot-handoff"); },
    get isOpen() { const node = this.node; return !!node && node.classList.contains("is-open"); },
    hover: false,
    /* Muis over de kleine QR-code: de grote verschijnt meteen, en verdwijnt als de muis weggaat */
    bind() {
        const node = this.node;
        if (!node) return;
        let timer = 0;
        node.addEventListener("pointerenter", (event) => {
            if (event.pointerType !== "mouse") return;
            clearTimeout(timer);
            if (!this.isOpen && node.classList.contains("is-ready")) { this.set(true); this.hover = true; }
        });
        node.addEventListener("pointerleave", (event) => {
            if (event.pointerType !== "mouse" || !this.hover) return;
            timer = setTimeout(() => { if (this.hover) this.set(false); }, 300);
        });
    },
    start() {
        this.bind();
        setTimeout(() => {
            const node = this.node;
            if (!node) return;
            const used = node.classList.contains("is-ready");   // al gebruikt (muis erover of geklikt): niet nog eens vanzelf opspringen
            node.classList.add("is-ready");
            if (used || node.hidden || !node.getClientRects().length) return;   // ook niet op telefoon, tablet of zonder deelbaar adres
            if (Sheets.isOpen || document.body.classList.contains("is-editing")) return;   // niet storen
            this.set(true, true);
            setTimeout(() => { if (this.node && this.node.classList.contains("is-auto")) this.set(false); }, 3000);
        }, 7000);
    },
    set(open, auto = false) {
        const node = this.node;
        if (!node) return;
        this.hover = false;
        node.classList.add("is-ready");
        node.classList.toggle("is-open", open);
        node.classList.toggle("is-auto", open && auto);
        const mini = $(".handoff__mini", node);
        if (mini) mini.setAttribute("aria-expanded", String(open));
        this.place();
    },
    /* klik terwijl hij vanzelf of door de muis open is: blijft open; anders aan/uit */
    click() { this.set(!this.isOpen || this.hover || this.node.classList.contains("is-auto")); },
    /* De grote QR-code verschijnt in het midden van het scherm en komt uit (en gaat terug naar) de kleine onderin */
    place() {
        const node = this.node, pop = node && $(".handoff__pop", node), mini = node && $(".handoff__mini", node);
        if (!pop || !mini) return;
        const rect = mini.getBoundingClientRect();
        pop.style.setProperty("--dx", `${Math.round(rect.left + rect.width / 2 - innerWidth / 2)}px`);
        pop.style.setProperty("--dy", `${Math.round(rect.top + rect.height / 2 - innerHeight / 2)}px`);
    }
};

/* Merkkleur van een social: vulling (of verloop), voorgrond en merkkleur */
function brandStyle(platform) {
    const meta = SOCIALS[platform], brand = Color.parse(meta.color);
    const onBrand = Color.luminance(brand) > .55 ? [22, 18, 46] : [255, 255, 255];
    return { style: `--brand:${Color.css(brand)};--on-brand:${Color.css(onBrand)};--brand-fill:${meta.gradient || `rgb(${Color.css(brand)})`}`, dark: Color.luminance(brand) < .03 };
}

/* De knop onder een vergrote foto: naar een social uit de lijst, de website of een eigen link */
function photoLink(config, node) {
    const key = node.link;
    if (!key) return null;
    if (key === "website" || key === "custom") {
        const href = safeUrl(key === "website" ? config.contact.website : node.linkUrl);
        return href ? { href, label: key === "website" ? "Bekijk de website" : "Open de link", sub: prettyUrl(href), badge: `<span class="zoom__badge zoom__badge--site">${icon("globe")}</span>` } : null;
    }
    const social = config.socials.find((item) => item.platform === key && item.active !== false && safeUrl(item.url));
    if (!social) return null;
    return { href: safeUrl(social.url), label: `Bekijk op ${SOCIALS[key].label}`, sub: "", badge: `<span class="zoom__badge zoom__badge--${key}" style="${brandStyle(key).style}">${icon(SOCIALS[key].icon)}</span>` };
}

/* Klik op het logo, de profielfoto of de omslagfoto: groot in beeld, met eronder (als ingesteld) een knop
   naar de website of een social, in de eigen merkkleur. Klik ernaast, het kruisje of Escape sluit. */
const Zoom = {
    open(kind = "avatar") {
        const config = state.config, cover = kind === "cover", node = cover ? config.profile.cover : config.profile.photo;
        const image = cover ? $("#slot-cover img") : $("#slot-avatar .avatar__img");
        if (!image || typeof HTMLDialogElement === "undefined") return;
        let dialog = $("#zoom");
        if (!dialog) {
            dialog = document.createElement("dialog");
            dialog.id = "zoom";
            dialog.className = "zoom";
            dialog.addEventListener("click", () => dialog.close());   // ook na een klik op de link: die opent in een nieuw tabblad
            document.body.append(dialog);
        }
        const name = displayName(config), company = config.profile.company, link = photoLink(config, node), src = esc(image.currentSrc || image.src);
        dialog.setAttribute("aria-label", cover ? `Omslagfoto van ${name}` : `Logo van ${name}`);
        dialog.innerHTML = `
            <figure class="zoom__figure">
                ${cover
                    ? `<span class="zoom__img zoom__img--cover"><img src="${src}" alt="Omslagfoto van ${esc(name)}"></span>`
                    : `<span class="zoom__img avatar--${node.shape} avatar--${node.fit}" style="--avatar-bg:${esc(node.background)}"><img class="avatar__img" src="${src}" alt="${esc(image.alt)}"></span>`}
                <figcaption class="zoom__caption"><strong>${esc(name)}</strong>${company && company !== name ? `<span>${esc(company)}</span>` : ""}</figcaption>
                ${link ? `<a class="zoom__link" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">${link.badge}<span class="zoom__link-text"><strong>${esc(link.label)}</strong>${link.sub ? `<small>${esc(link.sub)}</small>` : ""}</span>${icon("arrow-up-right", "zoom__link-go")}</a>` : ""}
            </figure>
            <button type="button" class="zoom__close" autofocus>${icon("x")}<span class="sr-only">Sluiten</span></button>`;
        dialog.showModal();
    }
};

/* Ons werk: foto's groot bekijken. Pijlen, vegen of de pijltoetsen bladeren; Escape, het kruisje of ernaast klikken sluit. */
const Gallery = {
    items: [],
    index: 0,
    dialog: null,
    swiped: false,
    list() {
        return state.config.gallery.filter((item) => item.active !== false).map((item) => ({ src: safeImg(item.base64) || safeImg(item.url), caption: item.caption })).filter((item) => item.src);
    },
    build() {
        const dialog = document.createElement("dialog");
        dialog.id = "gallery";
        dialog.className = "zoom zoom--gallery";
        dialog.innerHTML = `
            <figure class="zoom__figure gallery__figure">
                <img class="gallery__img" src="data:," alt="">
                <figcaption class="gallery__caption"><span class="gallery__text"></span><span class="gallery__count" aria-live="polite"></span></figcaption>
            </figure>
            <button type="button" class="gallery__nav gallery__nav--prev" data-step="-1">${icon("caret-left")}<span class="sr-only">Vorige foto</span></button>
            <button type="button" class="gallery__nav gallery__nav--next" data-step="1">${icon("caret-right")}<span class="sr-only">Volgende foto</span></button>
            <button type="button" class="zoom__close" autofocus>${icon("x")}<span class="sr-only">Sluiten</span></button>`;
        dialog.addEventListener("click", (event) => {
            if (this.swiped) { this.swiped = false; return; }
            const step = event.target.closest("[data-step]");
            if (step) { this.show(this.index + Number(step.dataset.step)); return; }
            if (event.target.closest(".zoom__close") || !event.target.closest(".gallery__img, .gallery__caption")) dialog.close();
        });
        dialog.addEventListener("keydown", (event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                this.show(this.index + (event.key === "ArrowRight" ? 1 : -1));
            }
        });
        let startX = null;
        dialog.addEventListener("pointerdown", (event) => { startX = event.pointerType === "mouse" ? null : event.clientX; });
        dialog.addEventListener("pointerup", (event) => {
            if (startX == null) return;
            const dx = event.clientX - startX;
            startX = null;
            if (Math.abs(dx) > 40 && this.items.length > 1) { this.swiped = true; this.show(this.index + (dx < 0 ? 1 : -1)); }
        });
        document.body.append(dialog);
        return dialog;
    },
    open(index = 0) {
        this.items = this.list();
        if (!this.items.length || typeof HTMLDialogElement === "undefined") return;
        if (!this.dialog) this.dialog = this.build();
        this.show(index);
        this.dialog.showModal();
    },
    show(index) {
        const n = this.items.length, dialog = this.dialog;
        this.index = ((index % n) + n) % n;
        const item = this.items[this.index], image = $(".gallery__img", dialog);
        image.src = item.src;
        image.alt = item.caption || `Foto ${this.index + 1} van ${n}`;
        $(".gallery__text", dialog).textContent = item.caption;
        $(".gallery__count", dialog).textContent = n > 1 ? `${this.index + 1} / ${n}` : "";
        $$(".gallery__nav", dialog).forEach((button) => { button.hidden = n < 2; });
        if (n > 1) { const next = new Image(); next.src = this.items[(this.index + 1) % n].src; }   // volgende alvast laden
    }
};

/* Liggend: de bovenste regel rechts (de eerste link) op dezelfde hoogte als de naam links.
   Gemeten in de opmaak (offsetTop), zodat kantelen en de opkomst-animatie niet meetellen. */
/* De aankondiging die vandaag geldt: de eerste die aan staat, tekst heeft en binnen de datums valt */
function currentNotice(config, today = Hours.now(config.hours.timezone).date) {
    return config.announcements.find((item) => item.active !== false && item.text.trim() && (!item.from || item.from <= today) && (!item.to || today <= item.to)) || null;
}

const Align = {
    frame: 0,
    run() {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.apply());
    },
    top(node, root) {
        let y = 0;
        while (node && node !== root) { y += node.offsetTop; node = node.offsetParent; }
        return node === root ? y : null;
    },
    /* Social media en contactknoppen: de ronde iconen zijn even groot, zo groot als in beide rijen past */
    sizes(card) {
        let max = Infinity;
        const socials = $("#slot-socials");
        if (socials && !socials.hidden && socials.children.length) {
            const style = getComputedStyle(socials);
            const inner = socials.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const n = Number(socials.style.getPropertyValue("--n")) || socials.children.length;
            if (inner > 0) max = Math.min(max, (inner - (n - 1) * (parseFloat(style.columnGap) || 0)) / n);
        }
        const tile = $("#slot-quick .qa");
        if (tile) {
            const style = getComputedStyle(tile);
            const inner = tile.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            if (inner > 0) max = Math.min(max, inner);
        }
        const value = Number.isFinite(max) ? `${Math.floor(max)}px` : "";
        if (card.style.getPropertyValue("--round-max") === value) return;
        if (value) card.style.setProperty("--round-max", value);
        else card.style.removeProperty("--round-max");
    },
    /* Computer (muis): de iconen van de knoppen (links, Handige links en de websites daarin) staan in één
       kolom, zo ver naar rechts dat links van het icoon evenveel ruimte is als rechts na de langste tekst.
       Alle tekst staat in het midden van één gezamenlijke tekstkolom. Op een telefoon (aanraken) blijft het
       icoon links met de tekst er direct achter. Gemeten in lay-outpixels, dus los van het kantelen. */
    fine: window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null,
    rows(card) {
        const all = $$("#slot-links .link, #slot-more .more__head, #slot-more .more__link");
        const rows = all.filter((row) => row.getClientRects().length);
        const parts = (row) => [row.querySelector(".link__ico, .more__badge, .more__ico"), row.querySelector(".link__text, .more__text")];
        const on = !!(this.fine && this.fine.matches) && document.documentElement.dataset.cardStyle !== "bento" && rows.length > 0 && rows.every((row) => parts(row).every(Boolean));
        if (!on) {
            card.classList.remove("rows-col");
            all.forEach((row) => {
                row.style.removeProperty("padding-left");
                const text = parts(row)[1];
                if (text) { text.style.removeProperty("width"); text.style.removeProperty("margin-left"); }
            });
            return;
        }
        card.classList.add("rows-col", "rows-measure");
        const natural = Math.max(...rows.map((row) => Math.ceil(parts(row)[1].getBoundingClientRect().width / this.scale(row)) + 1));
        card.classList.remove("rows-measure");
        const GAP = 12, SIDE = 48;   /* SIDE: minstens de ruimte van het pijltje rechts, links net zoveel */
        const column = Math.max(...rows.map((row) => parts(row)[0].offsetWidth));
        const tileW = Math.min(...rows.map((row) => (row.closest(".more") || row).offsetWidth));
        const px = (value) => `${Math.round(value * 100) / 100}px`;
        const set = (el, prop, value) => { if (el.style.getPropertyValue(prop) !== px(value)) el.style.setProperty(prop, px(value)); };
        const place = (textW) => {
            const side = Math.max(SIDE, Math.round((tileW - column - GAP - textW) / 2));
            rows.forEach((row) => {
                const tile = row.closest(".more") || row;
                const [ico, text] = parts(row);
                /* de websites in Handige links staan iets ingesprongen: hun icoon komt toch in dezelfde kolom */
                const offset = tile === row ? 0 : Math.round((row.getBoundingClientRect().left - tile.getBoundingClientRect().left) / this.scale(row));
                const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
                set(row, "padding-left", side + (column - ico.offsetWidth) / 2 - offset - row.clientLeft);
                set(text, "width", textW);
                set(text, "margin-left", (column - ico.offsetWidth) / 2 + GAP - gap);
            });
        };
        const textW = Math.max(40, Math.min(natural, tileW - 2 * SIDE - column - GAP));
        place(textW);
        /* Loopt een lange tekst over twee regels, dan is de langste regel smaller dan de kolom: maak de kolom
           zo breed als die regel, zodat links van het icoon weer evenveel ruimte is als rechts na de tekst */
        const widest = Math.max(...rows.map((row) => Math.max(0, ...Array.from(parts(row)[1].children).map((line) => {
            const range = document.createRange();
            range.selectNodeContents(line);
            return range.getBoundingClientRect().width / this.scale(row);
        }))));
        if (widest > 0 && Math.ceil(widest) + 1 < textW) place(Math.ceil(widest) + 1);
    },
    /* de kaart kantelt met de muis mee: schermmaten terugrekenen naar lay-outpixels */
    scale(node) {
        const tile = node.closest(".more") || node;
        const width = tile.getBoundingClientRect().width;
        return width > 0 && tile.offsetWidth > 0 ? width / tile.offsetWidth : 1;
    },
    apply() {
        const card = $("#card"), colA = $(".card__col--a"), colB = $(".card__col--b"), name = $("#slot-identity h1");
        if (!card || !colA || !colB) return;
        this.sizes(card);
        this.rows(card);
        const columns = colA.getClientRects().length > 0;   // op een telefoon en in de brede indeling zijn de kolommen onzichtbaar
        if (!columns || !name || document.documentElement.dataset.cardStyle === "bento") { card.style.removeProperty("--b-top"); return; }
        /* de bovenste regel rechts */
        const first = Array.from(colB.children)
            .filter((node) => node.getClientRects().length)
            .sort((a, b) => this.top(a, card) - this.top(b, card))[0];
        const head = first && (first.firstElementChild || first);   // de kop, niet het hele (misschien opengeklapte) vak
        const nameTop = this.top(name, card), headTop = head ? this.top(head, card) : null;
        if (nameTop == null || headTop == null) return;
        const delta = (nameTop + name.offsetHeight / 2) - (headTop + head.offsetHeight / 2);
        if (Math.abs(delta) < .5) return;
        const current = parseFloat(getComputedStyle(colB).paddingTop) || 0;
        card.style.setProperty("--b-top", `${Math.max(24, Math.round(current + delta))}px`);
    }
};

const Card = {
    el: null,
    cache: {},

    slots: {
        /* Aankondiging: een label dat over de bovenrand van de kaart hangt, alleen binnen de ingestelde datums */
        notice(config) {
            const item = currentNotice(config);
            if (!item) return "";
            const inner = `<span class="announce__icon" aria-hidden="true">${icon("megaphone")}</span><span class="announce__text">${esc(item.text.trim())}</span>`;
            const channels = QuoteForm.channels(config);
            if (item.link === "quote" && (channels.whatsapp || channels.mail)) {
                const quote = config.links.find((link) => link.quote && link.active !== false);
                return `<button type="button" class="announce__pill announce__pill--go" data-action="quote"${quote ? ` data-id="${esc(quote.id)}"` : ""}>${inner}${icon("arrow-right", "announce__go")}</button>`;
            }
            const href = item.link === "website" ? safeUrl(config.contact.website) : item.link === "custom" ? safeUrl(item.linkUrl) : "";
            if (href) return `<a class="announce__pill announce__pill--go" href="${esc(href)}"${isExternal(href) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${inner}${icon("arrow-up-right", "announce__go")}</a>`;
            return `<p class="announce__pill">${inner}</p>`;
        },
        cover(config) {
            const cover = config.profile.cover;
            const src = config.visible.cover ? safeImg(cover.base64) || safeImg(cover.url) : "";
            const upgrade = cover.base64 && cover.url ? safeImg(cover.url) : "";
            if (src) return `<img src="${esc(src)}"${upgrade ? ` data-upgrade="${esc(upgrade)}"` : ""} alt="" decoding="async" style="object-position:${cover.focusX}% ${cover.focusY}%"><button type="button" class="cover__zoom" data-action="zoom-cover"><span class="sr-only">Omslagfoto vergroten</span></button>`;
            return `<span class="ink ink--p" style="--i:0"></span><span class="ink ink--s" style="--i:1"></span><span class="ink ink--t" style="--i:2"></span><span class="cover__raster"></span>`;
        },

        avatar(config) {
            const photo = config.profile.photo;
            const src = safeImg(photo.base64) || safeImg(photo.url);
            const upgrade = photo.base64 && photo.url ? safeImg(photo.url) : "";
            const classes = `avatar avatar--${photo.shape} avatar--${photo.fit}${src ? " is-loading" : " is-empty"}`, style = `--avatar-bg:${esc(photo.background)}`;
            const inner = `
                    ${src ? `<img class="avatar__img" src="${esc(src)}"${upgrade ? ` data-upgrade="${esc(upgrade)}"` : ""} alt="${esc(displayName(config))}" width="108" height="108" decoding="async">` : ""}
                    <span class="avatar__initials" aria-hidden="true">${esc(initials(config))}</span>`;
            /* met een foto of logo: een knop die hem groot in beeld zet */
            return src
                ? `<button type="button" class="${classes}" style="${style}" data-action="zoom-avatar" title="Vergroten">${inner}<span class="sr-only"> (vergroten)</span></button>`
                : `<div class="${classes}" style="${style}">${inner}</div>`;
        },

        identity(config) {
            const profile = config.profile, name = displayName(config);
            return `
                <h1 class="hero__name">${esc(name)}</h1>
                ${profile.jobTitle ? `<p class="hero__role">${esc(profile.jobTitle)}</p>` : ""}
                ${profile.company && profile.company !== name ? `<p class="hero__company">${esc(profile.company)}</p>` : ""}
                ${profile.tagline && config.visible.tagline ? `<p class="hero__tagline">${icon("sparkle")}<span>${esc(profile.tagline)}</span></p>` : ""}
                ${profile.bio && config.visible.bio ? `<p class="hero__bio">${esc(profile.bio)}</p>` : ""}`;
        },

        cta(config) {
            return `
                <button type="button" class="btn-save" data-action="save-contact">
                    <span class="btn-save__ico">${icon("address-book")}</span>
                    <span class="btn-save__stack">
                        <span class="btn-save__label">${esc(config.labels.saveContact)}</span>
                        <span class="btn-save__done" aria-hidden="true">${icon("check")}Bestand gedownload</span>
                    </span>
                </button>
                ${config.labels.saveHint && config.visible.saveHint ? `<p class="cta__hint">${esc(config.labels.saveHint)}</p>` : ""}`;
        },

        quick(config) {
            return quickItems(config).map((item) => `
                <button type="button" class="qa qa--${item.key}" data-action="quick" data-kind="${item.key}" aria-expanded="false" aria-controls="qa-pop" style="--c:${item.rgb}">
                    <span class="qa__ico">${icon(item.icon)}</span>
                    <span class="qa__label">${item.label}</span>
                </button>`).join("");
        },

        hours(config, ui) {
            if (!config.hours.show) return "";
            const status = Hours.status(config.hours);
            const special = Hours.upcoming(config.hours);
            const rows = Hours.groups(config.hours).map((group) =>
                `<div class="hours__row${group.today ? " is-today" : ""}"><dt>${group.label}</dt><dd>${group.value}</dd></div>`).join("") +
                (special.length ? `<div class="hours__sub">Afwijkende dagen</div>${special.map((item) =>
                    `<div class="hours__row hours__row--special"><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`).join("")}` : "");
            return `
                <button type="button" class="hours__head" data-action="toggle-hours" aria-expanded="${ui.hoursOpen}" aria-controls="hours-panel">
                    <span class="sr-only">Openingstijden: </span>
                    <span class="status status--${status.open ? "open" : "closed"}">${status.label}</span>
                    <span class="hours__detail">${status.detail}</span>
                    ${icon("caret-down", "hours__caret")}
                </button>
                <div class="hours__panel" id="hours-panel">
                    <div class="hours__inner"><dl class="hours__list">${rows}</dl></div>
                </div>`;
        },

        links(config) {
            const items = config.links.filter((link) => link.active !== false && (link.title.trim() || link.url.trim()));
            const plain = items.filter((link) => !link.featured);
            return items.map((link) => {
                const href = safeUrl(link.url);
                const external = isExternal(href);
                const wide = link.featured || (plain.length % 2 === 1 && link === plain[plain.length - 1]);   // bento: een losse laatste tegel vult de rij
                if (link.quote) return `
                    <button type="button" class="link link--quote${link.featured ? " link--featured" : ""}${wide ? " link--wide" : ""}" data-action="quote" data-id="${esc(link.id)}">
                        <span class="link__ico">${icon(link.icon)}</span>
                        <span class="link__text">
                            <span class="link__title">${esc(link.title.trim() || "Offerte aanvragen")}</span>
                            ${link.subtitle ? `<span class="link__sub">${esc(link.subtitle)}</span>` : ""}
                        </span>
                        ${icon("caret-right", "link__go")}
                    </button>`;
                if (link.popover && href) return `
                    <button type="button" class="link link--pop${link.featured ? " link--featured" : ""}${wide ? " link--wide" : ""}" data-action="link-pop" data-id="${esc(link.id)}" aria-expanded="false" aria-controls="link-pop">
                        <span class="link__ico">${icon(link.icon)}</span>
                        <span class="link__text">
                            <span class="link__title">${esc(link.title.trim() || prettyUrl(link.url))}</span>
                            ${link.subtitle ? `<span class="link__sub">${esc(link.subtitle)}</span>` : ""}
                        </span>
                        ${icon("caret-down", "link__go")}
                    </button>`;
                return `
                    <a class="link${link.featured ? " link--featured" : ""}${wide ? " link--wide" : ""}"${href ? ` href="${esc(href)}"` : ' aria-disabled="true"'}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>
                        <span class="link__ico">${icon(link.icon)}</span>
                        <span class="link__text">
                            <span class="link__title">${esc(link.title.trim() || prettyUrl(link.url))}</span>
                            ${link.subtitle ? `<span class="link__sub">${esc(link.subtitle)}</span>` : ""}
                        </span>
                        ${href ? icon(external ? "arrow-up-right" : "caret-right", "link__go") : ""}
                    </a>`;
            }).join("") + (items.some((link) => link.popover) ? '<div class="qa-pop" id="link-pop" role="group" hidden></div>' : "");
        },

        /* Ons werk: maximaal vier foto's; staan er meer, dan staat op de laatste "+3". Een tik opent ze groot. */
        gallery(config) {
            if (!config.visible.gallery) return "";
            const items = config.gallery.filter((item) => item.active !== false).map((item) => ({ src: safeImg(item.base64) || safeImg(item.url), caption: item.caption })).filter((item) => item.src);
            if (!items.length) return "";
            const max = 4, rest = items.length - max;
            return `
                <div class="work__head">
                    <h2 class="work__title">${esc(config.labels.gallery)}</h2>
                    <span class="work__count">${items.length === 1 ? "1 foto" : `${items.length} foto's`}</span>
                </div>
                <div class="work__grid">${items.slice(0, max).map((item, i) => `
                    <button type="button" class="work__item" data-action="gallery" data-index="${i}">
                        <img src="${esc(item.src)}" alt="${esc(item.caption || `Foto ${i + 1}`)}" loading="lazy" decoding="async">
                        ${i === max - 1 && rest > 0 ? `<span class="work__more" aria-hidden="true">+${rest}</span><span class="sr-only">, en nog ${rest} foto's</span>` : ""}
                    </button>`).join("")}
                </div>`;
        },

        /* Knop naar Google (of een andere site) om een review te schrijven */
        reviews(config) {
            if (!config.reviews.show) return "";
            const href = reviewUrl(config);
            if (!href) return "";
            let where = "";
            try { where = /(^|\.)google\.|^g\.page$|^goo\.gl$/i.test(new URL(href).hostname) ? "op Google" : `op ${prettyUrl(new URL(href).hostname)}`; } catch (error) { where = ""; }
            return `
                <a class="review" href="${esc(href)}" target="_blank" rel="noopener noreferrer">
                    <span class="review__stars" aria-hidden="true">${icon("star-fill").repeat(5)}</span>
                    <span class="review__label">${esc(config.reviews.label)}${where ? ` <span class="review__sub">${esc(where)}</span>` : ""} ${icon("arrow-up-right", "review__go")}</span>
                </a>`;
        },

        /* Eén knop die openklapt met extra websites (tips, partners). Leeg = niets tonen. */
        more(config, ui) {
            if (!config.visible.moreLinks) return "";
            const items = config.moreLinks.filter((link) => link.active !== false && safeUrl(link.url));
            if (!items.length) return "";
            const rows = items.map((link) => {
                const href = safeUrl(link.url);
                return `
                    <li>
                        <a class="more__link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">
                            <span class="more__ico">${icon(link.icon)}</span>
                            <span class="more__text">
                                <span class="more__title">${esc(link.title.trim() || prettyUrl(href))}</span>
                                <span class="more__sub">${esc(link.subtitle || prettyUrl(href))}</span>
                            </span>
                            ${icon("arrow-up-right", "more__go")}
                        </a>
                    </li>`;
            }).join("");
            return `
                <button type="button" class="more__head" data-action="toggle-more" aria-expanded="${ui.moreOpen}" aria-controls="more-panel">
                    <span class="more__badge" aria-hidden="true">${icon("squares-four")}</span>
                    <span class="more__text">
                        <span class="more__label">${esc(config.labels.moreLinks)}</span>
                        <span class="more__count">${items.length === 1 ? "1 website" : `${items.length} websites`}</span>
                    </span>
                    ${icon("caret-down", "more__caret")}
                </button>
                <div class="more__panel" id="more-panel">
                    <div class="more__inner"><ul class="more__list">${rows}</ul></div>
                </div>`;
        },

        business(config) {
            const business = config.business;
            if (!business.show) return "";
            return [["KvK-nummer", business.kvk], ["Btw-nummer", business.vat], ["IBAN", business.iban]]
                .filter(([, value]) => value.trim())
                .map(([label, value]) => `
                    <div class="row row--fact">
                        <div class="row__main"><span class="row__text"><small>${label}</small>${esc(value.trim())}</span></div>
                        <button type="button" class="row__copy" data-action="copy" data-copy="${esc(value.trim())}" data-label="${label}" aria-label="Kopieer ${label}">${icon("copy")}</button>
                    </div>`).join("");
        },

        socials(config) {
            /* Altijd in de eigen merkkleur, zoals de app-iconen van Facebook, Instagram enzovoort */
            return config.socials.map((social) => {
                const href = safeUrl(social.url), meta = SOCIALS[social.platform];
                if (!href || social.active === false) return "";
                const brand = brandStyle(social.platform);
                return `<a class="social social--${social.platform}${brand.dark ? " social--dark" : ""}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(meta.label)}" title="${esc(meta.label)}" style="${brand.style}">${icon(meta.icon)}</a>`;
            }).join("");
        },

        /* Groot scherm: QR-code om de kaart op de telefoon te openen. Een klik opent het deelvenster. */
        handoff(config) {
            if (!config.visible.handoff) return "";
            const url = shareUrl();
            if (!/^https?:/i.test(url)) return "";
            const logo = state.photo ? state.photo.dataUrl : "";
            /* twee losse tekeningen: elk een eigen masker voor het logo (met één gedeelde stond er in de grote alleen een wit vierkant) */
            let svg, big;
            try {
                const opts = { level: logo ? "Q" : "M", logo, round: config.profile.photo.shape === "circle" };
                svg = QR.svg(url, opts); big = QR.svg(url, opts);
            } catch (error) { return ""; }
            return `
                <button type="button" class="handoff__mini" data-action="handoff" aria-expanded="false" aria-controls="handoff-pop">
                    <span class="handoff__qr" aria-hidden="true">${svg}</span><span class="sr-only">QR-code om deze kaart op je telefoon te openen</span>
                </button>
                <div class="handoff__pop" id="handoff-pop">
                    <span class="handoff__big" aria-hidden="true">${big}</span>
                    <span class="handoff__text"><strong>Open op je telefoon</strong><span>Scan de code met je camera</span></span>
                </div>`;
        },

        /* Telefoon en tablet: licht/donker (en het tandwiel) links, lettergrootte in het midden, delen rechts */
        foot(config, ui) {
            return `
                <div class="foot__group">${Controls.theme("foot")}${Controls.edit(config)}</div>
                <div class="foot__group foot__group--mid">${Controls.textSizeMenu(config, ui)}</div>
                <div class="foot__group foot__group--end">${Controls.share()}</div>`;
        },

        /* Groot scherm: regel onder de kaart. Links licht/donker (en het tandwiel), in het midden de lettergrootte, rechts delen. */
        toolbar(config, ui) {
            return `
                <div class="toolbar__group">${Controls.theme("bar")}${Controls.edit(config)}</div>
                <div class="toolbar__group toolbar__group--mid">${Controls.textSize(config, ui)}</div>
                <div class="toolbar__group toolbar__group--end">${Controls.share()}</div>`;
        }
    },

    /* Wat er na het vervangen van een vak nog moet gebeuren */
    after: {
        cover(node) {
            const image = $("img", node);
            node.className = image ? "cover cover--image" : "cover";
            node.toggleAttribute("aria-hidden", !image);   // met een foto staat er een knop in (vergroten)
            $("#sec-hero").classList.toggle("hero--cover", !!image);
            $("#card").classList.toggle("has-cover", !!image);
            upgradeImage(image);
        },
        avatar(node) {
            const avatar = $(".avatar", node), image = $(".avatar__img", node);
            if (!image) return;
            const shown = () => avatar.classList.remove("is-loading");
            const failed = () => { image.remove(); avatar.classList.remove("is-loading"); avatar.classList.add("is-empty"); };
            if (image.complete && image.naturalWidth) shown();
            else { image.addEventListener("load", shown, { once: true }); image.addEventListener("error", failed, { once: true }); }
            upgradeImage(image);
        },
        quick(node) {
            node.style.setProperty("--n", String($$(".qa", node).length || 1));
            node.parentElement.hidden = node.hidden;   // de wrapper met de popover verdwijnt mee
            if (QuickPop.isOpen && !QuickPop.kind.startsWith("link:")) QuickPop.close();
        },
        hours(node) { node.classList.toggle("is-open", state.ui.hoursOpen); },
        links() { if (QuickPop.isOpen && QuickPop.kind.startsWith("link:")) QuickPop.close(); },
        more(node) { node.classList.toggle("is-open", state.ui.moreOpen); },
        foot(node) { $$(".thememenu", node).forEach((menu) => Menu.bindHover(menu)); },
        notice(node) { const tilt = $("#tilt"); if (tilt) tilt.classList.toggle("has-notice", !node.hidden); },
        toolbar(node) { $$(".thememenu", node).forEach((menu) => Menu.bindHover(menu)); },
        handoff(node) {
            const mini = $(".handoff__mini", node);
            if (mini) mini.setAttribute("aria-expanded", String(node.classList.contains("is-open")));
        },
        socials(node) {
            /* knoppen per rij: tot vijf op één rij, bij meer twee nette rijen */
            const count = node.children.length;
            node.style.setProperty("--n", String(count <= 5 ? Math.max(count, 1) : Math.ceil(count / 2)));
        }
    },

    mount() {
        this.el = $("#card");
        /* Twee kolommen voor de liggende indeling op een groot scherm. Op een telefoon (en in de brede
           indeling) zijn de kolommen onzichtbaar (display: contents) en staat alles onder elkaar. */
        this.el.innerHTML = `
            <div class="card__col card__col--a">
                <header class="hero" id="sec-hero" style="--i:0">
                    <div class="cover" id="slot-cover" aria-hidden="true"></div>
                    <div id="slot-avatar" style="--i:1"></div>
                    <div class="hero__text" id="slot-identity" style="--i:2"></div>
                </header>
                <section class="cta" id="slot-cta" style="--i:3"></section>
                <div class="reviews" id="slot-reviews" style="--i:4"></div>
                <nav class="socials" id="slot-socials" aria-label="Social media" style="--i:9"></nav>
            </div>
            <div class="card__col card__col--b">
                <div class="quick-wrap" style="--i:4">
                    <nav class="quick" id="slot-quick" aria-label="Direct contact"></nav>
                    <div class="qa-pop" id="qa-pop" role="group" hidden></div>
                </div>
                <section class="links" id="slot-links" aria-label="Links" style="--i:5"></section>
                <section class="more" id="slot-more" aria-label="Handige links" style="--i:6"></section>
                <section class="hours" id="slot-hours" aria-label="Openingstijden" style="--i:7"></section>
                <section class="group" id="slot-business" aria-label="Bedrijfsgegevens" style="--i:8"></section>
                <section class="work" id="slot-gallery" style="--i:8"></section>
                <footer class="foot" id="slot-foot" style="--i:10"></footer>
            </div>`;
        this.el.removeAttribute("aria-busy");
        this.cache = {};
        this.render();
        /* De naam en "Nu open" blijven op één hoogte als de kaart van maat verandert (lettergrootte, venster, lettertype) */
        if ("ResizeObserver" in window) new ResizeObserver(() => Align.run()).observe(this.el);
        if (document.fonts) document.fonts.ready.then(() => Align.run());
        if (Align.fine && Align.fine.addEventListener) Align.fine.addEventListener("change", () => Align.run());
        this.el.classList.add("is-entering");
        setTimeout(() => this.el.classList.remove("is-entering"), 2000);
    },

    render() {
        if (!this.el || !state.config) return;
        const config = state.config;
        Object.entries(this.slots).forEach(([name, build]) => {
            const html = build(config, state.ui);
            if (this.cache[name] === html) return;
            this.cache[name] = html;
            const node = $(`#slot-${name}`);
            node.innerHTML = html;
            node.hidden = !html.trim();
            if (this.after[name]) this.after[name](node);
        });
        const name = displayName(config), company = config.profile.company;
        const title = company && company !== name ? `${name} – ${company}` : name;
        if (document.title !== title) document.title = title;
        this.el.setAttribute("aria-label", `Digitale visitekaart van ${name}`);
        const description = $('meta[name="description"]');
        if (description) description.setAttribute("content", [title, config.profile.tagline].filter(Boolean).join(". "));
        Align.run();
    },

    /* Kantelen met de muis: de kaart draait een paar graden mee, de inktschijven verschuiven en een glans volgt de aanwijzer. */
    bindTilt() {
        const proof = $("#proof"), tilt = $("#tilt");
        let frame = 0;
        const reset = () => {
            cancelAnimationFrame(frame);
            tilt.classList.remove("is-live");
            ["--rx", "--ry", "--mx", "--my"].forEach((name) => proof.style.removeProperty(name));
            this.el.style.setProperty("--glare", "0");
        };
        proof.addEventListener("pointermove", (event) => {
            const allowed = event.pointerType === "mouse" && Platform.finePointer.matches && !Platform.reducedMotion.matches
                && document.documentElement.dataset.cardStyle !== "minimal";
            if (!allowed) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const rect = this.el.getBoundingClientRect();
                const x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
                const y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
                const calm = clamp(640 / rect.height, .3, 1);   // een lange kaart kantelt minder ver
                const calmX = clamp(460 / rect.width, .4, 1);   // een brede kaart ook
                tilt.classList.add("is-live");
                proof.style.setProperty("--rx", `${((.5 - y) * 5 * calm).toFixed(2)}deg`);
                proof.style.setProperty("--ry", `${((x - .5) * 7 * calmX).toFixed(2)}deg`);
                proof.style.setProperty("--mx", (x * 2 - 1).toFixed(3));
                proof.style.setProperty("--my", (y * 2 - 1).toFixed(3));
                this.el.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
                this.el.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
                this.el.style.setProperty("--glare", "1");
            });
        });
        proof.addEventListener("pointerleave", reset);
    }
};

/* ==========================================================================
   13. SHEETS — het venster voor delen en voor "opslaan in contacten"
   ========================================================================== */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const Sheets = {
    layer: null,
    lastFocus: null,

    get isOpen() { return !!this.layer && !this.layer.hidden; },

    /* Alles achter een open sheet is niet bedienbaar; de editor alleen als hij open is. */
    syncInert() {
        const blocked = this.isOpen;
        $("#app").toggleAttribute("inert", blocked);
        $("#editor").toggleAttribute("inert", blocked || !Editor.isOpen);
    },

    open({ title, body }) {
        this.layer = $("#sheet-layer");
        if (!this.isOpen) this.lastFocus = document.activeElement;
        this.layer.classList.remove("is-closing");
        this.layer.innerHTML = `
            <div class="sheet-backdrop" data-action="close-sheet"></div>
            <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
                <div class="sheet__grab" aria-hidden="true"></div>
                <header class="sheet__head">
                    <h2 class="sheet__title" id="sheet-title">${esc(title)}</h2>
                    <button type="button" class="icon-btn icon-btn--quiet" data-action="close-sheet" aria-label="Sluiten">${icon("x")}</button>
                </header>
                <div class="sheet__body">${body}</div>
            </section>`;
        this.layer.hidden = false;
        const scrollbar = innerWidth - document.documentElement.clientWidth;
        document.body.style.overflow = "hidden";
        if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
        this.syncInert();
        const sheet = $(".sheet", this.layer);
        sheet.focus({ preventScroll: true });
        this.bindSwipe(sheet);
    },

    close() {
        if (!this.isOpen || this.layer.classList.contains("is-closing")) return;
        this.layer.classList.add("is-closing");
        setTimeout(() => {
            this.layer.hidden = true;
            this.layer.classList.remove("is-closing");
            this.layer.innerHTML = "";
            document.body.style.overflow = "";
            document.body.style.paddingRight = "";
            this.syncInert();
            if (this.lastFocus && this.lastFocus.isConnected) this.lastFocus.focus({ preventScroll: true });
        }, Platform.reducedMotion.matches ? 0 : 230);
    },

    /* Tab blijft binnen de sheet rondgaan. */
    trap(event) {
        const sheet = $(".sheet", this.layer);
        const items = $$(FOCUSABLE, sheet).filter((node) => node.offsetParent !== null);
        if (!items.length) { event.preventDefault(); return; }
        const first = items[0], last = items[items.length - 1], active = document.activeElement;
        if (event.shiftKey && (active === first || active === sheet)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    },

    /* Op een telefoon: de sheet aan de greep omlaag vegen om te sluiten. */
    bindSwipe(sheet) {
        const grab = $(".sheet__grab", sheet);
        let startY = 0, distance = 0, dragging = false;
        grab.addEventListener("pointerdown", (event) => {
            dragging = true;
            startY = event.clientY;
            distance = 0;
            grab.setPointerCapture(event.pointerId);
            sheet.style.transition = "none";
        });
        grab.addEventListener("pointermove", (event) => {
            if (!dragging) return;
            distance = Math.max(0, event.clientY - startY);
            sheet.style.transform = `translateY(${distance}px)`;
        });
        const release = () => {
            if (!dragging) return;
            dragging = false;
            if (distance > 110) { this.close(); return; }
            sheet.style.transition = "transform .3s cubic-bezier(.22, 1, .36, 1)";
            sheet.style.transform = "";
        };
        grab.addEventListener("pointerup", release);
        grab.addEventListener("pointercancel", release);
    }
};

/* Delen: QR-code, link kopiëren, delen via het toestel */
const ShareSheet = {
    mode: "link",
    svg: "",
    logo: true,   // logo in het midden van de QR-code (alleen bij de link; een contact-QR is daar te vol voor)

    texts() {
        const config = state.config, name = displayName(config), company = config.profile.company;
        return { title: `Visitekaart van ${name}`, text: company && company !== name ? `${name} – ${company}` : name, url: shareUrl() };
    },

    open(mode = "link") {
        this.mode = mode;
        const { title, text, url } = this.texts();
        Sheets.open({
            title: "Deel deze kaart",
            body: `
                <div class="seg" role="group" aria-label="Wat staat er in de QR-code">
                    <button type="button" class="seg__btn" data-action="qr-mode" data-mode="link" aria-pressed="false">${icon("link-simple")}Link</button>
                    <button type="button" class="seg__btn" data-action="qr-mode" data-mode="contact" aria-pressed="false">${icon("address-book")}Contact</button>
                </div>
                <div class="qr" id="qr"></div>
                <p class="qr-caption" id="qr-caption"></p>
                <label class="qr-logo" id="qr-logo" hidden>
                    <input type="checkbox" data-action="qr-logo"${this.logo ? " checked" : ""}>
                    <span class="qr-logo__box" aria-hidden="true">${icon("check")}</span>
                    <span>Logo in het midden</span>
                </label>
                <div class="linkbar">
                    <span class="linkbar__url">${esc(prettyUrl(url))}</span>
                    <button type="button" class="btn btn--primary btn--sm" data-action="copy-link">${icon("copy")}Kopieer link</button>
                </div>
                <div class="share-grid">
                    ${navigator.share ? `<button type="button" class="btn btn--soft" data-action="native-share">${icon("export")}Deel via…</button>` : ""}
                    <a class="btn btn--soft" href="https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}" target="_blank" rel="noopener noreferrer">${icon("whatsapp-logo")}WhatsApp</a>
                    <a class="btn btn--soft" href="mailto:?subject=${encodeURIComponent(title)}&amp;body=${encodeURIComponent(`${text}\n${url}`)}">${icon("envelope-simple")}E-mail</a>
                    ${Install.available ? `<button type="button" class="btn btn--soft" data-action="install">${icon("device-mobile")}Beginscherm</button>` : ""}
                </div>
                <div class="qr-dl" role="group" aria-labelledby="qr-dl-label">
                    <span class="qr-dl__label" id="qr-dl-label">QR-code downloaden</span>
                    <div class="qr-dl__row">
                        <button type="button" class="btn btn--soft btn--sm" data-action="download-qr" data-format="png">${icon("image")}Afbeelding (PNG)</button>
                        <button type="button" class="btn btn--soft btn--sm" data-action="download-qr" data-format="svg">${icon("download-simple")}Vector (SVG)</button>
                        <button type="button" class="btn btn--soft btn--sm" data-action="download-qr" data-format="pdf">${icon("file-pdf")}A4 om te printen</button>
                        <button type="button" class="btn btn--soft btn--sm" data-action="download-qr" data-format="stickers">${icon("sticker")}Stickervel (A4)</button>
                    </div>
                </div>`
        });
        Stats.track("Delen");
        this.renderQr();
    },

    /* Met logo: rond als de profielfoto rond is, en foutcorrectie H (blijft leesbaar met een kras of vlek) */
    withLogo() { return this.mode !== "contact" && this.logo !== false && !!state.photo; },

    renderQr() {
        const host = $("#qr");
        if (!host) return;
        const contact = this.mode === "contact", logo = this.withLogo();
        try {
            this.svg = contact
                ? QR.svg(VCard.build(state.config, { compact: true }), { level: "L" })
                : QR.svg(shareUrl(), { level: logo ? "H" : "M", logo: logo ? state.photo.dataUrl : "", round: state.config.profile.photo.shape === "circle" });
            host.innerHTML = this.svg;
        } catch (error) {
            this.svg = "";
            host.innerHTML = '<p class="qr__error">Deze gegevens passen niet in een QR-code.</p>';
        }
        host.classList.toggle("qr--dense", contact);
        $("#qr-caption").textContent = contact
            ? "Scan met de camera om het contact direct op te slaan. Werkt ook zonder internet."
            : "Scan met de camera om deze kaart te openen.";
        const toggle = $("#qr-logo");
        if (toggle) toggle.hidden = contact || !state.photo;
        $$('[data-action="qr-mode"]').forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === this.mode)));
    },

    async native() {
        try {
            await navigator.share(this.texts());
        } catch (error) {
            if (error && error.name !== "AbortError") toast("Delen lukt niet in deze browser. Kopieer de link.", { tone: "error" });
        }
    },

    /* PNG (2048 px), SVG (vector), een A4 om te printen of een stickervel (PDF's met de code als vector) */
    async downloadQr(format = "png") {
        if (!this.svg) return;
        const base = `qr-${slug(displayName(state.config)).toLowerCase()}-${this.mode}`;
        try {
            if (format === "svg") downloadBlob(`${base}.svg`, new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${this.svg.replace("<svg ", '<svg width="1000" height="1000" ')}`], { type: "image/svg+xml" }));
            else if (format === "pdf") downloadBlob(`${base}-a4.pdf`, await QrPdf.build(this.mode));
            else if (format === "stickers") downloadBlob(`${base}-stickervel.pdf`, await QrPdf.stickers(this.mode));
            else downloadBlob(`${base}.png`, await QR.png(this.svg, 2048));
            toast(format === "pdf" ? "A4 om te printen gedownload" : format === "stickers" ? "Stickervel gedownload" : "QR-code gedownload");
        } catch (error) {
            toast("De QR-code kon niet worden gedownload.", { tone: "error" });
        }
    }
};

/* PDF's om te printen. De achtergrond met tekst is een afbeelding van 200 dpi; de QR-code zelf is een vector
   (Form XObject), dus scherp op elk formaat. Een stickervel gebruikt dezelfde code twaalf keer. */
const QrPdf = {
    f: (v) => v.toFixed(2),
    bytes: (dataUrl) => Uint8Array.from(atob(dataUrl.split(",")[1]), (ch) => ch.charCodeAt(0)),
    circle(cx, cy, r) {
        const c = r * .5523, f = this.f;
        return `${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + c)} ${f(cx + c)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ` +
            `${f(cx - c)} ${f(cy + r)} ${f(cx - r)} ${f(cy + c)} ${f(cx - r)} ${f(cy)} c ` +
            `${f(cx - r)} ${f(cy - c)} ${f(cx - c)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ` +
            `${f(cx + c)} ${f(cy - r)} ${f(cx + r)} ${f(cy - c)} ${f(cx + r)} ${f(cy)} c h `;
    },
    /* afgeronde rechthoek; x en top gemeten vanaf linksboven, Y zet om naar PDF (dat telt van onder) */
    rounded(x, top, w, h, r, Y) {
        const b = Y(top + h), t = Y(top), c = r * .5523, f = this.f;
        return `${f(x + r)} ${f(b)} m ${f(x + w - r)} ${f(b)} l ${f(x + w - r + c)} ${f(b)} ${f(x + w)} ${f(b + r - c)} ${f(x + w)} ${f(b + r)} c ` +
            `${f(x + w)} ${f(t - r)} l ${f(x + w)} ${f(t - r + c)} ${f(x + w - r + c)} ${f(t)} ${f(x + w - r)} ${f(t)} c ` +
            `${f(x + r)} ${f(t)} l ${f(x + r - c)} ${f(t)} ${f(x)} ${f(t - r + c)} ${f(x)} ${f(t - r)} c ` +
            `${f(x)} ${f(b + r)} l ${f(x)} ${f(b + r - c)} ${f(x + r - c)} ${f(b)} ${f(x + r)} ${f(b)} c h `;
    },

    /* De code (punten, hoekogen en logo) als tekening van size × size punt, oorsprong linksonder */
    async code(mode, size) {
        const config = state.config, contact = mode === "contact";
        const logo = !contact && ShareSheet.logo !== false && state.photo ? state.photo.dataUrl : "";
        const qr = QR.layout(contact ? VCard.build(config, { compact: true }) : shareUrl(), { level: contact ? "L" : logo ? "H" : "M", logo: !!logo, round: config.profile.photo.shape === "circle" });
        const m = size / qr.n, f = this.f, Y = (y) => size - y;
        let draw = "0.086 0.071 0.18 rg\n";
        draw += qr.dots.map(([x, y]) => this.circle((x + .5) * m, Y((y + .5) * m), m / 2)).join("") + "f\n";
        [[0, 0], [qr.n - 7, 0], [0, qr.n - 7]].forEach(([ex, ey]) => {
            const x = ex * m, top = ey * m;
            draw += this.rounded(x, top, 7 * m, 7 * m, 2.2 * m, Y) + this.rounded(x + m, top + m, 5 * m, 5 * m, 1.3 * m, Y) + "f*\n";
            draw += this.rounded(x + 2 * m, top + 2 * m, 3 * m, 3 * m, .9 * m, Y) + "f\n";
        });
        const images = [];
        if (logo && qr.hole) {
            const image = await loadImage(logo);
            images.push({ name: "Logo", bytes: this.bytes(logo), width: image.naturalWidth, height: image.naturalHeight });
            if (qr.round) {
                const c = qr.n / 2 * m, R = qr.badge * m, r = (qr.badge - .55) * m;
                draw += `1 1 1 rg ${this.circle(c, Y(c), R)}f\n`;
                draw += `q ${this.circle(c, Y(c), r)}W n ${f(2 * r)} 0 0 ${f(2 * r)} ${f(c - r)} ${f(Y(c) - r)} cm /Logo Do Q\n`;
            } else {
                const from = qr.from, hole = qr.hole, lx = (from + .8) * m, ls = (hole - 1.6) * m;
                draw += `1 1 1 rg ${this.rounded((from + .25) * m, (from + .25) * m, (hole - .5) * m, (hole - .5) * m, hole * .24 * m, Y)}f\n`;
                draw += `q ${this.rounded(lx, lx, ls, ls, hole * .18 * m, Y)}W n ${f(ls)} 0 0 ${f(ls)} ${f(lx)} ${f(Y(lx + ls))} cm /Logo Do Q\n`;
            }
        }
        return { name: "Code", size, content: draw, images };
    },

    /* Witte pagina op 200 dpi om tekst en kleur op te tekenen; wordt de achtergrondafbeelding */
    async page(W, H) {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const k = 200 / 72, css = getComputedStyle(document.documentElement);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(W * k);
        canvas.height = Math.round(H * k);
        const ctx = canvas.getContext("2d");
        ctx.scale(k, k);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, W, H);
        return {
            ctx,
            ink: (name) => `rgb(${css.getPropertyValue(name).trim().split(/\s+/).join(",")})`,
            display: css.getPropertyValue("--font-display").trim() || "sans-serif",
            body: getComputedStyle(document.body).fontFamily || "sans-serif",
            line(text, x, y, size, weight, color, family, max = W - 120) {
                ctx.font = `${weight} ${size}px ${family}`;
                const width = ctx.measureText(text).width;
                if (width > max) ctx.font = `${weight} ${size * max / width}px ${family}`;
                ctx.fillStyle = color;
                ctx.textAlign = "center";
                ctx.fillText(text, x, y);
            },
            image: () => ({ name: "Page", bytes: QrPdf.bytes(canvas.toDataURL("image/jpeg", .92)), width: canvas.width, height: canvas.height })
        };
    },

    /* Een A4 om te printen (toonbank, etalage, beurs): kop, de QR-code en naam en adres van de kaart */
    async build(mode = "link") {
        const config = state.config, contact = mode === "contact", f = this.f;
        const W = 595.28, H = 841.89;
        const name = displayName(config), company = config.profile.company && config.profile.company !== name ? config.profile.company : "";
        const box = { x: (W - 330) / 2, y: 280, size: 330 }, inner = 300, q = { x: (W - inner) / 2, y: box.y + 15 };
        const p = await this.page(W, H), ctx = p.ctx;
        [["--p", 70, 40, 120], ["--s", 215, -10, 70], ["--t", 535, 35, 125]].forEach(([color, x, y, r]) => {
            ctx.fillStyle = p.ink(color);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        });
        p.line(contact ? "Scan en bewaar" : "Scan mij", W / 2, 222, 54, 800, "#16122e", p.display);
        p.line(contact ? `Zo staat ${name} direct in je contacten` : "voor de digitale visitekaart van", W / 2, 256, 17, 500, "#5b5675", p.body);
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#dcd8ea";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.size, box.size, 22);
        ctx.fill();
        ctx.stroke();
        p.line(name, W / 2, 672, 30, 800, "#16122e", p.display);
        if (company) p.line(company, W / 2, 702, 17, 600, "#5b5675", p.body);
        if (!contact) p.line(prettyUrl(shareUrl()), W / 2, company ? 736 : 708, 13, 500, "#8a85a3", p.body);
        const bar = ctx.createLinearGradient(W / 2 - 120, 0, W / 2 + 120, 0);
        bar.addColorStop(0, p.ink("--p"));
        bar.addColorStop(.5, p.ink("--s"));
        bar.addColorStop(1, p.ink("--t"));
        ctx.fillStyle = bar;
        ctx.beginPath();
        ctx.roundRect(W / 2 - 120, 790, 240, 6, 3);
        ctx.fill();
        const code = await this.code(mode, inner);
        const draw = `q ${f(W)} 0 0 ${f(H)} 0 0 cm /Page Do Q\nq 1 0 0 1 ${f(q.x)} ${f(H - q.y - inner)} cm /Code Do Q\n`;
        return this.document({ width: W, height: H, content: draw, images: [p.image(), ...code.images], forms: [code] });
    },

    /* Stickervel: 12 stickers van 6 × 6 cm (3 × 4) met snijlijnen; de code 4 × 4 cm, met "Scan mij" en de naam */
    async stickers(mode = "link") {
        const config = state.config, contact = mode === "contact", f = this.f;
        const W = 595.28, H = 841.89, mm = 72 / 25.4, Y = (v) => H - v;
        const cols = 3, rows = 4, cell = 60 * mm, gap = 5 * mm, size = 40 * mm;
        const left = (W - (cols * cell + (cols - 1) * gap)) / 2, top = 30 * mm;
        const cells = [];
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) cells.push({ x: left + col * (cell + gap), y: top + row * (cell + gap) });
        const p = await this.page(W, H), name = displayName(config);
        p.line("Stickervel: 12 QR-codes van 6 × 6 cm", W / 2, 15 * mm, 16, 800, "#16122e", p.display);
        p.line("Print op ware grootte (100 %, niet ‘passend maken’) en knip of snijd langs de stippellijnen.", W / 2, 21.5 * mm, 9.5, 500, "#5b5675", p.body);
        cells.forEach(({ x, y }) => {
            p.line(contact ? "Scan en bewaar" : "Scan mij", x + cell / 2, y + 51.5 * mm, 12.5, 800, "#16122e", p.display, cell - 8 * mm);
            p.line(name, x + cell / 2, y + 56.5 * mm, 7.5, 600, "#5b5675", p.body, cell - 8 * mm);
        });
        const code = await this.code(mode, size);
        let draw = `q ${f(W)} 0 0 ${f(H)} 0 0 cm /Page Do Q\n`;
        draw += `q 0.74 0.72 0.82 RG 0.6 w [3 2.2] 0 d\n${cells.map(({ x, y }) => this.rounded(x, y, cell, cell, 4 * mm, Y)).join("")}S Q\n`;
        draw += cells.map(({ x, y }) => `q 1 0 0 1 ${f(x + (cell - size) / 2)} ${f(Y(y + 5 * mm + size))} cm /Code Do Q\n`).join("");
        return this.document({ width: W, height: H, content: draw, images: [p.image(), ...code.images], forms: [code] });
    },

    /* Een PDF van één pagina: afbeeldingen als JPEG (DCTDecode), tekeningen als Form XObject, de rest als tekenopdrachten */
    document({ width, height, content, images, forms = [] }) {
        const encoder = new TextEncoder(), chunks = [], offsets = [];
        let length = 0;
        const push = (data) => { const bytes = typeof data === "string" ? encoder.encode(data) : data; chunks.push(bytes); length += bytes.length; };
        const object = (id, dict, stream) => {
            offsets[id] = length;
            push(`${id} 0 obj\n${dict}\n`);
            if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); }
            push("endobj\n");
        };
        const imageId = (i) => 4 + i, formId = (i) => 4 + images.length + i, contents = 4 + images.length + forms.length;
        const ref = (name) => `/${name} ${imageId(images.findIndex((image) => image.name === name))} 0 R`;
        push("%PDF-1.4\n%âãÏÓ\n");
        object(1, "<< /Type /Catalog /Pages 2 0 R >>");
        object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << ${[...images.map((image) => ref(image.name)), ...forms.map((form, i) => `/${form.name} ${formId(i)} 0 R`)].join(" ")} >> >> /Contents ${contents} 0 R >>`);
        images.forEach((image, i) => object(imageId(i), `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`, image.bytes));
        forms.forEach((form, i) => {
            const body = encoder.encode(form.content), s = this.f(form.size);
            object(formId(i), `<< /Type /XObject /Subtype /Form /BBox [0 0 ${s} ${s}] /Resources << /XObject << ${form.images.map((image) => ref(image.name)).join(" ")} >> >> /Length ${body.length} >>`, body);
        });
        const body = encoder.encode(content);
        object(contents, `<< /Length ${body.length} >>`, body);
        const xref = length, count = contents + 1;
        push(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
        push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
        return new Blob(chunks, { type: "application/pdf" });
    }
};

/* Cookiemelding: na 14 seconden, één keer per bezoeker, en niet als er net een venster openstaat.
   Deze kaart plaatst geen tracking- of advertentiecookies; dat staat er eerlijk in. */
const Cookies = {
    get key() { return `${APP.storagePrefix}:cookies`; },
    start() {
        if (!state.config.options.cookieNotice) return;
        try { if (localStorage.getItem(this.key)) return; } catch (error) { /* geen opslag: toch één keer tonen */ }
        setTimeout(() => this.show(), 14000);
    },
    show() {
        if ($("#cookies") || !state.config.options.cookieNotice) return;
        if (Sheets.isOpen || $("dialog[open]") || document.body.classList.contains("is-editing")) { setTimeout(() => this.show(), 4000); return; }
        const node = document.createElement("section");
        node.id = "cookies";
        node.className = "cookies";
        node.setAttribute("aria-label", "Cookies");
        node.innerHTML = `
            <p class="cookies__head">${icon("cookie")}<strong>Cookies</strong></p>
            <p class="cookies__text">${Stats.on
                ? "Geen tracking- of advertentiecookies. We tellen alleen anoniem hoe vaak de kaart bekeken wordt en welke knoppen gebruikt worden, zonder cookies. Je keuzes (weergave en lettergrootte) blijven in je browser; het lettertype komt van Google Fonts."
                : "Geen tracking- of advertentiecookies. Alleen je eigen keuzes (weergave en lettergrootte) worden in je browser bewaard. Het lettertype komt van Google Fonts."}</p>
            <button type="button" class="btn btn--primary btn--sm" data-action="cookies-ok">Oké, prima</button>`;
        document.body.append(node);
        requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add("is-in")));
    },
    accept() {
        try { localStorage.setItem(this.key, new Date().toISOString().slice(0, 10)); } catch (error) { /* geen opslag */ }
        const node = $("#cookies");
        if (!node) return;
        node.classList.remove("is-in");
        setTimeout(() => node.remove(), 400);
    }
};

/* Computer: met de muis even op Deel blijven = het deelvenster gaat al open */
/* Statistiek zonder cookies: GoatCounter of Umami telt bezoeken en kliks op de knoppen. Staat standaard uit.
   Telt niet tijdens het bewerken en niet bij bezoekers die "niet volgen" aan hebben (Do Not Track / GPC). */
const Stats = {
    on: false,
    provider: "",
    setup(stats) {
        const site = stats.site.trim();
        if (stats.provider === "goatcounter") {
            const match = site.match(/^(?:https:\/\/)?([a-z0-9][a-z0-9-]{0,62})(?:\.goatcounter\.com)?(?:\/count)?\/?$/i);
            return match ? { src: "https://gc.zgo.at/count.js", data: { goatcounter: `https://${match[1].toLowerCase()}.goatcounter.com/count` } } : null;
        }
        if (stats.provider === "umami") {
            return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(site) ? { src: "https://cloud.umami.is/script.js", data: { websiteId: site } } : null;
        }
        return null;
    },
    start() {
        const stats = state.config.stats;
        if (this.on || !stats.provider || /^(1|true|ja|yes)$/i.test(params.get(APP.editParam) || "")) return;
        if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true) return;
        const setup = this.setup(stats);
        if (!setup) return;
        const script = document.createElement("script");
        script.async = true;
        script.src = setup.src;
        Object.entries(setup.data).forEach(([key, value]) => { script.dataset[key] = value; });
        document.head.append(script);
        this.on = true;
        this.provider = stats.provider;
        document.addEventListener("click", (event) => this.track(this.nameFor(event.target)), true);
    },
    track(name) {
        if (!this.on || !name || document.body.classList.contains("is-editing")) return;
        try {
            if (this.provider === "goatcounter" && window.goatcounter && typeof window.goatcounter.count === "function") window.goatcounter.count({ path: name, title: name, event: true });
            else if (this.provider === "umami" && window.umami && typeof window.umami.track === "function") window.umami.track(name);
        } catch (error) { /* statistiek mag de kaart nooit hinderen */ }
    },
    /* Een leesbare naam voor de klik: "WhatsApp", "Bellen", "Social: Instagram", "Link: Bekijk de website" … */
    nameFor(target) {
        const el = target && target.closest ? target.closest("a[href], button") : null;
        if (!el || el.closest(".editor")) return "";   // klikken in de editor tellen niet
        const text = (node) => (node ? node.textContent.replace(/\s+/g, " ").trim() : "");
        if (el.matches(".social")) return `Social: ${el.getAttribute("aria-label")}`;
        if (el.matches('[data-action="save-contact"]')) return "Opslaan in contacten";
        if (el.matches(".review")) return "Review";
        if (el.matches(".announce__pill")) return "Aankondiging";
        if (el.matches(".zoom__link")) return `Fotoknop: ${text($("strong", el))}`;
        if (el.matches('[data-action="download-qr"]')) return `QR gedownload (${el.dataset.format})`;
        if (el.matches('[data-action="copy-link"]')) return "Link gekopieerd";
        if (el.tagName !== "A") return "";
        const href = el.getAttribute("href") || "";
        if (/^tel:/i.test(href)) return "Bellen";
        if (/^mailto:/i.test(href)) return el.closest(".share-grid") ? "Gedeeld via e-mail" : "Mail";
        if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href)) return el.closest(".share-grid") ? "Gedeeld via WhatsApp" : "WhatsApp";
        if (/^https:\/\/(maps\.apple\.com|www\.google\.[a-z.]+\/maps|maps\.google\.)/i.test(href)) return "Route";
        if (el.closest(".more")) return `Handige link: ${text($(".more__title", el)) || prettyUrl(href)}`;
        const pop = el.closest(".qa-pop");
        if (pop) return `Link: ${text($(".qa-pop__label", pop)) || prettyUrl(href)}`;
        if (el.closest(".links")) return `Link: ${text($(".link__title", el)) || prettyUrl(href)}`;
        return isExternal(href) ? `Link: ${prettyUrl(href)}` : "";
    }
};

/* Alleen bij echt bewegen met de muis. Staat de muis toevallig al op die plek (na het sluiten van een venster
   of van de editor), dan gebeurt er niets. Na een keer openen (of zelf klikken) pas weer als de muis eerst
   van de knop af is geweest: anders gaat het venster na Escape meteen weer open. */
const ShareHover = {
    timer: 0,
    armed: true,
    bind() {
        document.addEventListener("pointermove", (event) => {
            if (event.pointerType !== "mouse" || !Platform.finePointer.matches) return;
            if (Sheets.isOpen) { this.disarm(); return; }
            const button = event.target.closest && event.target.closest('[data-action="share"]');
            if (!button) { this.cancel(); this.armed = true; return; }
            if (!this.armed || this.timer) return;
            this.timer = setTimeout(() => {
                this.timer = 0;
                if (!this.armed || Sheets.isOpen || !button.matches(":hover")) return;
                this.disarm();
                ShareSheet.open();
            }, 350);
        }, { passive: true });
        document.addEventListener("pointerout", (event) => {
            const button = event.target.closest && event.target.closest('[data-action="share"]');
            if (button && !button.contains(event.relatedTarget)) this.cancel();
        });
        document.addEventListener("click", (event) => {
            if (event.target.closest && event.target.closest('[data-action="share"]')) this.disarm();
        }, true);
    },
    cancel() { clearTimeout(this.timer); this.timer = 0; },
    disarm() { this.cancel(); this.armed = false; }
};

/* Zet op je beginscherm. Chrome en Edge (Android en computer) hebben een eigen installatievenster;
   op een iPhone of iPad gaat het via het deelmenu van Safari, dat leggen we uit. */
const Install = {
    prompt: null,
    init() {
        addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); this.prompt = event; });
        addEventListener("appinstalled", () => { this.prompt = null; toast("De kaart staat op je beginscherm"); });
    },
    get installed() { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; },
    get available() { return !this.installed && (!!this.prompt || (Platform.ios && !Platform.inApp)); },
    async run() {
        if (this.prompt) {
            const prompt = this.prompt;
            this.prompt = null;
            Sheets.close();
            try { await prompt.prompt(); await prompt.userChoice; } catch (error) { /* geweigerd of niet meer geldig */ }
            return;
        }
        if (!Platform.ios) return;
        Sheets.open({
            title: "Zet op je beginscherm",
            body: `
                <p class="sheet__lead">Zo heb je de kaart van ${esc(displayName(state.config))} altijd bij de hand, net als een app:</p>
                <ol class="steps">
                    <li><span>Tik in Safari op het deel-icoon ${icon("export")} (onderin of bovenin).</span></li>
                    <li><span>Kies <strong>Zet op beginscherm</strong>. Staat het er niet bij? Scrol dan iets naar beneden.</span></li>
                    <li><span>Tik op <strong>Voeg toe</strong>.</span></li>
                </ol>`
        });
    }
};

/* Offerte aanvragen in de kaart: een paar vragen, daarna staat de aanvraag klaar in WhatsApp of de mail */
const QuoteForm = {
    draft: {},
    via: "",
    file: null,     // het gekozen logo of ontwerp; blijft alleen in deze browser
    thumb: "",
    channels(config) {
        return { whatsapp: digits(config.contact.whatsapp.number).replace(/^\+/, ""), mail: config.contact.email.address.trim() };
    },
    open(id) {
        const config = state.config, link = config.links.find((item) => item.id === id) || {};
        const { whatsapp, mail } = this.channels(config), href = safeUrl(link.url), draft = this.draft, products = config.quote.products;
        const today = Hours.now(config.hours.timezone).date;
        const what = products.length
            ? `<fieldset class="quote__choices">
                    <legend class="field__label">Wat wil je laten maken?</legend>
                    ${products.map((product) => `<label class="choice"><input type="radio" name="product" value="${esc(product)}"${draft.product === product ? " checked" : ""}><span>${esc(product)}</span></label>`).join("")}
               </fieldset>`
            : `<label class="field"><span class="field__label">Wat wil je laten maken?</span><input class="input" type="text" name="product" maxlength="80" value="${esc(draft.product || "")}"></label>`;
        Sheets.open({
            title: link.title || "Offerte aanvragen",
            body: `
                <form class="quote" id="quote-form" novalidate>
                    <p class="sheet__lead">Vertel kort wat je zoekt. Daarna staat je aanvraag klaar in ${whatsapp && mail ? "WhatsApp of je mail" : whatsapp ? "WhatsApp" : "je mail"}: je hoeft hem alleen nog te versturen.</p>
                    ${what}
                    <div class="quote__row">
                        <label class="field"><span class="field__label">Hoeveel stuks?</span><input class="input" type="number" name="amount" min="1" step="1" inputmode="numeric" placeholder="Bijv. 25" value="${esc(draft.amount || "")}"></label>
                        <label class="field"><span class="field__label">Nodig op (optioneel)</span><input class="input" type="date" name="date" min="${today}" value="${esc(draft.date || "")}"></label>
                    </div>
                    <label class="field"><span class="field__label">Toelichting (optioneel)</span><textarea class="textarea" name="notes" rows="3" maxlength="600" placeholder="Bijv. kleur, maten, tekst of logo">${esc(draft.notes || "")}</textarea></label>
                    <div class="field filepick">
                        <span class="field__label" id="quote-file-label">Logo of ontwerp (optioneel)</span>
                        <label class="filepick__btn">
                            <input class="filepick__input" type="file" name="file" accept="image/*,.pdf,.ai,.eps,.svg,.psd,.cdr,.zip" aria-labelledby="quote-file-label" aria-describedby="quote-file-hint">
                            ${icon("paperclip")}<span class="filepick__cta">Kies een bestand</span>
                        </label>
                        <div class="filepick__chosen" id="quote-file" hidden></div>
                        <span class="field__hint" id="quote-file-hint">Na je aanvraag stuur je het bestand mee in hetzelfde WhatsApp-gesprek of dezelfde mail. De kaart laat zien hoe.</span>
                    </div>
                    <label class="field"><span class="field__label">Je naam (optioneel)</span><input class="input" type="text" name="name" autocomplete="name" maxlength="80" value="${esc(draft.name || "")}"></label>
                    <p class="quote__error" id="quote-error" role="alert" hidden></p>
                    <div class="stack">
                        ${whatsapp ? `<button type="submit" class="btn btn--primary btn--block" data-via="whatsapp">${icon("whatsapp-logo")}Verstuur via WhatsApp</button>` : ""}
                        ${mail ? `<button type="submit" class="btn ${whatsapp ? "btn--soft" : "btn--primary"} btn--block" data-via="mail">${icon("envelope-simple")}Verstuur via e-mail</button>` : ""}
                    </div>
                    ${href ? `<p class="quote__alt">Liever het uitgebreide formulier? <a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Naar de website</a></p>` : ""}
                </form>`
        });
        const form = $("#quote-form");
        if (!form) return;
        Stats.track("Offerte geopend");
        const input = $('input[name="file"]', form);
        if (this.file) {
            try { const transfer = new DataTransfer(); transfer.items.add(this.file); input.files = transfer.files; } catch (error) { /* oudere browser: het bestand blijft wel onthouden */ }
            this.showFile();
        }
        input.addEventListener("change", () => this.pick(input.files && input.files[0]));
        form.addEventListener("click", (event) => { const button = event.target.closest("[data-via]"); if (button) this.via = button.dataset.via; });
        form.addEventListener("input", (event) => { if (event.target !== input) this.draft = this.values(form); });
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            this.send((event.submitter && event.submitter.dataset.via) || this.via || (whatsapp ? "whatsapp" : "mail"));
        });
    },
    values(form) {
        const data = Object.fromEntries(new FormData(form));
        delete data.file;
        return data;
    },
    sizeText(bytes) {
        return bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB`;
    },
    pick(file) {
        if (file && file.size > 100 * 1048576) {
            toast("Dit bestand is groter dan 100 MB. Stuur het liever via WeTransfer.", { tone: "error", duration: 4600 });
            const input = $('#quote-form input[name="file"]');
            if (input) input.value = "";
            file = null;
        }
        if (this.thumb) URL.revokeObjectURL(this.thumb);
        this.file = file || null;
        this.thumb = file && /^image\/(png|jpe?g|gif|webp|avif|svg\+xml)$/i.test(file.type) ? URL.createObjectURL(file) : "";
        this.showFile();
    },
    fileHtml(removable) {
        const file = this.file;
        if (!file) return "";
        return `${this.thumb ? `<img class="filepick__thumb" src="${this.thumb}" alt="">` : `<span class="filepick__thumb filepick__thumb--icon" aria-hidden="true">${icon("file")}</span>`}
            <span class="filepick__name"><strong>${esc(file.name)}</strong><small>${this.sizeText(file.size)}</small></span>
            ${removable ? `<button type="button" class="icon-btn icon-btn--quiet" data-action="quote-file-clear" aria-label="Bestand ${esc(file.name)} weghalen">${icon("x")}</button>` : ""}`;
    },
    showFile() {
        const box = $("#quote-file"), cta = $("#quote-form .filepick__cta");
        if (!box) return;
        box.hidden = !this.file;
        box.innerHTML = this.fileHtml(true);
        if (cta) cta.textContent = this.file ? "Ander bestand kiezen" : "Kies een bestand";
    },
    clearFile() {
        const input = $('#quote-form input[name="file"]');
        if (input) input.value = "";
        this.pick(null);
        if (input) input.focus();
    },
    dateText(key) {
        try { return new Date(`${key}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } catch (error) { return key; }
    },
    message(config, data) {
        const first = config.profile.firstName.trim(), name = String(data.name || "").trim(), notes = String(data.notes || "").trim();
        const bullets = [
            `• ${String(data.product).trim()}: ${Number(data.amount)} stuks`,
            data.date ? `• Nodig op: ${this.dateText(data.date)}` : "",
            notes ? `• Toelichting: ${notes}` : "",
            this.file ? `• Bestand: ${this.file.name} (stuur ik hierna mee)` : ""
        ].filter(Boolean);
        return [first ? `Hallo ${first},` : "Hallo,", "", "Ik wil graag een offerte voor:", ...bullets, "", name ? `Groet,\n${name}` : "Alvast bedankt!"].join("\n");
    },
    send(via) {
        const form = $("#quote-form");
        if (!form) return;
        const data = this.values(form), error = $("#quote-error");
        this.draft = data;
        const product = String(data.product || "").trim(), amount = Number(data.amount);
        const problem = !product ? ["Kies wat je wilt laten maken.", $('[name="product"]', form)]
            : !(amount >= 1) ? ["Vul in hoeveel stuks je nodig hebt.", $('[name="amount"]', form)] : null;
        if (problem) {
            error.textContent = problem[0];
            error.hidden = false;
            if (problem[1]) problem[1].focus();
            return;
        }
        error.hidden = true;
        const config = state.config, { whatsapp, mail } = this.channels(config), text = this.message(config, data);
        const channel = via === "mail" && mail ? "mail" : whatsapp ? "whatsapp" : mail ? "mail" : "";
        if (!channel) return;
        if (channel === "mail") location.href = `mailto:${mail}?subject=${encodeURIComponent(`Offerteaanvraag: ${product}`)}&body=${encodeURIComponent(text)}`;
        else window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
        Stats.track(`Offerte verstuurd (${channel === "mail" ? "e-mail" : "WhatsApp"})`);
        if (this.file) { this.step(channel); return; }
        toast("Je aanvraag staat klaar. Vergeet niet op versturen te tikken.", { duration: 4200 });
    },
    /* Stap 2: het bestand. Een site kan zelf geen bijlage in WhatsApp of een mail zetten. Op een telefoon kan het
       wel via het deelmenu; het gesprek staat dan bovenaan, want daar ging de aanvraag net heen. */
    step(channel) {
        const form = $("#quote-form");
        if (!form || !this.file) return;
        const config = state.config, mail = this.channels(config).mail, who = config.profile.firstName.trim() || displayName(config);
        let share = false;
        try { share = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [this.file] })); } catch (error) { share = false; }
        const clip = `<span class="quote-step__clip">${icon("paperclip")}</span>`;
        const how = channel === "whatsapp"
            ? share
                ? `<p>Tik op de knop, kies <strong>WhatsApp</strong> en dan het gesprek met <strong>${esc(who)}</strong>. Dat staat bovenaan: je stuurde net je aanvraag.</p>
                   <button type="button" class="btn btn--primary btn--block" data-action="quote-share-file">${icon("paperclip")}Ontwerp versturen</button>`
                : `<p>Stuur het bestand in hetzelfde WhatsApp-gesprek: tik op de paperclip ${clip} en kies je bestand. Op een computer kun je het ook in het gesprek slepen.</p>`
            : `<p>Voeg het bestand als bijlage toe aan de mail die nu openstaat (de paperclip ${clip}) en verstuur hem.</p>`;
        const big = this.file.size > 16 * 1048576 && mail
            ? `<p class="field__hint">Groter dan 16 MB? Stuur het dan via <a href="https://wetransfer.com/" target="_blank" rel="noopener noreferrer">WeTransfer</a> naar ${esc(mail)}.</p>`
            : "";
        const old = $("#quote-step");
        if (old) old.remove();
        form.hidden = true;
        form.insertAdjacentHTML("afterend", `
            <div class="quote-step" id="quote-step">
                <p class="quote-step__badge">${icon("check")}Je aanvraag staat klaar</p>
                <h3 class="quote-step__title" tabindex="-1">Stap 2: stuur je ontwerp mee</h3>
                <div class="filepick__chosen">${this.fileHtml(false)}</div>
                ${how}
                ${big}
                <div class="stack">
                    <button type="button" class="btn ${share && channel === "whatsapp" ? "btn--soft" : "btn--primary"} btn--block" data-action="close-sheet">Klaar</button>
                    <button type="button" class="btn btn--ghost btn--sm" data-action="quote-back">Terug naar het formulier</button>
                </div>
            </div>`);
        const title = $("#quote-step .quote-step__title");
        if (title) title.focus();
        toast("Je aanvraag staat klaar. Vergeet niet op versturen te tikken.", { duration: 4200 });
    },
    back() {
        const step = $("#quote-step"), form = $("#quote-form");
        if (step) step.remove();
        if (!form) return;
        form.hidden = false;
        const submit = $("[data-via]", form);
        if (submit) submit.focus();
    },
    async shareFile() {
        if (!this.file) return;
        try {
            await navigator.share({ files: [this.file], text: "Mijn ontwerp bij de offerteaanvraag" });
            Stats.track("Ontwerp gedeeld");
        } catch (error) {
            if (error && error.name !== "AbortError") toast("Delen lukt hier niet. Stuur het bestand via de paperclip in WhatsApp.", { tone: "error", duration: 4600 });
        }
    }
};

/* Opslaan in contacten: bestand downloaden en daarna uitleggen wat de laatste stap is */
const SaveFlow = {
    start(button) {
        try {
            VCard.download(state.config);
        } catch (error) {
            toast("Het contactbestand kon niet worden gemaakt.", { tone: "error" });
            return;
        }
        haptic(18);
        if (button) {
            button.classList.add("is-done");
            setTimeout(() => button.classList.remove("is-done"), 2800);
        }
        setTimeout(() => this.explain(), 500);
    },

    explain() {
        const config = state.config, file = VCard.filename(config);
        const who = config.profile.firstName || displayName(config);
        const browser = Platform.ios ? "Safari" : "Chrome";
        const steps = Platform.ios
            ? ["Kies <strong>Bekijk</strong> of <strong>Download</strong> in de melding en open het bestand.", "Tik op <strong>Maak nieuw contact</strong>.", "Tik op <strong>Gereed</strong>."]
            : Platform.android
                ? ["Tik op <strong>Openen</strong> in de downloadmelding.", "Kies <strong>Contacten</strong> als je toestel daarom vraagt.", "Tik op <strong>Opslaan</strong>."]
                : [`Open <strong>${esc(file)}</strong> in je downloads.`, "Bevestig in je contacten-app dat je het contact wilt toevoegen."];
        const splats = ["p", "s", "t", "p", "s", "t", "p", "s"].map((ink, i) => {
            const angle = (i / 8) * Math.PI * 2 + .4, reach = 52 + (i % 3) * 12;
            return `<i style="--c:var(--${ink});--dx:${Math.round(Math.cos(angle) * reach)}px;--dy:${Math.round(Math.sin(angle) * reach)}px"></i>`;
        }).join("");
        Sheets.open({
            title: "Nog één stap",
            body: `
                <div class="done-mark" aria-hidden="true">${splats}${icon("check")}</div>
                <p class="sheet__lead">Het contactbestand is gedownload. Zo zet je ${esc(who)} in je contacten:</p>
                <ol class="steps">${steps.map((step) => `<li><span>${step}</span></li>`).join("")}</ol>
                ${Platform.inApp ? `<div class="notice">${icon("info")}<span>Je gebruikt de browser van ${esc(Platform.inApp)}. Gebeurt er niets? Open deze pagina dan in ${browser} via het menu rechtsboven.</span></div>` : ""}
                <div class="stack">
                    <button type="button" class="btn btn--soft btn--block" data-action="vcf-again">${icon("download-simple")}Download opnieuw</button>
                    ${VCard.canShareFile(config) ? `<button type="button" class="btn btn--soft btn--block" data-action="vcf-share">${icon("export")}Deel het contactbestand</button>` : ""}
                    <button type="button" class="btn btn--soft btn--block" data-action="copy-details">${icon("copy")}Kopieer de gegevens</button>
                    ${Platform.ios || Platform.android ? "" : `<button type="button" class="btn btn--soft btn--block" data-action="contact-qr">${icon("qr-code")}Scan met je telefoon</button>`}
                </div>`
        });
    },

    async shareFile() {
        try {
            await navigator.share({ files: [VCard.file(state.config)], title: displayName(state.config) });
        } catch (error) {
            if (error && error.name !== "AbortError") toast("Delen lukt niet. Download het bestand opnieuw.", { tone: "error" });
        }
    },

    detailsText() {
        const config = state.config, contact = config.contact;
        return [
            displayName(config),
            [config.profile.jobTitle, config.profile.company].filter(Boolean).join(", "),
            formatPhone(contact.phone),
            contact.email.address,
            safeUrl(contact.website),
            addressLines(contact.address).join(", ")
        ].filter(Boolean).join("\n");
    }
};

