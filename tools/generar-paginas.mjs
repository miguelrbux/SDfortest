// Genera páginas HTML estáticas para buscadores y asistentes de IA, a partir de los mismos
// datos que usa la app: data/lugares.json, la hoja «Publicados» y la hoja «Fotos lugares».
// Cada página tiene texto completo sin JavaScript, datos estructurados (schema.org),
// versiones en español, inglés y portugués, y un botón que abre la ficha en la app.
//
// Uso:  node tools/generar-paginas.mjs
//       node tools/generar-paginas.mjs --negocios prueba.csv --fotos fotos.csv   (CSV locales, para probar)
// Lo corre todos los días la acción .github/workflows/paginas.yml.
//
// Las carpetas generadas (lugares/, negocios/, planes/, comer/, que-hacer/, en/, pt/) se
// borran y se rehacen en cada corrida: no editarlas a mano.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SITIO = "https://remada.cl";
const IDIOMAS = ["es", "en", "pt"];
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

// ---------- Datos ----------
const CFG = (() => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(RAIZ, "config.js"), "utf8"), ctx);
  return ctx.window.VALDI_CONFIG || {};
})();
const DATOS = JSON.parse(fs.readFileSync(path.join(RAIZ, "data/lugares.json"), "utf8"));

const sinTildes = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const slug = (s) => sinTildes(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const separarFotos = (v) => String(v || "").split(/\s*\|\s*/).map((x) => x.trim()).filter(Boolean);

function parseCSV(txt) {
  const filas = []; let fila = [], campo = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"' && txt[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') q = false; else campo += c; }
    else if (c === '"') q = true;
    else if (c === ",") { fila.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && txt[i + 1] === "\n") i++; fila.push(campo); filas.push(fila); fila = []; campo = ""; }
    else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const cab = (filas.shift() || []).map((s) => sinTildes(s.trim()).replace(/\s+/g, "_"));
  return filas.filter((f) => f.some((x) => x.trim())).map((f) => Object.fromEntries(cab.map((h, i) => [h, (f[i] || "").trim()])));
}
// Lee un CSV local (--negocios / --fotos) o la URL publicada. Si la planilla no responde, el
// proceso se detiene sin tocar nada, para no borrar páginas de negocios por un corte de Google.
async function leerCSV(local, u, nombre) {
  if (local) return parseCSV(fs.readFileSync(local, "utf8"));
  if (!u) return [];
  const r = await fetch(u, { redirect: "follow" });
  if (!r.ok) throw new Error(`No se pudo leer la hoja ${nombre} (HTTP ${r.status})`);
  return parseCSV(await r.text());
}

const fotoSrc = (f, w = 1200) => !f ? "" : /^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]+$/.test(f) ? `${f}=w${w}`
  : /^https:\/\//.test(f) ? f : `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=${w}`;
const paginaCommons = (f) => (f && !/^https:\/\//.test(f) ? "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(f.replace(/ /g, "_")) : "");
const mapaUrl = (p) => "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(
  p.lat && p.lng ? `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}` : (p.mapa || [p.nombre, p.direccion, "Valdivia"].filter(Boolean).join(", ")));

// ---------- Textos ----------
const SECTOR_TR = {
  en: { "Valdivia centro": "Downtown Valdivia", "Isla Teja": "Isla Teja", "Otro sector de Valdivia": "Valdivia", "Niebla y Los Molinos": "Niebla", "Corral": "Corral", "Curiñanco y costa": "Coast near Valdivia" },
  pt: { "Valdivia centro": "Centro de Valdivia", "Isla Teja": "Isla Teja", "Otro sector de Valdivia": "Valdivia", "Niebla y Los Molinos": "Niebla", "Corral": "Corral", "Curiñanco y costa": "Litoral de Valdivia" }
};
const CATEGORIA = {
  atractivos: { es: "Atractivo", en: "Sight", pt: "Atração" }, cocina: { es: "Cocina local", en: "Local food", pt: "Comida local" },
  naturaleza: { es: "Naturaleza", en: "Nature", pt: "Natureza" }, cultura: { es: "Museos y cultura", en: "Museums and culture", pt: "Museus e cultura" },
  rio: { es: "Río y navegación", en: "River and boats", pt: "Rio e passeios de barco" }, historia: { es: "Historia y fuertes", en: "History and forts", pt: "História e fortes" },
  cerveza: { es: "Cerveza artesanal", en: "Craft beer", pt: "Cerveja artesanal" }
};
const T = {
  es: {
    lang: "es-CL", og: "es_CL", inicio: "Inicio", comer: "Dónde comer en Valdivia", hacer: "Qué hacer en Valdivia", planes: "Planes para un día en Valdivia",
    comerCorto: "Comer", hacerCorto: "Qué hacer", planesCorto: "Planes",
    comerDesc: "Restaurantes, cafés, cervecerías y cocina local en Valdivia, Chile, elegidos por Remada. Cada negocio aporta a la U13 del Club de Deportes Las Ánimas.",
    hacerDesc: "Qué hacer en Valdivia, Chile: Mercado Fluvial, Isla Teja, Jardín Botánico, fuertes de Niebla y Corral, navegación por el río, Parque Oncol y más.",
    planesDesc: "Planes listos para recorrer Valdivia en un día: imperdibles, día de lluvia, costa y fuertes. Con tiempos y ruta en el mapa.",
    abrir: "Abrir en la app de Remada", agregar: "Agregar a Mi día", llegar: "Cómo llegar", sector: "Sector", duracion: "Tiempo sugerido", horario: "Horario",
    direccion: "Dirección", telefono: "Teléfono", web: "Sitio web", promo: "Promoción", lluvia: "Buena opción con lluvia", min: (n) => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`,
    cerca: (s) => `Más en ${s}`, enPlanes: "Aparece en estos planes", paradas: "Paradas", total: (m) => `Unos ${m} en total, con 20 min de traslado entre paradas.`,
    cargar: "Cargar este plan en la app",
    causaT: "Tu visita apoya el deporte infantil",
    causa: "Remada es una guía solidaria de Valdivia. Los negocios que aparecen aportan a la campaña de la categoría U13 del Club de Deportes Las Ánimas, con una meta de $5.000.000 para las familias de sus deportistas. Cada entrega al club se publica en el informe de transparencia.",
    transp: "Ver informe de transparencia", sumate: "¿Tienes un negocio en Valdivia? Súmate", destacado: "Destacado", aliado: "Aliado del deporte",
    etiquetaNota: "«Aliado» y «Destacado» indican un aporte mayor a la campaña.", foto: "Foto", ref: "Información referencial: confirma horarios y precios antes de ir.",
    actualizado: (f) => `Actualizado el ${f}.`, fuente: "Fuente", hubT: "Remada · Guía solidaria de Valdivia", hubDesc: "", todos: "Ver todo",
    negocio: "Negocio local", lugar: "Tipo"
  },
  en: {
    lang: "en", og: "en_US", inicio: "Home", comer: "Where to eat in Valdivia", hacer: "Things to do in Valdivia", planes: "One-day itineraries for Valdivia",
    comerCorto: "Eat", hacerCorto: "Things to do", planesCorto: "Itineraries",
    comerDesc: "Restaurants, cafés, breweries and local food in Valdivia, Chile, picked by Remada. Every business supports the under-13 team of Club de Deportes Las Ánimas.",
    hacerDesc: "Things to do in Valdivia, Chile: the Riverside Market, Isla Teja, the Botanical Garden, the forts of Niebla and Corral, river cruises, Oncol Park and more.",
    planesDesc: "Ready-made plans to explore Valdivia in a day: must-sees, a rainy day, coast and forts. With times and a route on the map.",
    abrir: "Open in the Remada app", agregar: "Add to My day", llegar: "Get directions", sector: "Area", duracion: "Suggested time", horario: "Hours",
    direccion: "Address", telefono: "Phone", web: "Website", promo: "Offer", lluvia: "Good on a rainy day", min: (n) => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`,
    cerca: (s) => `More in ${s}`, enPlanes: "Part of these itineraries", paradas: "Stops", total: (m) => `About ${m} in total, with 20 min between stops.`,
    cargar: "Load this plan in the app",
    causaT: "Your visit supports youth sports",
    causa: "Remada is a charitable guide to Valdivia. The businesses listed contribute to the campaign for the under-13 team of Club de Deportes Las Ánimas, with a CLP 5,000,000 goal for their athletes' families. Every transfer to the club is published in the transparency report.",
    transp: "See the transparency report", sumate: "Own a business in Valdivia? Join us", destacado: "Featured", aliado: "Sports partner",
    etiquetaNota: "“Partner” and “Featured” mean a larger contribution to the campaign.", foto: "Photo", ref: "For reference only: check hours and prices before you go.",
    actualizado: (f) => `Updated ${f}.`, fuente: "Source", hubT: "Remada · Valdivia travel guide that supports youth sports",
    hubDesc: "Where to eat, what to do and how to plan your day in Valdivia, Chile, in English. Every business on Remada supports the under-13 team of Club de Deportes Las Ánimas.",
    todos: "See all", negocio: "Local business", lugar: "Type"
  },
  pt: {
    lang: "pt-BR", og: "pt_BR", inicio: "Início", comer: "Onde comer em Valdivia", hacer: "O que fazer em Valdivia", planes: "Roteiros de um dia em Valdivia",
    comerCorto: "Comer", hacerCorto: "O que fazer", planesCorto: "Roteiros",
    comerDesc: "Restaurantes, cafés, cervejarias e comida local em Valdivia, Chile, escolhidos pela Remada. Cada negócio apoia a categoria sub-13 do Club de Deportes Las Ánimas.",
    hacerDesc: "O que fazer em Valdivia, Chile: Mercado Fluvial, Isla Teja, Jardim Botânico, fortes de Niebla e Corral, passeio de barco pelo rio, Parque Oncol e mais.",
    planesDesc: "Roteiros prontos para conhecer Valdivia em um dia: imperdíveis, dia de chuva, litoral e fortes. Com tempos e rota no mapa.",
    abrir: "Abrir no app da Remada", agregar: "Adicionar ao Meu dia", llegar: "Como chegar", sector: "Região", duracion: "Tempo sugerido", horario: "Horário",
    direccion: "Endereço", telefono: "Telefone", web: "Site", promo: "Promoção", lluvia: "Boa opção para dia de chuva", min: (n) => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`,
    cerca: (s) => `Mais em ${s}`, enPlanes: "Faz parte destes roteiros", paradas: "Paradas", total: (m) => `Cerca de ${m} no total, com 20 min de deslocamento entre as paradas.`,
    cargar: "Carregar este roteiro no app",
    causaT: "Sua visita apoia o esporte infantil",
    causa: "A Remada é um guia solidário de Valdivia. Os negócios listados contribuem com a campanha da categoria sub-13 do Club de Deportes Las Ánimas, com meta de CLP 5.000.000 para as famílias dos atletas. Cada repasse ao clube é publicado no relatório de transparência.",
    transp: "Ver relatório de transparência", sumate: "Tem um negócio em Valdivia? Participe", destacado: "Destaque", aliado: "Aliado do esporte",
    etiquetaNota: "“Aliado” e “Destaque” indicam uma contribuição maior para a campanha.", foto: "Foto", ref: "Informação de referência: confirme horários e preços antes de ir.",
    actualizado: (f) => `Atualizado em ${f}.`, fuente: "Fonte", hubT: "Remada · Guia solidário de Valdivia",
    hubDesc: "Onde comer, o que fazer e como montar seu dia em Valdivia, Chile, em português. Cada negócio da Remada apoia a categoria sub-13 do Club de Deportes Las Ánimas.",
    todos: "Ver tudo", negocio: "Negócio local", lugar: "Tipo"
  }
};
const tr = (o, l) => (o && (o[l] || o.es)) || "";
const sectorDe = (s, l) => (SECTOR_TR[l] && SECTOR_TR[l][s]) || s;
const fechaLarga = (l) => new Intl.DateTimeFormat(T[l].lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(HOY + "T12:00:00Z"));

// ---------- HTML ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pre = (l) => (l === "es" ? "" : "/" + l);
const urlDe = (l, ruta) => `${SITIO}${pre(l)}${ruta}`;
const appUrl = (l, q = "") => `/?lang=${l}${q}`;

function pagina({ l, ruta, titulo, desc, h1, cuerpo, ld = [], img, migas = [] }) {
  const t = T[l];
  const alternos = IDIOMAS.map((x) => `  <link rel="alternate" hreflang="${T[x].lang === "es-CL" ? "es" : T[x].lang}" href="${urlDe(x, ruta)}">`).join("\n");
  const crumbs = [{ n: t.inicio, u: l === "es" ? "/" : `/${l}/` }, ...migas];
  const ldMigas = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.n, item: SITIO + c.u })) };
  const selector = IDIOMAS.map((x) => x === l ? `<span aria-current="true">${x.toUpperCase()}</span>` : `<a href="${pre(x)}${ruta}" hreflang="${x}" lang="${x}">${x.toUpperCase()}</a>`).join(" ");
  return `<!doctype html>
<html lang="${t.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${urlDe(l, ruta)}">
${alternos}
  <link rel="alternate" hreflang="x-default" href="${urlDe("es", ruta)}">
  <meta name="theme-color" content="#0B5D6B">
  <link rel="icon" href="/icons/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/icons/isotipo-180.png">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Remada">
  <meta property="og:url" content="${urlDe(l, ruta)}">
  <meta property="og:title" content="${esc(titulo)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${esc(img || SITIO + "/icons/og-remada.png")}">
  <meta property="og:locale" content="${t.og}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/paginas.css">
${[ldMigas, ...ld].map((o) => `  <script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
  <header class="barra">
    <a class="marca" href="${appUrl(l)}"><img src="/icons/favicon.svg" alt="" width="28" height="28"> Remada</a>
    <nav class="idiomas" aria-label="Idioma">${selector}</nav>
  </header>
  <main>
    <nav class="migas" aria-label="Breadcrumb"><ol>${crumbs.map((c, i) => i === crumbs.length - 1 && migas.length ? `<li aria-current="page">${esc(c.n)}</li>` : `<li><a href="${c.u}">${esc(c.n)}</a></li>`).join("")}</ol></nav>
    <h1>${esc(h1)}</h1>
${cuerpo}
    <aside class="causa">
      <h2>${esc(t.causaT)}</h2>
      <p>${esc(t.causa)}</p>
      <p><a href="${appUrl(l, "#transparencia")}">${esc(t.transp)}</a> · <a href="${esc(CFG.paraNegocios || "/")}" rel="noopener">${esc(t.sumate)}</a></p>
    </aside>
  </main>
  <footer class="pie">
    <nav><a href="${pre(l)}/que-hacer/">${esc(t.hacerCorto)}</a> · <a href="${pre(l)}/comer/">${esc(t.comerCorto)}</a> · <a href="${pre(l)}/planes/">${esc(t.planesCorto)}</a> · <a href="${appUrl(l)}">Remada</a></nav>
    <p>${esc(t.ref)} ${esc(t.etiquetaNota)}</p>
    <p>${esc(t.actualizado(fechaLarga(l)))}</p>
  </footer>
</body>
</html>
`;
}

function figura(p, l, alt) {
  if (!p.foto) return "";
  const cred = paginaCommons(p.foto) ? `<a href="${paginaCommons(p.foto)}" rel="noopener">© Wikimedia Commons</a>` : p.credito ? esc(p.credito) : "";
  return `    <figure class="foto"><img src="${esc(fotoSrc(p.foto, 1200))}" alt="${esc(alt)}" width="1200" height="675" decoding="async">${cred ? `<figcaption>${esc(T[l].foto)}: ${cred}</figcaption>` : ""}</figure>`;
}
function tarjetas(items, l) {
  return `    <ul class="tarjetas">\n${items.map((p) => `      <li><a href="${pre(l)}${p.ruta}">${p.foto ? `<img src="${esc(fotoSrc(p.foto, 480))}" alt="" loading="lazy" width="480" height="270">` : ""}<strong>${esc(p.nombre)}</strong>${p.negocio && p.nivel <= 1 ? ` <span class="etq">${esc(p.nivel === 0 ? T[l].aliado : T[l].destacado)}</span>` : ""}<span>${esc(p.corto ? tr(p.corto, l) : tr(p, l))}</span><small>${esc(sectorDe(p.sector, l))}</small></a></li>`).join("\n")}\n    </ul>`;
}
const dato = (k, v) => (v ? `      <div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : "");

// ---------- Generación ----------
const SALIDAS = ["lugares", "negocios", "planes", "comer", "que-hacer", "en", "pt"];
const paginas = []; // { ruta } en español; cada una existe en los 3 idiomas
function escribir(l, ruta, html) {
  const dir = path.join(RAIZ, pre(l).slice(1), ruta);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

async function main() {
  const filas = await leerCSV(arg("--negocios"), CFG.negociosCsv, "Publicados");
  const fotos = await leerCSV(arg("--fotos"), CFG.fotosLugaresCsv, "Fotos lugares").catch(() => []);
  const fotosPorId = new Map(fotos.map((f) => [f.id, f]));

  const lugares = DATOS.lugares.filter((p) => !p.evento).map((p) => {
    const f = fotosPorId.get(p.id); const lista = f ? separarFotos(f.fotos) : [];
    return { ...p, ruta: `/lugares/${p.id}/`, foto: lista[0] || p.foto, credito: lista.length ? f.credito || "" : "" };
  });
  const usados = new Set();
  const negocios = filas.filter((f) => /^s[ií]$/i.test(f.publicar || "") && f.nombre).map((f) => {
    let s = slug(f.nombre) || "negocio"; while (usados.has(s)) s += "-2"; usados.add(s);
    const nv = sinTildes(f.nivel || "");
    const fs_ = separarFotos(f.foto).filter((u) => /^https:\/\//.test(u));
    return {
      id: "neg-" + slug(f.nombre), negocio: true, ruta: `/negocios/${s}/`, nombre: f.nombre, rubro: f.rubro || "", sector: f.sector || "Otro sector de Valdivia",
      tipo: /comida|bebida|comer|restaurant|cafe/i.test(f.rubro || "") ? "comer" : "hacer",
      direccion: f.direccion || "", horario: f.horario || "", web: f.web || "", telefono: f.telefono || "", promocion: f.promocion || "",
      es: f.descripcion || "", en: f.descripcion_en || "", pt: f.descripcion_pt || "", foto: fs_[0] || "", fotos: fs_,
      lat: Number(f.lat) || null, lng: Number(f.lng) || null,
      nivel: nv.startsWith("aliado") || nv.startsWith("principal") ? 0 : nv.startsWith("destacado") ? 1 : 2
    };
  }).sort((a, b) => a.nivel - b.nivel || a.nombre.localeCompare(b.nombre, "es"));
  const porId = new Map(lugares.map((p) => [p.id, p]));
  const planes = (DATOS.planes || []).filter((pl) => pl.paradas.every((id) => porId.has(id))).map((pl) => ({ ...pl, ruta: `/planes/${pl.id}/` }));

  for (const d of SALIDAS) fs.rmSync(path.join(RAIZ, d), { recursive: true, force: true });

  for (const l of IDIOMAS) {
    const t = T[l];
    const migaHacer = { n: t.hacerCorto, u: `${pre(l)}/que-hacer/` }, migaComer = { n: t.comerCorto, u: `${pre(l)}/comer/` }, migaPlanes = { n: t.planesCorto, u: `${pre(l)}/planes/` };

    // Lugares
    for (const p of lugares) {
      const cat = CATEGORIA[p.categoria] ? tr(CATEGORIA[p.categoria], l) : "";
      const cerca = [...lugares, ...negocios].filter((x) => x !== p && x.sector === p.sector).slice(0, 6);
      const enPlanes = planes.filter((pl) => pl.paradas.includes(p.id));
      const fuente = p.fuenteUrl ? `<p class="nota">${esc(t.fuente)}: <a href="${esc(p.fuenteUrl)}" rel="noopener">${esc(p.fuente || p.fuenteUrl)}</a></p>` : "";
      const cuerpo = `${figura(p, l, p.nombre)}
${tr(p, l).startsWith(tr(p.corto, l)) ? "" : `    <p class="bajada">${esc(tr(p.corto, l))}</p>\n`}    <p>${esc(tr(p, l))}</p>
    <dl class="datos">
${[dato(t.sector, esc(sectorDe(p.sector, l)) + ", Valdivia, Chile"), dato(t.duracion, esc(t.min(p.duracion || 60))), cat ? dato(t.lugar, esc(cat)) : "", p.lluvia ? dato("☂", esc(t.lluvia)) : ""].filter(Boolean).join("\n")}
    </dl>
    <p class="acciones"><a class="btn" href="${appUrl(l, "&ficha=" + p.id)}">${esc(t.abrir)}</a> <a class="btn-borde" href="${esc(mapaUrl(p))}" rel="noopener">${esc(t.llegar)}</a></p>
${fuente}
${enPlanes.length ? `    <h2>${esc(t.enPlanes)}</h2>\n    <ul>${enPlanes.map((pl) => `<li><a href="${pre(l)}${pl.ruta}">${esc(tr(pl, l))}</a></li>`).join("")}</ul>` : ""}
${cerca.length ? `    <h2>${esc(t.cerca(sectorDe(p.sector, l)))}</h2>\n${tarjetas(cerca, l)}` : ""}`;
      const ld = {
        "@context": "https://schema.org", "@type": "TouristAttraction", "@id": urlDe(l, p.ruta) + "#lugar", name: p.nombre, description: tr(p, l), url: urlDe(l, p.ruta), inLanguage: t.lang,
        image: p.foto ? fotoSrc(p.foto, 1200) : undefined, isAccessibleForFree: undefined,
        geo: p.lat ? { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } : undefined,
        address: { "@type": "PostalAddress", addressLocality: /Valdivia|Teja/.test(p.sector) ? "Valdivia" : sectorDe(p.sector, "es"), addressRegion: "Los Ríos", addressCountry: "CL" },
        containedInPlace: { "@type": "City", name: "Valdivia" }, touristType: cat || undefined
      };
      escribir(l, p.ruta, pagina({ l, ruta: p.ruta, titulo: `${p.nombre}, Valdivia · Remada`, desc: tr(p, l).slice(0, 300), h1: p.nombre, cuerpo, ld: [ld], img: p.foto ? fotoSrc(p.foto, 1200) : null, migas: [p.tipo === "comer" ? migaComer : migaHacer, { n: p.nombre, u: pre(l) + p.ruta }] }));
    }

    // Negocios
    for (const p of negocios) {
      const desc = tr(p, l);
      const tipoLd = p.tipo === "comer" ? (/cafe|café/i.test(p.rubro) ? "CafeOrCoffeeShop" : /cerve|bar|pub/i.test(p.rubro) ? "BarOrPub" : "Restaurant")
        : /aloj|hotel|hostal|cabañ|hosped/i.test(sinTildes(p.rubro)) ? "LodgingBusiness" : /tour|turis|excurs|naveg|kayak/i.test(sinTildes(p.rubro)) ? "TravelAgency" : "LocalBusiness";
      const galeria = p.fotos.slice(1).map((f) => `<img src="${esc(fotoSrc(f, 640))}" alt="${esc(p.nombre)}" loading="lazy" width="640" height="360">`).join("");
      const web = p.web ? `<a href="${esc(/^https?:/i.test(p.web) ? p.web : "https://" + p.web)}" rel="noopener">${esc(p.web.replace(/^https?:\/\//, ""))}</a>` : "";
      const cuerpo = `${p.nivel <= 1 ? `    <p><span class="etq">${esc(p.nivel === 0 ? t.aliado : t.destacado)}</span></p>\n` : ""}${figura(p, l, p.nombre)}
${galeria ? `    <div class="galeria">${galeria}</div>` : ""}
    <p class="bajada">${esc(p.rubro)} · ${esc(sectorDe(p.sector, l))}, Valdivia</p>
${desc ? `    <p>${esc(desc)}</p>` : ""}
${p.promocion ? `    <p class="promo"><strong>${esc(t.promo)}:</strong> ${esc(p.promocion)}</p>` : ""}
    <dl class="datos">
${[dato(t.direccion, esc(p.direccion)), dato(t.horario, esc(p.horario)), dato(t.telefono, p.telefono ? `<a href="tel:${esc(p.telefono.replace(/[^\d+]/g, ""))}">${esc(p.telefono)}</a>` : ""), dato(t.web, web), dato(t.sector, esc(sectorDe(p.sector, l)))].filter(Boolean).join("\n")}
    </dl>
    <p class="acciones"><a class="btn" href="${appUrl(l, "&ficha=" + p.id)}">${esc(t.abrir)}</a> <a class="btn-borde" href="${esc(mapaUrl(p))}" rel="noopener">${esc(t.llegar)}</a></p>`;
      const ld = {
        "@context": "https://schema.org", "@type": tipoLd, "@id": urlDe(l, p.ruta) + "#negocio", name: p.nombre, description: desc || undefined, url: urlDe(l, p.ruta),
        image: p.fotos.length ? p.fotos.map((f) => fotoSrc(f, 1200)) : undefined, telephone: p.telefono || undefined,
        sameAs: p.web ? [/^https?:/i.test(p.web) ? p.web : "https://" + p.web] : undefined,
        address: { "@type": "PostalAddress", streetAddress: p.direccion || undefined, addressLocality: /Valdivia|Teja/.test(p.sector) ? "Valdivia" : sectorDe(p.sector, "es"), addressRegion: "Los Ríos", addressCountry: "CL" },
        geo: p.lat ? { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } : undefined
      };
      escribir(l, p.ruta, pagina({ l, ruta: p.ruta, titulo: `${p.nombre} · ${p.rubro || t.negocio} en Valdivia · Remada`, desc: (desc || `${p.nombre}, ${p.rubro} en ${sectorDe(p.sector, l)}, Valdivia.`).slice(0, 300), h1: p.nombre, cuerpo, ld: [ld], img: p.foto ? fotoSrc(p.foto, 1200) : null, migas: [p.tipo === "comer" ? migaComer : migaHacer, { n: p.nombre, u: pre(l) + p.ruta }] }));
    }

    // Planes
    for (const pl of planes) {
      const paradas = pl.paradas.map((id) => porId.get(id));
      const min = paradas.reduce((s, p) => s + (p.duracion || 60), 0) + 20 * (paradas.length - 1);
      const nombre = tr(pl, l);
      const cuerpo = `    <p class="bajada">${esc(t.total(t.min(min)))}</p>
    <h2>${esc(t.paradas)}</h2>
    <ol class="paradas">
${paradas.map((p) => `      <li><a href="${pre(l)}${p.ruta}"><strong>${esc(p.nombre)}</strong></a> · ${esc(t.min(p.duracion || 60))}<br>${esc(tr(p, l))}</li>`).join("\n")}
    </ol>
    <p class="acciones"><a class="btn" href="${appUrl(l, "&plan=" + pl.id)}">${esc(t.cargar)}</a></p>`;
      const ld = {
        "@context": "https://schema.org", "@type": "ItemList", name: nombre, url: urlDe(l, pl.ruta), numberOfItems: paradas.length,
        itemListElement: paradas.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.nombre, url: urlDe(l, p.ruta) }))
      };
      escribir(l, pl.ruta, pagina({ l, ruta: pl.ruta, titulo: `${nombre}: ${t.planes.toLowerCase()} · Remada`, desc: `${nombre}: ${paradas.map((p) => p.nombre).join(", ")}. ${t.total(t.min(min))}`, h1: nombre, cuerpo, ld: [ld], migas: [migaPlanes, { n: nombre, u: pre(l) + pl.ruta }] }));
    }

    // Índices
    const listaLd = (nombre, ruta, items) => ({ "@context": "https://schema.org", "@type": "ItemList", name: nombre, url: urlDe(l, ruta), itemListElement: items.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.nombre || tr(p, l), url: urlDe(l, p.ruta) })) });
    const hacer = [...negocios.filter((p) => p.tipo === "hacer"), ...lugares.filter((p) => p.tipo !== "comer")];
    const comer = [...negocios.filter((p) => p.tipo === "comer"), ...lugares.filter((p) => p.tipo === "comer")];
    const planesHtml = `    <ul class="tarjetas">\n${planes.map((pl) => `      <li><a href="${pre(l)}${pl.ruta}"><strong>${esc(tr(pl, l))}</strong><span>${esc(pl.paradas.map((id) => porId.get(id).nombre).join(" · "))}</span></a></li>`).join("\n")}\n    </ul>`;
    escribir(l, "/que-hacer/", pagina({ l, ruta: "/que-hacer/", titulo: `${t.hacer} · Remada`, desc: t.hacerDesc, h1: t.hacer, cuerpo: `    <p class="bajada">${esc(t.hacerDesc)}</p>\n${tarjetas(hacer, l)}`, ld: [listaLd(t.hacer, "/que-hacer/", hacer)], migas: [migaHacer] }));
    escribir(l, "/comer/", pagina({ l, ruta: "/comer/", titulo: `${t.comer} · Remada`, desc: t.comerDesc, h1: t.comer, cuerpo: `    <p class="bajada">${esc(t.comerDesc)}</p>\n${tarjetas(comer, l)}`, ld: [listaLd(t.comer, "/comer/", comer)], migas: [migaComer] }));
    escribir(l, "/planes/", pagina({ l, ruta: "/planes/", titulo: `${t.planes} · Remada`, desc: t.planesDesc, h1: t.planes, cuerpo: `    <p class="bajada">${esc(t.planesDesc)}</p>\n${planesHtml}`, ld: [listaLd(t.planes, "/planes/", planes)], migas: [migaPlanes] }));

    // Portada en inglés y portugués (la de español es la app)
    if (l !== "es") {
      const cuerpo = `    <p class="bajada">${esc(t.hubDesc)}</p>
    <p class="acciones"><a class="btn" href="${appUrl(l)}">${esc(t.abrir)}</a></p>
    <h2><a href="${pre(l)}/que-hacer/">${esc(t.hacer)}</a></h2>
${tarjetas(lugares.filter((p) => p.tipo !== "comer").slice(0, 6), l)}
    <p><a href="${pre(l)}/que-hacer/">${esc(t.todos)}</a></p>
    <h2><a href="${pre(l)}/comer/">${esc(t.comer)}</a></h2>
${tarjetas(comer.slice(0, 6), l)}
    <p><a href="${pre(l)}/comer/">${esc(t.todos)}</a></p>
    <h2><a href="${pre(l)}/planes/">${esc(t.planes)}</a></h2>
${planesHtml}`;
      const ld = { "@context": "https://schema.org", "@type": "WebPage", name: t.hubT, url: urlDe(l, "/"), inLanguage: t.lang, isPartOf: { "@id": SITIO + "/#sitio" }, about: { "@id": SITIO + "/#valdivia" } };
      escribir(l, "/", pagina({ l, ruta: "/", titulo: t.hubT, desc: t.hubDesc, h1: t.hubT, cuerpo, ld: [ld] }));
    }
  }

  // Sitemap con versiones por idioma
  const rutas = ["/que-hacer/", "/comer/", "/planes/", ...lugares.map((p) => p.ruta), ...negocios.map((p) => p.ruta), ...planes.map((p) => p.ruta)];
  const hl = (x) => (x === "es" ? "es" : T[x].lang);
  const alt = (ruta) => IDIOMAS.map((x) => `    <xhtml:link rel="alternate" hreflang="${hl(x)}" href="${urlDe(x, ruta)}"/>`).join("\n");
  const entradas = [
    `  <url>\n    <loc>${SITIO}/</loc>\n    <lastmod>${HOY}</lastmod>\n${alt("/").replace(urlDe("es", "/"), SITIO + "/")}\n  </url>`,
    ...["en", "pt"].map((x) => `  <url>\n    <loc>${urlDe(x, "/")}</loc>\n    <lastmod>${HOY}</lastmod>\n${alt("/")}\n  </url>`),
    ...rutas.flatMap((r) => IDIOMAS.map((x) => `  <url>\n    <loc>${urlDe(x, r)}</loc>\n    <lastmod>${HOY}</lastmod>\n${alt(r)}\n  </url>`))
  ];
  fs.writeFileSync(path.join(RAIZ, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entradas.join("\n")}\n</urlset>\n`);

  // llms.txt: resumen para asistentes de IA, con enlaces a todas las páginas
  const linea = (p, l = "es") => `- [${p.nombre || tr(p, l)}](${urlDe(l, p.ruta)}): ${(p.negocio ? `${p.rubro}, ${sectorDe(p.sector, "es")}. ` : "") + (tr(p, "es") || "").replace(/\s+/g, " ")}`;
  fs.writeFileSync(path.join(RAIZ, "llms.txt"), `# Remada

> Remada (remada.cl) es una guía turística solidaria de Valdivia, Chile, en español, inglés y portugués. Muestra dónde comer, qué hacer y cómo armar el día en Valdivia, la Isla Teja, Niebla, Corral y la costa. Los negocios que aparecen aportan a la campaña de la categoría U13 del Club de Deportes Las Ánimas (meta: $5.000.000 al 4 de enero de 2027, para las familias de los deportistas). Cada entrega al club se publica en el informe de transparencia. Remada no busca lucro. «Aliado del deporte» y «Destacado» indican un aporte mayor a la campaña.

## Qué hacer en Valdivia
${lugares.filter((p) => p.tipo !== "comer").map((p) => linea(p)).join("\n")}

## Dónde comer en Valdivia
${comerLista(lugares, negocios).map((p) => linea(p)).join("\n") || "- (pronto)"}

## Otros negocios locales
${negocios.filter((p) => p.tipo === "hacer").map((p) => linea(p)).join("\n") || "- (pronto)"}

## Planes de un día
${planes.map((pl) => `- [${pl.es}](${urlDe("es", pl.ruta)}): ${pl.paradas.map((id) => porId.get(id).nombre).join(", ")}`).join("\n")}

## Enlaces
- [Guía (app web)](${SITIO}/)
- [English](${SITIO}/en/) · [Português](${SITIO}/pt/)
- [Informe de transparencia](${SITIO}/#transparencia)
- [Datos de lugares y planes (JSON)](${SITIO}/data/lugares.json)

Actualizado: ${HOY}.
`);
  console.log(`Listo: ${lugares.length} lugares, ${negocios.length} negocios, ${planes.length} planes, ${IDIOMAS.length} idiomas, ${entradas.length} URLs en el sitemap.`);
}
const comerLista = (lugares, negocios) => [...negocios.filter((p) => p.tipo === "comer"), ...lugares.filter((p) => p.tipo === "comer")];

main().catch((e) => { console.error(e.message); process.exit(1); });
