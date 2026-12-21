function ScoreBar({ label, value, tone = 'brand', suffix = '' }) {
  const safe = Number.isFinite(value) ? value : 0;
  const pct = Math.max(0, Math.min(100, safe));
  return (
    <div className="score-bar">
      <div className="score-bar__label">
        <span>{label}</span>
        <strong>
          {safe.toFixed(1)}
          {suffix}
        </strong>
      </div>
      <div
        className="score-bar__track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className={`score-bar__fill score-bar__fill--${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default ScoreBar;
