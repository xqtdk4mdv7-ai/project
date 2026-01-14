import { useEffect, useMemo, useState } from "react";
import { fetchNextWeek } from "./api/fetchQuestions.js";
import { parsePdf } from "./api/parsePdf.js";
import { parseSenatPage } from "./api/parseSenat.js";
import { formatDisplayDate } from "./utils/dates.js";
import QuestionCard from "./components/QuestionCard.jsx";
import Modal from "./components/Modal.jsx";
import MultiSelect from "./components/MultiSelect.jsx";
import { fetchSenatQuestions } from "./api/fetchSenat.js";

export default function App() {
  /* === États principaux : données, sélection, filtres et curseurs semaine === */
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [pdfData, setPdfData] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(null);
  const [filters, setFilters] = useState({
    an: {
      deputy: [],
      constituency: [],
      rubrique: [],
      ministereInterroge: [],
      ministereAttributaire: [],
      politicalGroup: []
    },
    senat: {
      senator: [],
      constituency: [],
      rubrique: [],
      ministereInterroge: [],
      ministereAttributaire: [],
      politicalGroup: []
    },
    institution: ["assemblee", "senat"]
  });
  const [showAnFilters, setShowAnFilters] = useState(false);
  const [showSenFilters, setShowSenFilters] = useState(false);
  const [openFilter, setOpenFilter] = useState(null);
  const [latestANDate, setLatestANDate] = useState(null);
  const [latestSenDate, setLatestSenDate] = useState(null);
  const [anBatches, setAnBatches] = useState([]); // [{date: Date, items: []}]
  const [anNextPage, setAnNextPage] = useState(1);
  const [anSeenDates, setAnSeenDates] = useState([]);
  const [currentWeekIdx, setCurrentWeekIdx] = useState(0);
  const [senatAll, setSenatAll] = useState([]);

  /* === Chargement initial : première page AN + toutes données Sénat === */
  useEffect(() => {
    const loadInitial = async () => {
      setLoading(true);
      setError(null);
      try {
        const [an, sen] = await Promise.all([
          fetchNextWeek({ startPage: 1, skipDates: [], limit: 50, maxPages: 5 }),
          fetchSenatQuestions()
        ]);
        const firstDate = an?.date ? new Date(an.date) : null;
        setAnBatches(an && an.items?.length ? [{ date: firstDate, items: an.items }] : []);
        setAnNextPage(an?.nextPage || 1);
        setAnSeenDates(firstDate ? [firstDate] : []);
        setSenatAll(sen || []);
      } catch (err) {
        console.error("[Debug] Erreur chargement initial", err);
        setError(err instanceof Error ? err.message : "Erreur inconnue");
      } finally {
        setLoading(false);
      }
    };
    loadInitial();
  }, []);

  const baseDate = useMemo(() => {
    const d = anBatches[currentWeekIdx]?.date;
    return d || new Date();
  }, [anBatches, currentWeekIdx]);

  /* === Fenêtre hebdomadaire (lundi-dimanche) alignée sur la date courante === */
  const weekStart = useMemo(() => {
    const day = baseDate.getDay(); // 0 = Sunday
    const diff = day === 0 ? 6 : day - 1; // Monday start
    const start = new Date(baseDate);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - diff);
    return start;
  }, [baseDate]);

  const weekEnd = useMemo(() => {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return end;
  }, [weekStart]);

  const inWeek = (d) => d && d >= weekStart && d <= weekEnd;

  /* === Découpage des éléments AN/Sénat de la semaine affichée === */
  const anWeekItems = useMemo(() => {
    const batch = anBatches[currentWeekIdx];
    if (!batch) return [];
    return (batch.items || []).filter((q) => inWeek(q.publicationDate));
  }, [anBatches, currentWeekIdx, weekStart, weekEnd]);

  const senWeekItems = useMemo(
    () => senatAll.filter((q) => inWeek(q.publicationDate)),
    [senatAll, weekStart, weekEnd]
  );

  /* === Mise à jour des dates max + log debug quand la semaine change === */
  useEffect(() => {
    const merged = [...anWeekItems, ...senWeekItems];
    const maxDate = (list) =>
      list
        .map((q) => q.publicationDate)
        .filter(Boolean)
        .sort((a, b) => b - a)[0] || null;
    setQuestions(merged);
    setLatestANDate(anWeekItems.length ? anBatches[currentWeekIdx]?.date || null : null);
    setLatestSenDate(maxDate(senWeekItems));
    const labelRange = `${weekStart.toISOString().slice(0, 10)} -> ${weekEnd
      .toISOString()
      .slice(0, 10)}`;
    console.log(
      `[Debug] Semaine ${labelRange} => AN: ${anWeekItems.length}, Sénat: ${senWeekItems.length}, Total: ${merged.length}`
    );
  }, [anWeekItems, senWeekItems, anBatches, currentWeekIdx, weekStart, weekEnd]);

  const weekLabel = useMemo(
    () => `Semaine du ${formatDisplayDate(weekStart)}`,
    [weekStart]
  );

  const subtitleAN = useMemo(() => {
    if (loading) return "Chargement des questions...";
    if (!latestANDate) return "Questions pas encore publiées";
    return formatDisplayDate(latestANDate);
  }, [loading, latestANDate]);

  const subtitleSenat = useMemo(() => {
    if (loading) return "Chargement des questions...";
    if (!latestSenDate) return "Questions pas encore publiées";
    return formatDisplayDate(latestSenDate);
  }, [loading, latestSenDate]);

  /* === Filtrage : helpers par champ et combinaison logique des filtres === */
  const matchField = (value, selectedArr) => {
    if (!selectedArr || selectedArr.length === 0) return true;
    const val = (value || "").toLowerCase();
    return selectedArr.some((s) => (s || "").toLowerCase() === val);
  };

  const matchFilters = (q, overrides = {}) => {
    const f = { ...filters, ...overrides };
    const bucket = q.source === "senat" ? f.senat : f.an;
    const inst = f.institution;
    const globalMinInterroge = Array.from(
      new Set([...(f.an.ministereInterroge || []), ...(f.senat.ministereInterroge || [])])
    ).filter(Boolean);
    const isSenat = q.source === "senat";
    const authorValue = isSenat
      ? q.authorFull || [q.civilite, q.prenom, q.nom].filter(Boolean).join(" ")
      : q.author;
    const instMatches =
      inst.length === 0 ? false : inst.length === 2 ? true : inst.includes(q.source);
    const minInterrogeFilter =
      globalMinInterroge.length > 0 ? globalMinInterroge : bucket.ministereInterroge;
    return (
      matchField(authorValue, bucket.deputy || bucket.senator || []) &&
      matchField(q.constituency, bucket.constituency) &&
      matchField(q.rubrique, bucket.rubrique) &&
      matchField(q.ministereInterroge, minInterrogeFilter) &&
      matchField(q.ministereAttributaire, bucket.ministereAttributaire) &&
      matchField(q.politicalGroup, bucket.politicalGroup) &&
      instMatches
    );
  };

  /* === Normalisation des options de filtres (première lettre en capitale) === */
  const capFirst = (str) => {
    if (!str) return str;
    const s = String(str).trim();
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  };

  const buildOptions = (field, predicate = () => true, mapper) => {
    const set = new Set();
    questions.forEach((q) => {
      if (!predicate(q)) return;
      let val = mapper ? mapper(q) : q[field];
      if (typeof val === "string") val = val.trim();
      if (val) set.add(capFirst(val));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  };

  const deputies = useMemo(
    () =>
      buildOptions(
        "author",
        (q) => q.source === "assemblee",
        (q) => q.author
      ),
    [questions, filters]
  );
  const senators = useMemo(
    () =>
      buildOptions(
        "authorFull",
        (q) => q.source === "senat",
        (q) =>
          q.authorFull ||
          [q.civilite, q.prenom, q.nom].filter(Boolean).join(" ").trim()
      ),
    [questions, filters]
  );
  const constituenciesAn = useMemo(
    () => buildOptions("constituency", (q) => q.source === "assemblee"),
    [questions, filters]
  );
  const constituenciesSenat = useMemo(
    () => buildOptions("constituency", (q) => q.source === "senat"),
    [questions, filters]
  );
  const rubriquesAn = useMemo(
    () => buildOptions("rubrique", (q) => q.source === "assemblee"),
    [questions, filters]
  );
  const rubriquesSenat = useMemo(
    () => buildOptions("rubrique", (q) => q.source === "senat"),
    [questions, filters]
  );
  const ministeresInterrogesAn = useMemo(
    () => {
      const opts = buildOptions(
        "ministereInterroge",
        (q) => q.source === "assemblee",
        (q) => q.ministereInterroge || "Pas de ministere attribue"
      );
      return opts.length ? opts : ["Pas de ministere attribue"];
    },
    [questions]
  );
  const ministeresInterrogesSenat = useMemo(
    () => {
      const opts = buildOptions(
        "ministereInterroge",
        (q) => q.source === "senat",
        (q) => q.ministereInterroge || "Pas de ministere attribue"
      );
      return opts.length ? opts : ["Pas de ministere attribue"];
    },
    [questions]
  );
  const politicalGroupsAn = useMemo(
    () => buildOptions("politicalGroup", (q) => q.source === "assemblee"),
    [questions, filters]
  );
  const politicalGroupsSenat = useMemo(
    () => buildOptions("politicalGroup", (q) => q.source === "senat"),
    [questions, filters]
  );

  useEffect(() => {
    try {
      console.log("[Sénat] Options ministères interrogés:", ministeresInterrogesSenat);
    } catch (_) {
      // ignore
    }
  }, [ministeresInterrogesSenat]);

  /* === Liste affichée après application de tous les filtres === */
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => matchFilters(q));
  }, [filters, questions]);

  const resetFilters = () => {
    setFilters({
      an: {
        deputy: [],
        constituency: [],
        rubrique: [],
        ministereInterroge: [],
        ministereAttributaire: [],
        politicalGroup: []
      },
      senat: {
        senator: [],
        constituency: [],
        rubrique: [],
        ministereInterroge: [],
        ministereAttributaire: [],
        politicalGroup: []
      },
      institution: ["assemblee", "senat"]
    });
    setShowAnFilters(false);
    setShowSenFilters(false);
  };

  /* === Navigation temporelle : semaines précédente/suivante === */
  const goPrevWeek = async () => {
    if (loading) return;
    // Older week: use cached batch or fetch next paginated date set.
    if (currentWeekIdx + 1 < anBatches.length) {
      setCurrentWeekIdx((n) => n + 1);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchNextWeek({
        startPage: anNextPage,
        skipDates: anSeenDates,
        limit: 50,
        maxPages: 20
      });
      if (res?.date && res.items?.length) {
        const d = new Date(res.date);
        setAnBatches((b) => [...b, { date: d, items: res.items }]);
        setAnSeenDates((s) => [...s, d]);
        setAnNextPage(res.nextPage || anNextPage);
        setCurrentWeekIdx((n) => n + 1);
      }
    } catch (err) {
      console.error("[Debug] Erreur semaine précédente", err);
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  };

  const goNextWeek = () => {
    if (loading) return;
    setCurrentWeekIdx((n) => Math.max(0, n - 1));
  };

  const openQuestion = async (question) => {
    setSelected(question);
    setPdfData(null);
    setPdfError(null);
    setPdfLoading(true);
    try {
      if (question.source === "senat") {
        const parsed = await parseSenatPage(question.proxyLink || question.link);
        setPdfData(parsed);
      } else {
        const pdfUrl = question.pdfProxyLink || question.pdfLink;
        if (!pdfUrl) throw new Error("PDF introuvable");
        const parsed = await parsePdf(pdfUrl);
        setPdfData(parsed);
      }
    } catch (err) {
      console.error(err);
      setPdfError(err instanceof Error ? err.message : "Impossible de charger le contenu");
    } finally {
      setPdfLoading(false);
    }
  };

  /* === Fermer les dropdowns au clic global === */
  useEffect(() => {
    const handler = () => setOpenFilter(null);
    document.addEventListener("click", handler);
    return () => document.removeEventListener("click", handler);
  }, []);

  const toggleInstitution = (val) => {
    setFilters((f) => {
      const set = new Set(f.institution);
      if (set.has(val)) set.delete(val);
      else set.add(val);
      return { ...f, institution: Array.from(set) };
    });
  };
  const instSet = new Set(filters.institution);

  /* === Rendu principal : en-tête, filtres, cartes par ministère, modal === */
  return (
    <div className="page">
      <header className="topbar">
        <div className="brand brand-left">
          <img src="/97849788.png" alt="Polyfact" className="brand-img" />
          <span className="brand-name">POLYFACT</span>
        </div>
      </header>

      <section className="hero-block">
        <p className="eyebrow">Veille législative</p>
        <h1>Questions Ecrites au Gouvernement</h1>
        <p className="subtitle">{weekLabel}</p>
        <div className="source-dates">
          <div className="source-date">
            <strong>Assemblée nationale :</strong> {subtitleAN}
          </div>
          <div className="source-date">
            <strong>Sénat :</strong> {subtitleSenat}
          </div>
        </div>
        <div className="hero-cta">
          <button
            className="btn ghost small"
            type="button"
            onClick={goNextWeek}
            disabled={loading || currentWeekIdx === 0}
          >
            Semaine suivante
          </button>
          <button
            className="btn small"
            type="button"
            onClick={goPrevWeek}
            disabled={loading}
          >
            Semaine précédente
          </button>
        </div>
        <div className="status">
          {loading && <span className="pill pill-wait">Chargement…</span>}
          {!loading && error && <span className="pill pill-error">Erreur</span>}
          {!loading && !error && (
            <span className="pill pill-ok">Dernière mise à jour : maintenant</span>
          )}
        </div>
      </section>

      {error ? (
        <div className="alert error">
          <strong>Impossible de charger les questions.</strong>
          <div>{error}</div>
        </div>
      ) : null}

      {!loading && !error && questions.length === 0 ? (
        <div className="alert">Aucune question trouvée pour la dernière journée.</div>
      ) : null}

      <div className="filters">
        <div className="inst-buttons full-width">
          <button
            type="button"
            className={`btn inst-btn ${instSet.has("assemblee") ? "active" : "ghost"}`}
            onClick={() => toggleInstitution("assemblee")}
          >
            Assemblée nationale
          </button>
          <button
            type="button"
            className={`btn inst-btn ${instSet.has("senat") ? "active" : "ghost"}`}
            onClick={() => toggleInstitution("senat")}
          >
            Sénat
          </button>
        </div>
        <div className="filters-block">
          <h3
            className="filter-heading"
            role="button"
            tabIndex={0}
            onClick={() => setShowAnFilters((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setShowAnFilters((v) => !v);
              }
            }}
          >
            Assemblée nationale
          </h3>
          {showAnFilters ? (
            <>
              <MultiSelect
          id="deputy"
          label="Député·e"
                options={deputies}
                value={filters.an.deputy}
                isOpen={openFilter === "deputy"}
                onToggle={() =>
                  setOpenFilter((prev) => (prev === "deputy" ? null : "deputy"))
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, an: { ...f.an, deputy: v } }))
                }
              />
              <MultiSelect
                id="constituency-an"
                label="Circonscription"
                options={constituenciesAn}
                value={filters.an.constituency}
                isOpen={openFilter === "constituency-an"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "constituency-an" ? null : "constituency-an"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, an: { ...f.an, constituency: v } }))
                }
              />
              <MultiSelect
                id="rubrique-an"
                label="Rubrique"
                options={rubriquesAn}
                value={filters.an.rubrique}
                isOpen={openFilter === "rubrique-an"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "rubrique-an" ? null : "rubrique-an"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, an: { ...f.an, rubrique: v } }))
                }
              />
              <MultiSelect
                id="min-interroge-an"
                label="Ministère interrogé"
                options={ministeresInterrogesAn}
                value={filters.an.ministereInterroge}
                isOpen={openFilter === "min-interroge-an"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "min-interroge-an" ? null : "min-interroge-an"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, an: { ...f.an, ministereInterroge: v } }))
                }
              />
              <MultiSelect
                id="political-an"
                label="Groupe politique"
                options={politicalGroupsAn}
                value={filters.an.politicalGroup}
                isOpen={openFilter === "political-an"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "political-an" ? null : "political-an"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, an: { ...f.an, politicalGroup: v } }))
                }
              />
            </>
          ) : null}
        </div>
        <div className="filters-block">
          <h3
            className="filter-heading"
            role="button"
            tabIndex={0}
            onClick={() => setShowSenFilters((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setShowSenFilters((v) => !v);
              }
            }}
          >
            Sénat
          </h3>
          {showSenFilters ? (
            <>
              <MultiSelect
          id="senator"
          label="Sénateur·rice"
                options={senators}
                value={filters.senat.senator}
                isOpen={openFilter === "senator"}
                onToggle={() =>
                  setOpenFilter((prev) => (prev === "senator" ? null : "senator"))
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, senat: { ...f.senat, senator: v } }))
                }
              />
              <MultiSelect
                id="constituency-sen"
                label="Circonscription"
                options={constituenciesSenat}
                value={filters.senat.constituency}
                isOpen={openFilter === "constituency-sen"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "constituency-sen" ? null : "constituency-sen"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, senat: { ...f.senat, constituency: v } }))
                }
              />
              <MultiSelect
                id="rubrique-sen"
                label="Rubrique"
                options={rubriquesSenat}
                value={filters.senat.rubrique}
                isOpen={openFilter === "rubrique-sen"}
                onToggle={() =>
                  setOpenFilter((prev) => (prev === "rubrique-sen" ? null : "rubrique-sen"))
                }
                onChange={(v) =>
                  setFilters((f) => ({ ...f, senat: { ...f.senat, rubrique: v } }))
                }
              />
              <MultiSelect
                id="min-interroge-sen"
                label="Ministère interrogé"
                options={ministeresInterrogesSenat}
                value={filters.senat.ministereInterroge}
                isOpen={openFilter === "min-interroge-sen"}
                onToggle={() =>
                  setOpenFilter((prev) =>
                    prev === "min-interroge-sen" ? null : "min-interroge-sen"
                  )
                }
                onChange={(v) =>
                  setFilters((f) => ({
                    ...f,
                    senat: { ...f.senat, ministereInterroge: v }
                  }))
                }
              />
              <MultiSelect
                id="political-sen"
                label="Groupe politique"
                options={politicalGroupsSenat}
                value={filters.senat.politicalGroup}
                isOpen={openFilter === "political-sen"}
                onToggle={() =>
                  setOpenFilter((prev) => (prev === "political-sen" ? null : "political-sen"))
                }
                onChange={(v) =>
                  setFilters((f) => ({
                    ...f,
                    senat: { ...f.senat, politicalGroup: v }
                  }))
                }
              />
            </>
          ) : null}
        </div>
        <button className="btn ghost" type="button" onClick={resetFilters}>
          Réinitialiser
        </button>
        <div className="filters-count">{filteredQuestions.length} affichées</div>
      </div>

      {loading ? (
        <div className="loading-block">
          <div className="spinner" aria-label="Chargement" />
        </div>
      ) : (
        <section className="grid">
          {(() => {
            const grouped = filteredQuestions.reduce((acc, q) => {
              const key = q.ministereInterroge || "Autres";
              if (!acc[key]) acc[key] = [];
              acc[key].push(q);
              return acc;
            }, {});
            return Object.entries(grouped).map(([ministere, list]) => (
              <div key={ministere} className="group-block">
                <h2 className="group-title">{ministere}</h2>
                <div className="group-column">
                  {list.map((q) => (
                    <QuestionCard key={q.id} question={q} onSelect={openQuestion} />
                  ))}
                </div>
              </div>
            ));
          })()}
        </section>
      )}

      {selected ? (
        <Modal
          title={selected.author || selected.title}
          subtitle={selected.politicalGroup || null}
          subline={selected.constituency || null}
          link={selected.link}
          onClose={() => setSelected(null)}
        >
          {pdfLoading ? <p className="muted">Chargement du PDF…</p> : null}
          {pdfError ? <p className="alert error">{pdfError}</p> : null}
          {pdfData ? (
            <>
              <div className="section">
                {(() => {
                  const m = selected.ministereInterroge || "—";
                  const first = m.trim().charAt(0).toLowerCase();
                  const isVowel = ["a", "e", "i", "o", "u", "y"].includes(first);
                  const prefix = isVowel ? "Ministère de l'" : "Ministère des ";
                  const ministry = m === "—" ? "—" : `${prefix}${m}`;
                  const rub =
                    selected.rubrique
                      ? selected.rubrique.charAt(0).toUpperCase() + selected.rubrique.slice(1)
                      : "—";
                  const theme = selected.theme
                    ? selected.theme.charAt(0).toUpperCase() + selected.theme.slice(1)
                    : "—";
                  return (
                    <div className="modal-headings">
                      <div className="modal-heading-min">{ministry}</div>
                      <div className="modal-heading-rt">{`${rub} : ${theme}`}</div>
                    </div>
                  );
                })()}
                <div className="pdf-text pdf-aria">
                  {pdfData.questionText || pdfData.rawText || "—"}
                </div>
              </div>
              {selected.source === "senat" && pdfData.rappelText ? (
                <div className="section">
                  <h4>Rappel de la question</h4>
                  <div className="pdf-text pdf-aria">
                    {pdfData.rappelText}
                  </div>
                </div>
              ) : null}
              {(() => {
                if (!pdfData.responseText) return null;
                const placeholder = "pas de ministere attribue";
                const pickMinistry = (vals) => {
                  for (const v of vals) {
                    if (!v) continue;
                    const norm = String(v).trim();
                    if (!norm) continue;
                    if (norm.toLowerCase() === placeholder) continue;
                    return norm;
                  }
                  return "—";
                };
                const m = pickMinistry([
                  selected.ministereAttributaire,
                  selected.ministereInterroge
                ]);
                const first = m.trim().charAt(0).toLowerCase();
                const isVowel = ["a", "e", "i", "o", "u", "y"].includes(first);
                const prefix = isVowel
                  ? "Réponse du ministère de l'"
                  : "Réponse du ministère des ";
                const heading = m === "—" ? "Réponse" : `${prefix}${m}`;
                return (
                  <div className="section">
                    <h4>{heading}</h4>
                    <div className="pdf-text pdf-aria">
                      {pdfData.responseText}
                    </div>
                  </div>
                );
              })()}
            </>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
