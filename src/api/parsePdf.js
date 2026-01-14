import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";

// Point workerSrc to the bundled worker.
GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

const toLines = (items) => {
  const lines = [];
  let current = [];
  let currentY = null;
  for (const item of items) {
    const y = Math.round(item.transform[5]);
    if (currentY === null || Math.abs(y - currentY) <= 2) {
      current.push(item.str);
      currentY = currentY ?? y;
    } else {
      const line = current.join(" ").replace(/\s{2,}/g, " ").trim();
      if (line) lines.push(line);
      current = [item.str];
      currentY = y;
    }
  }
  if (current.length) {
    const line = current.join(" ").replace(/\s{2,}/g, " ").trim();
    if (line) lines.push(line);
  }
  return lines;
};

export const parsePdf = async (pdfUrl) => {
  const loadingTask = getDocument({ url: pdfUrl });
  const pdf = await loadingTask.promise;

  const allLines = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const txt = await page.getTextContent();
    allLines.push(...toLines(txt.items));
    allLines.push(""); // page break marker
  }

  const lines = allLines
    .filter(Boolean)
    .filter((l) => {
      const lower = l.toLowerCase();
      if (lower.startsWith("page ") && lower.includes("/")) return false;
      if (lower.startsWith("version web")) return false;
      if (lower.startsWith("assemblée nationale")) return false;
      if (lower.startsWith("assemblee nationale")) return false;
      return true;
    });
  const joined = lines.join("\n");

  const firstMatch = (pattern) => {
    const m = joined.match(pattern);
    return m?.[1]?.trim() ?? null;
  };

const getSection = (startLabel, endLabel) => {
  const start = lines.findIndex((l) => l.toLowerCase().includes(startLabel));
  const end = lines.findIndex((l) => l.toLowerCase().includes(endLabel));
  if (start === -1) return null;
  if (end === -1 || end <= start) {
      return lines.slice(start + 1).join("\n").trim() || null;
    }
    return lines.slice(start + 1, end).join("\n").trim() || null;
  };

  const findIndexForLabels = (labels) => {
    const lower = labels.map((l) => l.toLowerCase());
    return lines.findIndex((l) => lower.some((lab) => l.toLowerCase().includes(lab)));
  };

  const getQuestionAndResponse = () => {
    const qStart = findIndexForLabels(["texte de la question"]);
    const rStart = findIndexForLabels(["texte de la réponse"]);
    const endKey = findIndexForLabels(["données clés", "réponse publiée"]);

    let questionText = null;
    let responseText = null;

    if (qStart !== -1) {
      const qEndCandidates = [rStart, endKey].filter((i) => i !== -1);
      const qEnd = qEndCandidates.length ? Math.min(...qEndCandidates) : lines.length;
      questionText = lines.slice(qStart + 1, qEnd).join("\n").trim() || null;
    }

    if (rStart !== -1) {
      const rEnd = endKey !== -1 && endKey > rStart ? endKey : lines.length;
      responseText = lines.slice(rStart + 1, rEnd).join("\n").trim() || null;
    }

    return { questionText, responseText };
  };

  return {
    rawText: joined,
    metadata: {
      datePublication: firstMatch(/question publiée le\s*:?\s*([^\n]+)/i),
      rubrique: firstMatch(/rubrique\s*:?\s*([^\n]+)/i),
      titre: firstMatch(/titre\s*:?\s*([^\n]+)/i),
      auteur: firstMatch(/auteur\s*:?\s*([^\n]+)/i),
      numero: firstMatch(/question [^\\d]*(\d{3,})/i)
    },
    ...getQuestionAndResponse()
  };
};
