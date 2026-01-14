import { parseFrenchDate, sameDay } from "../utils/dates.js";

const SEARCH_URL = "/an/dyn/17/questions/recherche";
const QUESTION_URL = "/an/dyn/17/questions";

// Simple in-memory cache to avoid re-fetching details repeatedly.
const detailCache = new Map();

const normalizeSpace = (value) =>
  value ? value.replace(/\s+/g, " ").trim() : "";

const textAfterLabel = (el, labelStartsWith) => {
  const spans = el.querySelectorAll("span.h6._colored-primary");
  for (const span of spans) {
    if (span.textContent.toLowerCase().includes(labelStartsWith.toLowerCase())) {
      const regular = span.querySelector("span._regular");
      return normalizeSpace((regular ?? span).textContent.replace(labelStartsWith, ""));
    }
  }
  return null;
};

const parseTitleMeta = (rawTitle) => {
  const title = normalizeSpace(rawTitle);
  if (!title) return { title, type: null, number: null, author: null };
  const m = title.match(/Question\s+([^\s]+)\s+n[°o]\s*([\d]+)\s+de\s+(.+)/i);
  return {
    title,
    type: m?.[1] ? normalizeSpace(m[1]) : null,
    number: m?.[2] ?? null,
    author: m?.[3] ? normalizeSpace(m[3]) : null
  };
};

const parseCard = (card) => {
  const dateEl = card.querySelector("._gutter-xs ._colored-primary._bold");
  const publicationDateText = normalizeSpace(dateEl?.textContent ?? "");
  const publicationDate = parseFrenchDate(publicationDateText);

  const titleEl = card.querySelector("a.h5.link._bold");
  const rawTitle = normalizeSpace(titleEl?.textContent ?? "");
  const href = titleEl?.getAttribute("href") ?? "";
  const idMatch = href.match(/(QANR5L17QE[\d]+)/);
  const link = href ? new URL(href, "https://www.assemblee-nationale.fr").toString() : null;
  const pdfId = idMatch?.[1];
  const pdfLink = pdfId
    ? `https://www.assemblee-nationale.fr/dyn/17/questions/${pdfId}.pdf`
    : null;
  const pdfProxyLink = pdfId ? `/an/dyn/17/questions/${pdfId}.pdf` : null;

  const rubrique = textAfterLabel(card, "Rubrique");
  const theme = textAfterLabel(card, "Titre");
  const status = normalizeSpace(card.querySelector("._pt-xs span")?.textContent ?? "");
  const { type, number, author } = parseTitleMeta(rawTitle);

  return {
    source: "assemblee",
    id: idMatch?.[1] ?? rawTitle,
    publicationDate,
    publicationDateText,
    title: rawTitle,
    type,
    number,
    author,
    rubrique,
    theme,
    status,
    link,
    pdfLink,
    pdfProxyLink,
    constituency: null,
    politicalGroup: null,
    ministereInterroge: null,
    ministereAttributaire: null
  };
};

export async function fetchQuestions({ limit = 10, page = 1 } = {}) {
  const safeLimit = Math.min(limit, 50); // API caps effectively; >50 can return only 3.
  const url = `${SEARCH_URL}?questionType=qe&limit=${safeLimit}&order=numero&sort=desc&page=${page}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Échec du chargement (${res.status})`);
  }
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cards = Array.from(doc.querySelectorAll("div.an-bloc._style-question"));
  return cards.map(parseCard).filter((q) => q.title);
}

export async function fetchAllQuestions({ pages = 3, limit = 50 } = {}) {
  const all = [];
  for (let page = 1; page <= pages; page += 1) {
    const batch = await fetchQuestions({ limit, page });
    all.push(...batch);
    if (batch.length < Math.min(limit, 50)) break; // likely last page
  }
  // Deduplicate by id
  const seen = new Set();
  return all.filter((q) => {
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });
}

const parseDetails = (html) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = {};
  doc.querySelectorAll("p.h6._colored-primary").forEach((p) => {
    const label = p.textContent.split(":")[0].trim();
    const val = p.querySelector("span._regular")?.textContent.trim();
    if (label && val) {
      meta[label.toLowerCase()] = val;
    }
  });

  let constituency = null;
  let politicalGroup = null;
  let author = null;
  const bold = Array.from(doc.querySelectorAll("span._bold")).find((el) =>
    el.textContent.toLowerCase().includes("question de")
  );
  if (bold) {
    const next = bold.parentElement?.querySelector("span._colored-primary._regular");
    if (next) {
      const htmlText = next.innerHTML.replace(/<br\s*\/?>/gi, "\n");
      const lines = htmlText
        .split("\n")
        .map((l) => l.replace(/<\/?[^>]+>/g, "").trim())
        .filter(Boolean);
      const firstLine = lines[0] ?? "";
      const secondLine = lines[1] ?? "";

      author = firstLine || null;

      if (secondLine) {
        // Example: "Rhône (7e circonscription) - La France insoumise - Nouveau Front Populaire"
        const consMatch = secondLine.match(/^(.*?\([^)]*circonscription[^)]*\))/i);
        if (consMatch) {
          constituency = consMatch[1].trim();
          const rest = secondLine.slice(consMatch[0].length).replace(/^\s*-\s*/, "");
          politicalGroup = rest || null;
        } else {
          // Fallback split on " - "
          const segs = secondLine.split(" - ");
          constituency = segs[0]?.trim() || null;
          politicalGroup = segs.slice(1).join(" - ").trim() || null;
        }
      }
    }
  }

  return {
    author,
    constituency,
    politicalGroup,
    ministereInterroge: meta["ministère interrogé"] ?? meta["ministere interroge"] ?? null,
    ministereAttributaire:
      meta["ministère répondant"] ??
      meta["ministere repondant"] ??
      meta["ministère attributaire"] ??
      null
  };
};

async function enrichWithDetails(list) {
  const detailed = await Promise.all(
    list.map(async (q) => {
      try {
        if (!q.id) return q;
        if (detailCache.has(q.id)) {
          return { ...q, ...detailCache.get(q.id) };
        }
        const res = await fetch(`${QUESTION_URL}/${q.id}`);
        if (!res.ok) return q;
        const html = await res.text();
        const extra = parseDetails(html);
        detailCache.set(q.id, extra);
        return { ...q, ...extra };
      } catch {
        return q;
      }
    })
  );

  // Deduplicate by id after enrichment
  const seen = new Set();
  return detailed.filter((q) => {
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });
}

export async function fetchLatestDayQuestions({
  limit = 50,
  maxPages = 10,
  dateIndex = 0,
  enrichDetails = true
} = {}) {
  const safeLimit = Math.min(limit, 50);
  const results = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const batch = await fetchQuestions({ limit: safeLimit, page });
    if (batch.length === 0) break;
    results.push(...batch);
  }

  const enriched = enrichDetails ? await enrichWithDetails(results) : results;

  // Group by date (UTC day) descending
  const byDate = new Map();
  enriched.forEach((q) => {
    if (!q.publicationDate) return;
    const key = q.publicationDate.toISOString().slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(q);
  });
  const orderedDates = Array.from(byDate.keys()).sort((a, b) =>
    a === b ? 0 : a > b ? -1 : 1
  );
  const targetKey = orderedDates[dateIndex] ?? orderedDates[0];
  const selectedDate = targetKey ? new Date(`${targetKey}T00:00:00Z`) : null;
  const items = targetKey ? byDate.get(targetKey) ?? [] : [];
  return { items, selectedDate };
}

export async function fetchNextWeek({
  startPage = 1,
  skipDates = [],
  limit = 50,
  maxPages = 20
} = {}) {
  const safeLimit = Math.min(limit, 50);
  let capturedDate = null;
  let items = [];
  let page = startPage;

  while (page < startPage + maxPages) {
    const batch = await fetchQuestions({ limit: safeLimit, page });
    if (batch.length === 0) break;

    for (const q of batch) {
      const d = q.publicationDate;
      if (d && skipDates.some((sd) => sameDay(d, sd)) && !capturedDate) {
        continue; // skip already collected dates
      }
      if (!capturedDate && d) {
        capturedDate = d;
      }
      if (capturedDate && d && sameDay(d, capturedDate)) {
        items.push(q);
      } else if (capturedDate) {
        const enriched = await enrichWithDetails(items);
        return { date: capturedDate, items: enriched, nextPage: page };
      }
    }
    page += 1;
  }

  const enriched = await enrichWithDetails(items);
  return { date: capturedDate, items: enriched, nextPage: page };
}
