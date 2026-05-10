import { useState, useRef } from 'react';
import './TrendCard.css';

export default function TrendCard({
  trend,
  isExpanded = false,
  onToggleBookmark,
  onShareEmail,
  onToggleExpand,
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const cardRef = useRef(null);

  const handleBookmark = async (e) => {
    e.stopPropagation();
    if (onToggleBookmark) {
      await onToggleBookmark(trend.id, trend.isSaved);
    }
  };

  const handleEmail = async (e) => {
    e.stopPropagation();
    if (isSending) return;
    setIsSending(true);
    try {
      if (onShareEmail) await onShareEmail(trend.id, trend.title);
    } finally {
      setIsSending(false);
    }
  };

  const seasonTag = trend.season || '';
  const categoryTag = trend.category || '';

  return (
    <article
      ref={cardRef}
      className={`trend-card ${isExpanded ? 'trend-card--expanded' : ''}`}
      onClick={() => onToggleExpand && onToggleExpand(trend.id)}
      id={`trend-${trend.id}`}
    >
      {/* Hero Image */}
      <div className="trend-card__image-wrapper">
        {!imgLoaded && <div className="trend-card__image-placeholder img-placeholder" />}
        <img
          className={`trend-card__image ${imgLoaded ? 'trend-card__image--loaded' : ''}`}
          src={trend.imageUrl}
          alt={trend.title}
          loading="lazy"
          onLoad={() => setImgLoaded(true)}
        />

        {/* Trending badge */}
        {trend.isTrending && (
          <div className="trend-card__badge">
            <svg width="8" height="8" viewBox="0 0 8 8" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M4 0L5.2 2.8L8 3.2L6 5.2L6.4 8L4 6.8L1.6 8L2 5.2L0 3.2L2.8 2.8L4 0Z" fill="currentColor"/>
            </svg>
            TRENDING
          </div>
        )}
      </div>

      {/* Content */}
      <div className="trend-card__content">
        <h2 className="trend-card__title">{trend.title}</h2>

        {/* Tags */}
        <div className="trend-card__tags">
          {categoryTag && <span className="trend-card__tag">{categoryTag}</span>}
          {seasonTag && <span className="trend-card__tag">{seasonTag}</span>}
        </div>

        {/* Expanded content */}
        {isExpanded && (
          <div className="trend-card__details">
            {/* Why It's Relevant */}
            {trend.bulletPoints && trend.bulletPoints.length > 0 && (
              <div className="trend-card__section">
                <p className="trend-card__section-label">WHY IT'S RELEVANT</p>
                <ul className="trend-card__bullets">
                  {trend.bulletPoints.map((bp, i) => (
                    <li key={i} className="trend-card__bullet">{bp}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Actions */}
            <div className="trend-card__actions">
              {trend.sourceUrl && (
                <a
                  href={trend.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trend-card__explore"
                  onClick={(e) => e.stopPropagation()}
                >
                  Explore →
                </a>
              )}

              <div className="trend-card__action-icons">
                {/* Email */}
                <button
                  className={`trend-card__icon-btn ${isSending ? 'trend-card__icon-btn--sending' : ''}`}
                  onClick={handleEmail}
                  aria-label="Send by email"
                  disabled={isSending}
                >
                  <svg width="18" height="16" viewBox="0 0 18 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="1" y="1" width="16" height="14" rx="1" stroke="currentColor" strokeWidth="1.2"/>
                    <path d="M1 3L9 9L17 3" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                  </svg>
                </button>

                {/* Bookmark */}
                <button
                  className={`trend-card__icon-btn trend-card__icon-btn--bookmark ${trend.isSaved ? 'trend-card__icon-btn--saved' : ''}`}
                  onClick={handleBookmark}
                  aria-label={trend.isSaved ? 'Remove bookmark' : 'Add bookmark'}
                >
                  <svg width="16" height="20" viewBox="0 0 16 20" fill={trend.isSaved ? 'currentColor' : 'none'} xmlns="http://www.w3.org/2000/svg">
                    <path d="M1 2.5C1 1.67157 1.67157 1 2.5 1H13.5C14.3284 1 15 1.67157 15 2.5V19L8 14.5L1 19V2.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
