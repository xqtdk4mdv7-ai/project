const buildFallbackUrl = (url) => {
  // When the local proxy is unavailable (404), fall back to r.jina.ai which returns
  // markdown with permissive CORS. We then parse the text heuristically.
  if (!url) return null;
  if (url.startsWith("http")) return `https://r.jina.ai/${url}`;
  const cleaned = url.replace(/^\/senat-html/, "");
  return `https://r.jina.ai/https://www.senat.fr${cleaned}`;
};

const parseMarkdownSections = (markdown) => {
  const lines = markdown.split(/\r?\n/);
  const findIndex = (pred) => lines.findIndex(pred);

  const qIdx = findIndex((l) => /^Question de\b/i.test(l.trim()));
  const respIdx = findIndex((l) => /^Réponse du\b/i.test(l.trim()));
  const stopMarkers = [
    (l) => /^\*\s*\*\s*\*$/.test(l.trim()),
    (l) => /^Publiée dans/i.test(l.trim()),
    (l) => /^Page mise/i.test(l.trim()),
    (l) => /^À voir aussi/i.test(l.trim())
  ];

  const sliceUntil = (start, endCandidates) => {
    if (start === -1) return null;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      const line = lines[i];
      if (endCandidates.some((fn) => fn(line))) {
        end = i;
        break;
      }
    }
    return lines.slice(start, end).join("\n").trim() || null;
  };

  const questionText = sliceUntil(
    qIdx === -1 ? qIdx : qIdx + 1,
    stopMarkers.concat([(l) => /^Réponse du\b/i.test(l.trim())])
  );
  const responseText = sliceUntil(
    respIdx === -1 ? respIdx : respIdx + 1,
    stopMarkers
  );

  return { questionText, responseText };
};

export async function parseSenatPage(url) {
  const fetchWithFallback = async (u) => {
    const primary = await fetch(u);
    if (primary.ok) return primary.text();
    const fallback = buildFallbackUrl(u);
    if (!fallback) throw new Error(`Échec du chargement Sénat (${primary.status})`);
    const fb = await fetch(fallback);
    if (!fb.ok) throw new Error(`Échec du chargement Sénat (${fb.status})`);
    return fb.text();
  };

  // Local dev may 404 on /senat-html; use the direct HTTPS through the fallback.
  const directUrl =
    url && url.startsWith("/senat-html")
      ? `https://www.senat.fr${url.replace(/^\/senat-html/, "")}`
      : url;

  const html = await fetchWithFallback(directUrl);

  // Try DOM parsing first (works when proxy serves HTML).
  const doc = new DOMParser().parseFromString(html, "text/html");
  const qSection = doc.querySelector("section#question");
  const aSection = doc.querySelector("section#answer");
  const rappelAnchor =
    Array.from(doc.querySelectorAll('a[href]')).find((a) =>
      /rappel de la question|question initiale/i.test(a.textContent || "")
    ) ||
    doc.querySelector(
      'section#question a[href*="/questions/"], a[href*="/questions/"]:not([href*="https://r.jina.ai"])'
    );
  const extractText = (section) =>
    section ? section.textContent.replace(/\s+/g, " ").trim() : null;

  let questionText = extractText(qSection);
  let responseText = extractText(aSection);
  let rappelText = null;

  // If DOM parsing failed (likely markdown from jina.ai), fallback to markdown parsing.
  if (!questionText && html.includes("Markdown Content:")) {
    const { questionText: qMd, responseText: rMd } = parseMarkdownSections(html);
    questionText = questionText || qMd;
    responseText = responseText || rMd;
  }

  // If a rappel/question initiale link exists, fetch and extract its question section.
  if (rappelAnchor && rappelAnchor.getAttribute("href")) {
    try {
      const rawHref = rappelAnchor.getAttribute("href");
      const absoluteHref = rawHref.startsWith("http")
        ? rawHref
        : `https://www.senat.fr${rawHref}`;
      const rappelHtml = await fetchWithFallback(absoluteHref);
      const rappelDoc = new DOMParser().parseFromString(rappelHtml, "text/html");
      const rappelQ = rappelDoc.querySelector("section#question");
      rappelText = extractText(rappelQ);
      console.log("[Sénat] Rappel href:", absoluteHref);
      console.log(
        "[Sénat] Rappel question:",
        (rappelText || "—").slice(0, 200)
      );
    } catch (err) {
      console.warn("[Sénat] Impossible de charger le rappel de la question", err);
    }
  }

  return {
    questionText,
    responseText,
    rappelText,
    raw: html
  };
}
