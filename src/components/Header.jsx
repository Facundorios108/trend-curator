import './Header.css';

export default function Header() {
  return (
    <header className="header" id="main-header">
      <button className="header__menu-btn" aria-label="Menu">
        <svg width="20" height="14" viewBox="0 0 20 14" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0 0.5H20M0 7H20M0 13.5H20" stroke="currentColor" strokeWidth="1.2"/>
        </svg>
      </button>

      <h1 className="header__title">TREND CURATOR</h1>

      <button className="header__search-btn" aria-label="Search">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M12.5 12.5L17 17" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
      </button>
    </header>
  );
}
