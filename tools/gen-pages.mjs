// Generate static product pages + sitemap.xml from the products array in index.html.
// Single source of truth remains index.html; this script only emits static files.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const INDEX = path.join(ROOT, "index.html");
const PRODUCTS_DIR = path.join(ROOT, "products");
const SITEMAP = path.join(ROOT, "sitemap.xml");

const SITE = "https://drone.geaoglobal.com";
const WA = "8615732660330";
const EMAIL = "505316892@qq.com";
const GA = "G-9WLNR2FPD6";

const CAT = {
  drone: { label: "FPV Drone",        section: "FPV Drones",         anchor: "#drones" },
  kit:   { label: "DIY Learning Kit", section: "DIY Learning Kits", anchor: "#kits" },
  motor: { label: "Brushless Motor", section: "Brushless Motors",  anchor: "#motors" },
  servo: { label: "RC Servo",         section: "RC Servos",         anchor: "#servos" },
};

const html = fs.readFileSync(INDEX, "utf8");

// ---- extract products literal ----
const start = html.indexOf("const products = [");
if (start < 0) throw new Error("products array not found in index.html");
const bStart = html.indexOf("[", start);
let depth = 0, end = -1;
for (let i = bStart; i < html.length; i++) {
  if (html[i] === "[") depth++;
  else if (html[i] === "]") { depth--; if (depth === 0) { end = i; break; } }
}
if (end < 0) throw new Error("products array not closed");
const products = vm.runInNewContext(html.slice(bStart, end + 1));

// ---- helpers ----
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

const absImg = (rel) => `${SITE}/${rel}`;
const hasPrice = (p) => p.variants.some((v) => v[1] != null);
const minPrice = (p) => Math.min(...p.variants.map((v) => v[1]).filter((v) => v != null));

// Category-level natural overview. Only references facts already stated in the
// specs or the store's standard wholesale policy; no unconfirmed claims.
const OVERVIEW = {
  drone: (p) => `${p.name} is an FPV drone supplied wholesale to importers, distributors and FPV brands. Review the frame size, receiver setup and flight parameters in the specifications below to pick the matching version. Samples and bulk orders are both welcome.`,
  motor: (p) => `${p.name} is a brushless outrunner motor supplied for FPV builds, replacements and repairs. Compare the KV rating, shaft size and compatible prop range in the specifications before choosing a version. Bulk pricing and samples are available on request.`,
  servo: (p) => `${p.name} is an RC servo supplied as a replacement or upgrade for RC and FPV projects. Check the torque, voltage range and rotation angle in the specifications below before selecting a version. Bulk orders and samples are available on request.`,
  kit: (p) => `${p.name} is a DIY assembly kit aimed at beginners and hobbyists who want to build their own quadcopter. Review the available editions in the variant list below before ordering. Samples and bulk inquiries are welcome.`,
};
const today = new Date().toISOString().slice(0, 10);

const fullDesc = (p) => `${p.name} (SKU ${p.sku}) — ${p.spec[0]}. ${CAT[p.cat].label} supplied wholesale by SkyHobby, with samples, bulk pricing and OEM/ODM support. Contact us for stock and lead time.`;
const metaDesc = (p) => {
  const d = fullDesc(p);
  if (d.length <= 160) return d;
  let cut = d.slice(0, 160);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > 100) cut = cut.slice(0, lastSpace);
  return cut.trimEnd() + "...";
};

const waHref = (p) => `https://wa.me/${WA}?text=${encodeURIComponent("Hi SkyHobby, I'm interested in: " + p.name)}`;
const mailHref = (p) => `mailto:${EMAIL}?subject=${encodeURIComponent("Inquiry: " + p.name)}`;

// ---- validate images ----
let missingImg = 0;
for (const p of products) {
  const rel = path.relative(ROOT, path.join(ROOT, p.img));
  if (!fs.existsSync(path.join(ROOT, p.img))) { console.warn("missing image:", p.id, p.img); missingImg++; }
}

// ---- clear old product pages ----
if (fs.existsSync(PRODUCTS_DIR)) {
  for (const f of fs.readdirSync(PRODUCTS_DIR)) {
    if (f.endsWith(".html")) fs.unlinkSync(path.join(PRODUCTS_DIR, f));
  }
} else {
  fs.mkdirSync(PRODUCTS_DIR, { recursive: true });
}

const relatedFor = (p, n = 3) => products.filter((x) => x.cat === p.cat && x.id !== p.id).slice(0, n);

function page(p) {
  const c = CAT[p.cat];
  const url = `${SITE}/products/${p.id}.html`;
  const d = metaDesc(p);
  const bd = fullDesc(p);
  const variants = p.variants.map((v) => `
        <div class="variant-row"><span>${esc(v[0])}</span><span class="v-price">${v[1] == null ? "Contact for Price" : "$" + v[1].toFixed(2)}</span></div>`).join("");

  const priceBlock = hasPrice(p)
    ? `<div class="price"><small>From</small> $${minPrice(p).toFixed(2)}</div>`
    : `<div class="price">Contact for Price</div>`;

  const related = relatedFor(p).map((r) => `
        <a class="rel-card" href="${r.id}.html">
          <img src="../${r.img}" alt="${esc(r.name)}" loading="lazy" width="400" height="400">
          <div class="rel-body">
            <div class="rel-cat">${esc(CAT[r.cat].label)}</div>
            <h3>${esc(r.name)}</h3>
            <div class="rel-spec">${esc(r.spec[0])}</div>
          </div>
        </a>`).join("");

  const relatedSection = relatedFor(p).length
    ? `
    <section class="related wrap">
      <h2>Related ${c.section}</h2>
      <div class="rel-grid">${related}
      </div>
    </section>`
    : "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    sku: p.sku,
    category: c.label,
    image: absImg(p.img),
    description: bd,
    brand: { "@type": "Brand", name: "SkyHobby" },
    offers: {
      "@type": "Offer",
      url,
      ...(hasPrice(p) ? { price: minPrice(p).toFixed(2), priceCurrency: "USD" } : {}),
    },
  };

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: c.section, item: `${SITE}/${c.anchor}` },
      { "@type": "ListItem", position: 3, name: p.name, item: url },
    ],
  };

  const waEvent = `gtag('event','start_inquiry',{channel:'whatsapp',product_id:'${p.id}',product_name:'${esc(p.name)}'});gtag('event','contact_click',{channel:'whatsapp',location:'pdp'});`;
  const mailEvent = `gtag('event','start_inquiry',{channel:'email',product_id:'${p.id}',product_name:'${esc(p.name)}'});gtag('event','contact_click',{channel:'email',location:'pdp'});`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(p.name)} — ${esc(p.sku)} | SkyHobby Wholesale</title>
<meta name="description" content="${esc(d)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0071e3">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%230071e3'/%3E%3Cstop offset='1' stop-color='%232563eb'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='14' fill='url(%23g)'/%3E%3Ccircle cx='32' cy='32' r='3' fill='white'/%3E%3Cpath d='M32 29 17 16M32 29 47 16M32 35 17 48M32 35 47 48' stroke='white' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E">
<meta property="og:type" content="product">
<meta property="og:site_name" content="SkyHobby">
<meta property="og:title" content="${esc(p.name)}">
<meta property="og:description" content="${esc(d)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${absImg(p.img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.name)}">
<meta name="twitter:description" content="${esc(d)}">
<meta name="twitter:image" content="${absImg(p.img)}">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<script type="application/ld+json">${JSON.stringify(breadcrumb)}</script>
<link rel="stylesheet" href="../assets/product.css">
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted',wait_for_update:500});
  (function(){
    try{
      var c = localStorage.getItem('ga_consent');
      if(c === 'granted') gtag('consent','update',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'});
      else if(c === 'denied') gtag('consent','update',{analytics_storage:'denied'});
    }catch(e){}
  })();
  gtag('js', new Date());
  gtag('config','${GA}', { send_page_view: true });
  gtag('event','view_product',{product_id:'${p.id}',product_name:'${esc(p.name)}',product_category:'${esc(c.label)}',sku:'${esc(p.sku)}'});
</script>
</head>
<body>

<div class="contact-strip">
  <div class="wrap">
    <span>WhatsApp: <a href="https://wa.me/${WA}" target="_blank" rel="noopener">+86 157 3266 0330</a></span>
    <span>Email: <a href="mailto:${EMAIL}">${EMAIL}</a></span>
    <span>Wholesale &amp; bulk orders welcome</span>
  </div>
</div>

<header>
  <div class="nav">
    <a class="logo" href="../">
      <span class="logo-mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="2.2"/><path d="M12 9.5 5 4M12 9.5 19 4M12 14.5 5 20M12 14.5 19 20"/></svg></span>
      <span>Sky<b>Hobby</b></span>
    </a>
    <nav class="nav-links">
      <a href="../#drones">FPV Drones</a>
      <a href="../#kits">DIY Kits</a>
      <a href="../#motors">Motors</a>
      <a href="../#servos">Servos</a>
      <a href="../#about">About</a>
    </nav>
  </div>
</header>

<main class="wrap">
  <nav class="crumbs" aria-label="Breadcrumb">
    <a href="../">Home</a><span class="sep">/</span><a href="../${c.anchor}">${esc(c.section)}</a><span class="sep">/</span><span>${esc(p.name)}</span>
  </nav>

  <section class="pdp">
    <div class="pdp-img"><img src="../${p.img}" alt="${esc(p.name)}" width="640" height="640"></div>
    <div class="pdp-info">
      <span class="pdp-cat"><span>${esc(c.label)}</span><span class="sku">SKU ${esc(p.sku)}</span></span>
      <h1>${esc(p.name)}</h1>
      <p class="pdp-desc">${esc(bd)}</p>
      <ul class="spec-list">
        ${p.spec.map((s) => `<li>${esc(s)}</li>`).join("\n        ")}
      </ul>
      <p class="pdp-overview">${esc(OVERVIEW[p.cat](p))}</p>
      <div class="variant-table">${variants}
      </div>
      ${priceBlock}
      <div class="actions">
        <a class="btn btn-primary" href="${waHref(p)}" target="_blank" rel="noopener" onclick="${waEvent}">Inquire on WhatsApp</a>
        <a class="btn btn-ghost" href="${mailHref(p)}" onclick="${mailEvent}">Email Us</a>
      </div>
      <p class="note">Sample orders are accepted before bulk; bulk MOQ is 100 pcs per order. Payment via XTransfer. Contact us for stock, sample fee and lead time.</p>
    </div>
  </section>

  ${relatedSection}
</main>

<a class="wa-fab" href="https://wa.me/${WA}?text=${encodeURIComponent("Hi SkyHobby, I'd like to ask about your FPV drones, motors and servos.")}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">
  <span class="wa-chip">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
  </span>
</a>

<footer>
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="logo" href="../"><span class="logo-mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="12" r="2.2"/><path d="M12 9.5 5 4M12 9.5 19 4M12 14.5 5 20M12 14.5 19 20"/></svg></span><span>Sky<b>Hobby</b></span></a>
      <p>Wholesale FPV drones, brushless motors and RC servos for importers, distributors and retail brands, with samples and OEM/ODM support.</p>
      <p class="foot-company">Ge'ao Trading (Guangyang, Langfang, Hebei, China)</p>
      <p class="foot-addr">No. 6-A, Building 10, Desheng Road, Guangyang District, Langfang, Hebei, China</p>
    </div>
    <div>
      <h4>Shop</h4>
      <ul>
        <li><a href="../#drones">FPV Drones</a></li>
        <li><a href="../#kits">DIY Learning Kits</a></li>
        <li><a href="../#motors">Brushless Motors</a></li>
        <li><a href="../#servos">RC Servos</a></li>
      </ul>
    </div>
    <div>
      <h4>Support</h4>
      <ul>
        <li><a href="https://wa.me/${WA}" target="_blank" rel="noopener">WhatsApp</a></li>
        <li><a href="mailto:${EMAIL}">Email</a></li>
        <li><a href="../#custom">Order Inquiry</a></li>
        <li><a href="../#privacy">Privacy Policy</a></li>
      </ul>
    </div>
  </div>
  <div class="wrap foot-bottom">
    <span>© ${new Date().getFullYear()} SkyHobby. All rights reserved.</span>
    <span>Prices are in USD; contact us for stock and lead time.</span>
  </div>
</footer>

<div id="cookie-bar" style="position:fixed;left:0;right:0;bottom:0;z-index:100;background:#111820;color:#fff;padding:16px 22px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;box-shadow:0 -8px 24px rgba(0,0,0,.18)">
  <p style="margin:0;flex:1;min-width:240px;font-size:14px;line-height:1.5">We use analytics cookies to understand site traffic and improve our store. You can accept or decline.</p>
  <button id="cookie-accept" style="background:#25D366;color:#fff;border:0;border-radius:980px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer">Accept</button>
  <button id="cookie-decline" style="background:transparent;color:#fff;border:1px solid #555;border-radius:980px;padding:10px 20px;font-size:14px;font-weight:500;cursor:pointer">Decline</button>
</div>
<script>
(function(){
  var bar = document.getElementById('cookie-bar');
  function hide(){ bar.style.display = 'none'; document.body.classList.remove('cookie-open'); }
  function set(choice){
    try{ localStorage.setItem('ga_consent', choice); }catch(e){}
    gtag('consent','update', choice==='granted'
      ? {ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'}
      : {analytics_storage:'denied'});
    hide();
  }
  var stored = null;
  try{ stored = localStorage.getItem('ga_consent'); }catch(e){}
  if(stored){ hide(); } else { document.body.classList.add('cookie-open'); }
  document.getElementById('cookie-accept').addEventListener('click', function(){ set('granted'); });
  document.getElementById('cookie-decline').addEventListener('click', function(){ set('denied'); });
})();
</script>

</body>
</html>`;
}

// ---- write product pages ----
for (const p of products) {
  fs.writeFileSync(path.join(PRODUCTS_DIR, `${p.id}.html`), page(p), "utf8");
}

// ---- sitemap ----
const urls = [`  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod><priority>1.0</priority></url>`];
for (const p of products) {
  urls.push(`  <url><loc>${SITE}/products/${p.id}.html</loc><lastmod>${today}</lastmod><priority>0.8</priority></url>`);
}
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
fs.writeFileSync(SITEMAP, sitemap, "utf8");

console.log(`products: ${products.length} | missing images: ${missingImg} | sitemap: ${products.length + 1} urls`);
