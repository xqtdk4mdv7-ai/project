export default function Modal({ title, subtitle, subline, onClose, link, children }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <div className="modal-title">
            <h2>{title}</h2>
            {subtitle || subline ? (
              <div className="modal-subinfo">
                {subtitle ? <span>{subtitle}</span> : null}
                {subtitle && subline ? <span className="dot">•</span> : null}
                {subline ? <span>{subline}</span> : null}
              </div>
            ) : null}
          </div>
          <div className="modal-actions">
            {link ? (
              <a
                className="pdf-icon"
                href={link}
                target="_blank"
                rel="noreferrer"
                aria-label="Ouvrir la page"
              >
                ⧉
              </a>
            ) : null}
            <button className="close-btn" onClick={onClose} aria-label="Fermer">
              ×
            </button>
          </div>
        </header>
        <div className="section">{children}</div>
      </div>
    </div>
  );
}
