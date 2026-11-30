import { assets, articles, markets } from "./data.mjs";
import { dateAt, selectArticles, summarize, mean, toneOf, toneLabels, tones } from "./model.mjs";
import { mountChart } from "./chart.mjs";

const byId = id => document.getElementById(id);
const form = byId("filters");
const marketInput = byId("market");
const assetInput = byId("asset");
const periodInput = byId("period");
const toneInput = byId("tone");
const search = byId("search");
const newsList = byId("news-list");
const signalGroup = byId("signal-group");
const assetBySymbol = new Map(assets.map(asset => [asset.symbol, asset]));
const articleById = new Map(articles.map(article => [article.id, article]));

const signedNumber = new Intl.NumberFormat("es-CO", {
  maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero",
});
const formatter = new Intl.NumberFormat("es-CO");
const pct = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 1 });
const shortMonth = new Intl.DateTimeFormat("es-CO", { month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatScore = value => value === null ? "—" : signedNumber.format(value).replace("-", "−");
const formatDate = offset => {
  const date = dateAt(offset);
  return date.getUTCDate() + " " + shortMonth.format(date).replace(".", "");
};
const plural = (count, unit, units) => formatter.format(count) + " " + (count === 1 ? unit : units);
const normalize = value => value.toLocaleLowerCase("es-CO").normalize("NFD").replace(/\p{Diacritic}/gu, "");
const searchIndex = new Map(articles.map(item => [
  item.id, normalize([item.title, item.summary, item.asset.symbol, item.asset.name, item.asset.market].join(" ")),
]));

const renderChart = mountChart({
  canvas: byId("trend"), tooltip: byId("chart-tooltip"), empty: byId("chart-empty"), formatDate, formatScore,
});

const pageSize = 5;
let page = 1;
let filtered = [];
let groupBy = "asset";
let currentSummary;

function make(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function makeBadge(tone) {
  return make("span", toneLabels[tone], "tone-label " + tone);
}

function selectedFilters() {
  return {
    market: marketInput.value, asset: assetInput.value,
    period: Number(periodInput.value), tone: toneInput.value,
  };
}

function populateAssets(keep = "") {
  const market = marketInput.value;
  const available = assets.filter(asset => !market || asset.market === market);
  assetInput.replaceChildren(new Option("Todos los activos", ""), ...available.map(asset =>
    new Option(asset.symbol + " · " + asset.name, asset.symbol)
  ));
  if (available.some(asset => asset.symbol === keep)) assetInput.value = keep;
}

function renderMetrics(summary, previousIndex, filters) {
  const { index, signals, toneCounts, marketSignals } = summary;
  const metric = byId("metric-index");
  metric.textContent = formatScore(index);
  metric.className = "metric-value " + (index === null ? "neutral" : toneOf(index));

  const delta = byId("metric-delta");
  if (index === null || previousIndex === null) {
    delta.textContent = "Sin comparación disponible";
  } else {
    const movement = index - previousIndex;
    const direction = movement >= .05 ? "positive" : movement <= -.05 ? "negative" : "";
    delta.replaceChildren(make("span", formatScore(movement) + " pts", "delta " + direction), " vs. periodo anterior");
  }

  byId("metric-count").textContent = formatter.format(filtered.length);
  byId("metric-coverage").textContent = plural(marketSignals.length, "mercado", "mercados") + " · " + plural(signals.length, "activo", "activos");
  byId("metric-positive").textContent = filtered.length ? pct.format(toneCounts.positive / filtered.length) : "—";
  byId("metric-positive-count").textContent = filtered.length ? toneCounts.positive + " de " + plural(filtered.length, "noticia", "noticias") : "Sin noticias en el periodo";
  const positives = signals.filter(signal => signal.tone === "positive").length;
  const negatives = signals.filter(signal => signal.tone === "negative").length;
  byId("metric-signals").textContent = positives + negatives;
  byId("metric-signals-count").textContent = positives + " positivas · " + negatives + " negativas";

  byId("filter-status").textContent = [
    filters.market || "Todos los mercados", filters.asset || "Todos los activos",
    filters.period + " días", filters.tone ? "Tono " + toneLabels[filters.tone] : "Todos los tonos",
    plural(filtered.length, "noticia", "noticias"),
  ].join(". ");
}

function renderDistribution(toneCounts) {
  let start = 0;
  const stops = tones.map(tone => {
    const count = toneCounts[tone];
    const share = filtered.length ? count / filtered.length : 0;
    byId("distribution-" + tone).textContent = filtered.length ? pct.format(share) + " · " + count : "—";
    const end = start + share * 100;
    const stop = "var(--" + tone + ") " + start + "% " + end + "%";
    start = end;
    return stop;
  });
  byId("donut-count").textContent = filtered.length;
  byId("donut").style.background = filtered.length ? "conic-gradient(" + stops.join(", ") + ")" : "";
}

function renderSignals() {
  const byMarket = groupBy === "market";
  const signals = byMarket ? currentSummary.marketSignals : currentSummary.signals;
  byId("signals-heading").textContent = byMarket ? "Señales por mercado" : "Señales por activo";
  byId("signals-instruction").textContent = byMarket
    ? "Selecciona un mercado para filtrar el panel."
    : "Selecciona un activo para filtrar el panel.";
  byId("signal-dimension").textContent = byMarket ? "Mercado" : "Activo";
  for (const button of signalGroup.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.group === groupBy));
  }
  const body = byId("signal-rows");
  if (!signals.length) {
    const cell = make("td", "Sin señales para los filtros seleccionados.", "cell-empty");
    cell.colSpan = 4;
    const row = make("tr");
    row.append(cell);
    body.replaceChildren(row);
    return;
  }

  body.replaceChildren(...signals.map(({ key, score, count, tone }) => {
    const row = make("tr");
    const nameCell = make("td");
    const asset = assetBySymbol.get(key);
    const name = make("button", key, "asset-link");
    name.type = "button";
    name.dataset.signal = key;
    name.setAttribute("aria-label", "Filtrar por " + (asset ? asset.name + " (" + key + ")" : key));
    nameCell.append(name);
    if (asset) {
      name.title = asset.name;
      nameCell.append(make("span", asset.market, "asset-market"));
    }
    const toneCell = make("td");
    toneCell.append(makeBadge(tone));
    row.append(nameCell, make("td", formatScore(score), "numeric score " + toneOf(score)),
      make("td", formatter.format(count), "numeric"), toneCell);
    return row;
  }));
}

function renderSeries(series, filters) {
  renderChart(series);
  byId("chart-frequency").textContent = filters.period === 30 ? "Media cada 3 días" : "Media diaria";
  const scope = [filters.market || "Todos los mercados", filters.asset, filters.period + " días",
    filters.tone ? "Tono " + toneLabels[filters.tone].toLowerCase() : "Todos los tonos"];
  byId("series-scope").textContent = scope.filter(Boolean).join(" · ");
  byId("series-rows").replaceChildren(...series.map(({ oldest, newest, score, count }) => {
    const row = make("tr");
    const range = oldest === newest ? formatDate(newest) : formatDate(oldest) + " – " + formatDate(newest);
    row.append(make("td", range), make("td", formatScore(score), "numeric"), make("td", formatter.format(count), "numeric"));
    return row;
  }));
}

function renderNews() {
  const query = normalize(search.value.trim());
  const words = query.split(/\s+/).filter(Boolean);
  const matching = words.length ? filtered.filter(item =>
    words.every(word => searchIndex.get(item.id).includes(word))
  ) : filtered;
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  page = Math.min(page, pages);
  const start = (page - 1) * pageSize;

  byId("news-count").textContent = words.length
    ? plural(matching.length, "coincidencia", "coincidencias") + " de " + plural(filtered.length, "noticia filtrada", "noticias filtradas")
    : plural(filtered.length, "noticia", "noticias") + " · Más recientes primero";
  byId("close-search").hidden = !search.value;
  byId("news-pagination").hidden = pages === 1;
  byId("news-page").textContent = page + " de " + pages;
  byId("news-prev").disabled = page === 1;
  byId("news-next").disabled = page === pages;

  if (!matching.length) {
    newsList.replaceChildren(make("p", words.length ? "No hay noticias que coincidan con la búsqueda." : "No hay noticias para los filtros seleccionados.", "news-empty"));
    return;
  }

  newsList.replaceChildren(...matching.slice(start, start + pageSize).map(item => {
    const card = make("button", undefined, "news-card");
    card.type = "button";
    card.dataset.article = item.id;
    const meta = make("span", undefined, "news-meta");
    const date = make("time", formatDate(item.day));
    date.dateTime = dateAt(item.day).toISOString().slice(0, 10);
    meta.append(make("strong", item.asset.symbol), date, makeBadge(toneOf(item.score)));
    card.append(meta, make("span", item.title, "news-title"));
    return card;
  }));
}

function update() {
  const filters = selectedFilters();
  filtered = selectArticles(filters);
  currentSummary = summarize(filtered, filters.period);
  renderMetrics(currentSummary, mean(selectArticles(filters, filters.period)), filters);
  renderDistribution(currentSummary.toneCounts);
  renderSeries(currentSummary.series, filters);
  renderSignals();
  page = 1;
  renderNews();
}

function openArticle(item) {
  byId("article-heading").textContent = item.title;
  byId("article-meta").textContent = [item.asset.symbol, item.asset.market, longDate.format(dateAt(item.day))].join(" · ");
  byId("article-summary").textContent = item.summary;
  byId("article-tone").replaceChildren(makeBadge(toneOf(item.score)));
  byId("article-score").textContent = "Puntaje " + formatScore(item.score);
  byId("articulo").showModal();
}

function highlightNavigation() {
  const location = window.location.hash || "#panel";
  for (const link of document.querySelectorAll(".sidebar nav a")) {
    if (link.getAttribute("href") === location) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

marketInput.replaceChildren(new Option("Todos los mercados", ""), ...markets.map(market => new Option(market, market)));
populateAssets();
update();
highlightNavigation();

form.addEventListener("submit", event => event.preventDefault());
form.addEventListener("change", event => {
  if (event.target === marketInput) populateAssets(assetInput.value);
  update();
});
form.addEventListener("reset", event => {
  event.preventDefault();
  marketInput.value = "";
  populateAssets();
  periodInput.value = "14";
  toneInput.value = "";
  search.value = "";
  update();
});
signalGroup.addEventListener("click", event => {
  const group = event.target.closest("[data-group]")?.dataset.group;
  if (!group || group === groupBy) return;
  groupBy = group;
  renderSignals();
});
byId("signal-rows").addEventListener("click", event => {
  const key = event.target.closest("[data-signal]")?.dataset.signal;
  if (!key) return;
  const asset = assetBySymbol.get(key);
  marketInput.value = asset?.market ?? key;
  populateAssets(asset?.symbol);
  update();
  history.replaceState(null, "", "#panel");
  highlightNavigation();
  byId("panel").scrollIntoView({ block: "start" });
  (asset ? assetInput : marketInput).focus({ preventScroll: true });
});
search.addEventListener("input", () => {
  page = 1;
  renderNews();
});
byId("close-search").addEventListener("click", () => {
  search.value = "";
  page = 1;
  renderNews();
  search.focus();
});
byId("news-prev").addEventListener("click", () => {
  page--;
  renderNews();
  if (byId("news-prev").disabled) byId("news-next").focus();
});
byId("news-next").addEventListener("click", () => {
  page++;
  renderNews();
  if (byId("news-next").disabled) byId("news-prev").focus();
});
newsList.addEventListener("click", event => {
  const item = articleById.get(event.target.closest("[data-article]")?.dataset.article);
  if (item) openArticle(item);
});
for (const button of document.querySelectorAll("[data-open]")) {
  button.addEventListener("click", () => byId(button.dataset.open).showModal());
}
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
}
window.addEventListener("hashchange", highlightNavigation);
