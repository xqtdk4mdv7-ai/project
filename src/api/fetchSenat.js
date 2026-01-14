import { parseFrenchDate } from "../utils/dates.js";

const SENAT_CSV = "/senat/data/questions/questions-depuis-un-an.csv";

const normalize = (v) => (v ? String(v).trim() : "");

export async function fetchSenatQuestions() {
  const res = await fetch(SENAT_CSV);
  if (!res.ok) throw new Error(`Échec du chargement Sénat (${res.status})`);
  const buffer = await res.arrayBuffer();
  const decoder = new TextDecoder("latin1");
  const text = decoder.decode(buffer);

  // The CSV is ; separated, latin1 encoded. The browser fetch returns UTF-8 string;
  // splitting on ; works for our fields of interest.
  const rows = text.split(/\r?\n/).filter(Boolean);
  const header = rows.shift();
  if (!header) return [];
  const cols = header.split(";");
  const normalizeKey = (s) =>
    (s || "")
      .toString()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const colsNorm = cols.map(normalizeKey);
  const colIndex = (...names) => {
    const targets = names.map(normalizeKey);
    for (let i = 0; i < colsNorm.length; i += 1) {
      if (targets.includes(colsNorm[i])) return i;
    }
    return -1;
  };

  const ixNum = colIndex("Numéro", "Numero");
  const ixTitre = colIndex("Titre");
  const ixNom = colIndex("Nom");
  const ixPrenom = colIndex("Prénom", "Prenom");
  const ixCivilite = colIndex("Civilité", "Civilite");
  const ixNature = colIndex("Nature");
  const ixCirc = colIndex("Circonscription");
  const ixGroupe = colIndex("Groupe");
  const ixDate = colIndex("Date de publication JO", "Date de publication Jo");
  const ixMinDep = colIndex("Ministère de dépôt", "Ministere de depot");
  const ixMinResp = colIndex("Ministère de réponse", "Ministere de reponse");
  const ixMinTrans = colIndex(
    "Ministère de transmission",
    "Ministere de transmission"
  );
  const ixTheme = colIndex("Thème(s)", "Theme(s)");
  const ixUrl = colIndex("URL Question", "Url Question");
  const ixSort = colIndex("Sort", "Statut");

  const parseDateField = (raw) => {
    if (!raw) return null;
    const s = String(raw).trim();

    // dd/mm/YYYY
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      const d = Number(m[1]);
      const mo = Number(m[2]) - 1;
      const y = Number(m[3]);
      return new Date(Date.UTC(y, mo, d));
    }

    // ISO YYYY-MM-DD
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]) - 1;
      const d = Number(m[3]);
      return new Date(Date.UTC(y, mo, d));
    }

    // dd/mm/YY
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
    if (m) {
      const d = Number(m[1]);
      const mo = Number(m[2]) - 1;
      const y = 2000 + Number(m[3]);
      return new Date(Date.UTC(y, mo, d));
    }

    // Fallback with month names
    const viaFrench = parseFrenchDate(s);
    if (viaFrench) return viaFrench;
    return null;
  };

  const minAllowed = new Date(Date.UTC(2000, 0, 1));

  const items = rows
    .map((row) => {
      const parts = row.split(";");
      const nature = normalize(parts[ixNature]);
      if (nature && nature.toLowerCase() !== "qe") return null;
      const publicationDateText = parts[ixDate] || "";
      const publicationDate = parseDateField(publicationDateText);
      const number = normalize(parts[ixNum]);
    const civilite = normalize(parts[ixCivilite]);
    const prenom = normalize(parts[ixPrenom]);
    const nom = normalize(parts[ixNom]);
    const authorFullRaw = [civilite, prenom, nom].filter(Boolean).join(" ").trim();
    const authorFull =
      authorFullRaw ||
      [prenom, nom].filter(Boolean).join(" ").trim() ||
      nom ||
      null;

    return {
      id: `SEN-${number || Math.random().toString(36).slice(2)}`,
      source: "senat",
      publicationDate,
      publicationDateText: publicationDate
        ? publicationDate.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "long",
            year: "numeric"
          })
        : publicationDateText,
      title: normalize(parts[ixTitre]),
      theme: normalize(parts[ixTitre]), // use the actual question title for the "Titre" field
      rubrique: normalize(parts[ixTheme]),
      author: authorFull || null,
      authorFull: authorFull || null,
      civilite: civilite || null,
      prenom: prenom || null,
      nom: nom || null,
      politicalGroup: normalize(parts[ixGroupe]) || null,
      constituency: normalize(parts[ixCirc]) || null,
      ministereInterroge:
        normalize(parts[ixMinDep]) || "Pas de ministere attribue",
      ministereAttributaire:
        normalize(parts[ixMinResp]) ||
        normalize(parts[ixMinTrans]) ||
        "Pas de ministere attribue",
      status: normalize(parts[ixSort]) || null,
      link: normalize(parts[ixUrl]) || null,
      proxyLink: normalize(parts[ixUrl])
        ? normalize(parts[ixUrl]).replace(/^https?:\/\/www\.senat\.fr/, "/senat-html")
        : null,
      pdfLink: null,
      pdfProxyLink: null
      };
    })
    .filter((it) => {
      if (!it || !it.link || !it.publicationDate) return false;
      const t = it.publicationDate.getTime();
      return t >= minAllowed.getTime();
    });

  if (items.length) {
    try {
      const distinctMin = Array.from(
        new Set(
          items.map((it) => it.ministereInterroge || "Pas de ministere attribue")
        )
      );
      const missing = items.filter(
        (it) =>
          !it.ministereInterroge ||
          it.ministereInterroge === "Pas de ministere attribue"
      ).length;
      console.log("[Sénat] Ministères interrogés (tous):", distinctMin);
      console.log("[Sénat] Sans ministère interrogé:", missing);
    } catch (_) {
      // ignore logging errors
    }
  }

  return items.filter((it) => it.link);
}
