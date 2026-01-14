import { formatDisplayDate } from "../utils/dates.js";

export default function QuestionCard({ question, onSelect }) {
  const {
    source,
    title,
    author,
    civilite,
    prenom,
    nom,
    rubrique,
    status,
    publicationDate,
    publicationDateText
  } = question;

  const dateLabel = publicationDateText || formatDisplayDate(publicationDate);
  const displayAuthor =
    source === "senat"
      ? question.authorFull ||
        [civilite, prenom, nom].filter(Boolean).join(" ").trim() ||
        author ||
        null
      : author || null;

  // Show the author as the main title; fallback to the question title.
  const displayTitle = displayAuthor || title || "Auteur inconnu";
  const displayRubrique = rubrique
    ? rubrique.charAt(0).toUpperCase() + rubrique.slice(1)
    : "—";
  const sourceLabel = source === "senat" ? "Sénat" : "Assemblée";
  const displayStatus =
    source === "senat"
      ? (!status || /en cours/i.test(status) ? "Question sans réponse" : status)
      : status || "Statut inconnu";

  return (
    <article className="card">
      <div className="card-top">
        <span className="pill pill-date">{dateLabel}</span>
        <span className="pill pill-status">{displayStatus}</span>
        <span className="pill pill-source">{sourceLabel}</span>
      </div>
      <h3 className="card-title">{displayTitle}</h3>
      {question.politicalGroup ? (
        <p className="card-subtitle">{question.politicalGroup}</p>
      ) : null}

      <dl className="meta">
        <div className="meta-row">
          <dt>Rubrique</dt>
          <dd>{displayRubrique}</dd>
        </div>
        <div className="meta-row">
          <dt>Titre</dt>
          <dd>{question.theme ?? "—"}</dd>
        </div>
      </dl>

      <div className="links card-footer">
        <button className="btn" type="button" onClick={() => onSelect?.(question)}>
          Voir le détail
        </button>
      </div>
    </article>
  );
}
