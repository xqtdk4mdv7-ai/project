import { useMemo } from "react";

export default function MultiSelect({
  id,
  label,
  options,
  value,
  onChange,
  isOpen,
  onToggle
}) {
  const display = useMemo(() => {
    if (!value || value.length === 0) return "Toutes";
    if (value.length === 1) return value[0];
    return `${value.length} sélectionné(s)`;
  }, [value]);

  const toggleValue = (val) => {
    const next = new Set(value || []);
    if (next.has(val)) {
      next.delete(val);
    } else {
      next.add(val);
    }
    onChange(Array.from(next));
  };

  return (
    <div
      className="ms"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="ms-trigger"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={id ? `${id}-menu` : undefined}
      >
        <span className="ms-label">{label}</span>
        <span className="ms-value">{display}</span>
      </button>
      {isOpen ? (
        <div className="ms-menu" id={id ? `${id}-menu` : undefined}>
          {options.length === 0 ? (
            <div className="ms-empty">Aucune option</div>
          ) : (
            options.map((opt) => (
              <label key={opt} className="ms-item">
                <input
                  type="checkbox"
                  checked={(value || []).includes(opt)}
                  onChange={() => toggleValue(opt)}
                />
                <span>{opt}</span>
              </label>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
