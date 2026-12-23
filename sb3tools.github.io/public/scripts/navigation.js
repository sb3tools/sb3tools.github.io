const root = new URL("../", import.meta.url);
const routes = new Set([
    "index.html", "contributors.html", "info/ai-detector.html", "tools/ai-detector.html",
].map(path => new URL(path, root).pathname));

const home = new URL("index.html", root).pathname;
const pageKey = url => url.pathname === root.pathname ? home : url.pathname;
const pages = new Map();
let current = pageKey(location);
let request = 0;
let initializing;

function view(doc) {
    return {
        title: doc.title,
        nodes: [...doc.body.querySelectorAll(":scope > :is(nav, header, main, footer)")],
        style: doc.querySelector('link[rel="stylesheet"][href*="styles/"]:not([href$="/style.css"])'),
    };
}

for (const link of document.head.querySelectorAll('link[rel="icon"], link[rel="stylesheet"]')) {
    link.href = new URL(link.getAttribute("href"), document.baseURI).href;
}
pages.set(current, view(document));

async function loadPage(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error();
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    const page = view(doc);
    if (!page.nodes.length) throw new Error();
    if (page.style) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL(page.style.getAttribute("href"), url);
        link.media = "not all";
        await new Promise((resolve, reject) => {
            link.onload = resolve;
            link.onerror = reject;
            document.head.append(link);
        });
        page.style = link;
    }
    for (const font of doc.querySelectorAll('link[href*="fonts.googleapis.com/css"]')) {
        if (![...document.styleSheets].some(sheet => sheet.href === font.href)) document.head.append(font.cloneNode());
    }
    page.scripts = [...doc.body.querySelectorAll("script[src]")];
    return page;
}

async function visit(url, push) {
    const key = pageKey(url);
    const id = ++request;
    if (initializing) await initializing;
    if (id !== request) return;
    let page = pages.get(key);
    if (!page) {
        try {
            page = await loadPage(url);
        } catch {
            if (id === request) location.assign(url);
            return;
        }
        if (id !== request) {
            page.style?.remove();
            return;
        }
        pages.set(key, page);
    }
    const previous = pages.get(current);
    previous.scroll = scrollY;
    if (push) history.pushState(null, "", url);
    if (previous.style) previous.style.disabled = true;
    previous.nodes.forEach(node => node.remove());
    current = key;
    document.title = page.title;
    if (page.style) {
        page.style.disabled = false;
        page.style.media = "all";
    }
    document.body.prepend(...page.nodes);
    const scripts = [];
    for (const source of page.scripts || []) {
        if (source.src.includes("/jszip/") && window.JSZip) continue;
        const script = document.createElement("script");
        script.src = new URL(source.getAttribute("src"), url);
        script.integrity = source.integrity;
        if (source.crossOrigin) script.crossOrigin = source.crossOrigin;
        if (new URL(script.src).origin === location.origin) {
            scripts.push(new Promise(resolve => { script.onload = script.onerror = resolve; }));
        }
        document.body.append(script);
    }
    initializing = Promise.all(scripts);
    page.scripts = null;
    window.dispatchEvent(new Event("resize"));
    window.scrollTo(0, push ? 0 : page.scroll || 0);
}

document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.target || link.hasAttribute("download") || link.getAttribute("href").startsWith("#")) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !routes.has(pageKey(url))) return;
    event.preventDefault();
    visit(url, true);
});

window.addEventListener("popstate", () => {
    if (pageKey(location) !== current) visit(new URL(location.href), false);
    else request++;
});
