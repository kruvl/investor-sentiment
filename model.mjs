import { articles, cutoff } from "./data.mjs";

export const toneLabels = {
  positive: "Positiva", neutral: "Neutral", negative: "Negativa", insufficient: "Muestra insuficiente",
};
export const tones = ["positive", "neutral", "negative"];
export const minimumArticles = 3;
const scoreThreshold = 20;
const origin = Date.parse(cutoff + "T00:00:00Z");
const dayMilliseconds = 86_400_000;

export function dateAt(offset) {
  return new Date(origin - offset * dayMilliseconds);
}

export function toneOf(score) {
  if (score >= scoreThreshold) return "positive";
  if (score <= -scoreThreshold) return "negative";
  return "neutral";
}

export function mean(items) {
  return items.length ? items.reduce((sum, item) => sum + item.score, 0) / items.length : null;
}

function groupItem(groups, key, item) {
  const group = groups.get(key) ?? [];
  group.push(item);
  groups.set(key, group);
}

function rankSignals(groups) {
  return Array.from(groups, ([key, group]) => {
    const score = mean(group);
    return {
      key,
      count: group.length,
      score,
      tone: group.length >= minimumArticles ? toneOf(score) : "insufficient",
    };
  }).sort((a, b) => b.count - a.count || Math.abs(b.score) - Math.abs(a.score) || a.key.localeCompare(b.key, "es"));
}

export function summarize(items, period) {
  const bucketSize = period === 30 ? 3 : 1;
  const buckets = Array.from({ length: period / bucketSize }, (_, index) => {
    const oldest = period - 1 - index * bucketSize;
    return { oldest, newest: oldest - bucketSize + 1, items: [] };
  });
  const byAsset = new Map();
  const byMarket = new Map();
  const toneCounts = { positive: 0, neutral: 0, negative: 0 };

  for (const item of items) {
    toneCounts[toneOf(item.score)]++;
    groupItem(byAsset, item.asset.symbol, item);
    groupItem(byMarket, item.asset.market, item);
    buckets[Math.floor((period - 1 - item.day) / bucketSize)].items.push(item);
  }

  return {
    index: mean(items),
    toneCounts,
    signals: rankSignals(byAsset),
    marketSignals: rankSignals(byMarket),
    series: buckets.map(({ oldest, newest, items }) => ({ oldest, newest, count: items.length, score: mean(items) })),
  };
}

export function selectArticles(filters, start = 0) {
  return articles.filter(item =>
    item.day >= start && item.day < start + filters.period &&
    (!filters.market || item.asset.market === filters.market) &&
    (!filters.asset || item.asset.symbol === filters.asset) &&
    (!filters.tone || toneOf(item.score) === filters.tone)
  );
}
