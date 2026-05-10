import { Routes, Route, Navigate } from 'react-router-dom';
import { useState, useCallback, useEffect } from 'react';
import Feed from './pages/Feed';
import Saved from './pages/Saved';
import BottomNav from './components/BottomNav';
import Header from './components/Header';
import Toast from './components/Toast';
import { ensureAuth } from './firebase';

export default function App() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    ensureAuth();
  }, []);

  const showToast = useCallback((message, type = 'default') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  return (
    <>
      <Header />
      <main style={{ paddingTop: 'var(--header-height)', paddingBottom: 'var(--bottom-nav-height)' }}>
        <Routes>
          <Route path="/" element={<Feed showToast={showToast} />} />
          <Route path="/saved" element={<Saved showToast={showToast} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNav />
      <Toast toasts={toasts} />
    </>
  );
}
