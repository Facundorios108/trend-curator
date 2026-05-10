import { useState, useEffect, useCallback } from 'react';
import { subscribeSavedTrends, subscribeCollections, toggleBookmark } from '../services/trendService';
import './Saved.css';

export default function Saved({ showToast }) {
  const [savedTrends, setSavedTrends] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCollection, setActiveCollection] = useState('all');

  useEffect(() => {
    let trendsLoaded = false;
    let collectionsLoaded = false;

    const unsubTrends = subscribeSavedTrends((data) => {
      setSavedTrends(data);
      trendsLoaded = true;
      if (collectionsLoaded) setLoading(false);
    });

    const unsubCollections = subscribeCollections((data) => {
      setCollections(data);
      collectionsLoaded = true;
      if (trendsLoaded) setLoading(false);
    });

    return () => {
      unsubTrends();
      unsubCollections();
    };
  }, []);

  const handleToggleBookmark = useCallback(async (trendId, currentlySaved) => {
    try {
      const result = await toggleBookmark(trendId, currentlySaved);
      showToast(
        result.action === 'saved' ? '✓ Saved' : '✓ Removed from saved',
        'success'
      );
    } catch (error) {
      showToast('Failed to update', 'error');
    }
  }, [showToast]);

  // Filter trends by active collection
  const getDisplayedTrends = () => {
    if (activeCollection === 'all') return savedTrends;
    const col = collections.find((c) => c.id === activeCollection);
    if (!col || !col.trendIds) return [];
    return savedTrends.filter((t) => col.trendIds.includes(t.id));
  };

  const displayedTrends = getDisplayedTrends();

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
        <span className="loading-text">Loading saved…</span>
      </div>
    );
  }

  return (
    <div className="saved" id="saved-page">
      {/* Hero */}
      <div className="saved__hero">
        <h2 className="saved__title">Saved Insights</h2>
        <p className="saved__subtitle">Your curated collection of visual references.</p>
      </div>

      {/* Collections horizontal scroll */}
      <div className="saved__collections-section">
        <p className="saved__collections-label">COLLECTIONS</p>
        <div className="saved__collections-scroll">
          {/* NEW button */}
          <button className="saved__collection-chip saved__collection-chip--new">
            <span className="saved__collection-chip-icon">+</span>
            <span className="saved__collection-chip-name">NEW</span>
          </button>

          {/* All saved pseudo-chip */}
          <button
            className={`saved__collection-chip ${activeCollection === 'all' ? 'saved__collection-chip--active' : ''}`}
            onClick={() => setActiveCollection('all')}
          >
            <div className="saved__collection-chip-cover" style={{
              background: 'linear-gradient(135deg, #e5e5e5, #ccc)',
            }}>
              <span style={{ fontSize: '14px' }}>✦</span>
            </div>
            <span className="saved__collection-chip-name">ALL</span>
          </button>

          {/* Dynamic collections */}
          {collections.map((col) => (
            <button
              key={col.id}
              className={`saved__collection-chip ${activeCollection === col.id ? 'saved__collection-chip--active' : ''}`}
              onClick={() => setActiveCollection(col.id)}
            >
              {col.coverImageUrl ? (
                <img
                  className="saved__collection-chip-cover"
                  src={col.coverImageUrl}
                  alt={col.name}
                  loading="lazy"
                />
              ) : (
                <div className="saved__collection-chip-cover" style={{
                  background: 'linear-gradient(135deg, #e5e5e5, #ccc)',
                }} />
              )}
              <span className="saved__collection-chip-name">{col.name?.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Saved trends grid */}
      <div className="saved__content">
        <p className="saved__section-label">
          {activeCollection === 'all' ? 'ALL SAVED' : collections.find(c => c.id === activeCollection)?.name?.toUpperCase() || 'FILTERED'}
        </p>

        {displayedTrends.length === 0 ? (
          <div className="saved__empty">
            <p className="saved__empty-text">No saved trends yet</p>
            <p className="saved__empty-hint">Tap the bookmark icon on any trend to save it here</p>
          </div>
        ) : (
          <div className="saved__grid">
            {displayedTrends.map((trend) => (
              <article key={trend.id} className="saved-card" id={`saved-${trend.id}`}>
                <div className="saved-card__image-wrapper">
                  <img
                    className="saved-card__image"
                    src={trend.imageUrl}
                    alt={trend.title}
                    loading="lazy"
                  />
                  {/* Bookmark button on card */}
                  <button
                    className="saved-card__bookmark"
                    onClick={() => handleToggleBookmark(trend.id, trend.isSaved)}
                    aria-label="Remove bookmark"
                  >
                    <svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                      <path d="M1 2.5C1 1.67157 1.67157 1 2.5 1H13.5C14.3284 1 15 1.67157 15 2.5V19L8 14.5L1 19V2.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                    </svg>
                  </button>
                </div>
                <div className="saved-card__content">
                  <h3 className="saved-card__title">{trend.title?.toUpperCase()}</h3>
                  <div className="saved-card__tags">
                    {trend.category && <span className="saved-card__tag">{trend.category}</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
