export default function RefreshExperience({
  label = 'Loading Swint',
  message = 'Bringing your payment updates together — just a moment while we confirm everything securely.',
}) {
  return (
    <div className="refresh-experience refresh-experience-inline" role="status" aria-live="polite" aria-label={label}>
      <div className="refresh-experience-content">
        <div className="refresh-wordmark" aria-label="Swint">
          <span className="refresh-wordmark-text"><span>S</span><span>w</span><span>i</span><span>n</span><span>t</span></span>
          <span className="refresh-apostrophe">'</span>
        </div>
        <div className="refresh-progress" aria-hidden="true"><span /></div>
        <p>{message}</p>
      </div>
    </div>
  );
}
