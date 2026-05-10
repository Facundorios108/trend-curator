import { useState, useEffect, useCallback } from 'react';
import TrendCard from '../components/TrendCard';
import { subscribeTrends, toggleBookmark, shareTrendByEmail } from '../services/trendService';
import './Feed.css';

export default function Feed({ showToast }) {
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    const unsub = subscribeTrends((data) => {
      setTrends(data);
      setLoading(false);
      // Auto-expand first card
      if (data.length > 0 && expandedId === null) {
        setExpandedId(data[0].id);
      }
    });

    return () => unsub();
  }, []);

  const handleToggleExpand = useCallback((trendId) => {
    setExpandedId((prev) => (prev === trendId ? null : trendId));
  }, []);

  const handleToggleBookmark = useCallback(async (trendId, currentlySaved) => {
    try {
      const result = await toggleBookmark(trendId, currentlySaved);
      showToast(
        result.action === 'saved' ? '✓ Saved to collection' : '✓ Removed from saved',
        'success'
      );
    } catch (error) {
      showToast('Failed to update bookmark', 'error');
    }
  }, [showToast]);

  const handleShareEmail = useCallback(async (trendId, title) => {
    try {
      await shareTrendByEmail(trendId);
      showToast(`✓ "${title}" sent to Delfina`, 'success');
    } catch (error) {
      console.error('Email error:', error);
      showToast('Email sending requires Cloud Functions deploy', 'error');
    }
  }, [showToast]);

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
        <span className="loading-text">Curating trends…</span>
      </div>
    );
  }

  if (trends.length === 0) {
    return (
      <div className="feed__empty">
        <p className="feed__empty-title">No trends yet</p>
        <p className="feed__empty-subtitle">New trends will appear here automatically</p>
      </div>
    );
  }

  return (
    <div className="feed" id="feed-page">
      {trends.map((trend) => (
        <TrendCard
          key={trend.id}
          trend={trend}
          isExpanded={expandedId === trend.id}
          onToggleExpand={handleToggleExpand}
          onToggleBookmark={handleToggleBookmark}
          onShareEmail={handleShareEmail}
        />
      ))}
    </div>
  );
}
