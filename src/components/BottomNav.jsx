import { NavLink } from 'react-router-dom';
import './BottomNav.css';

export default function BottomNav() {
  return (
    <nav className="bottom-nav" id="bottom-nav">
      <NavLink to="/" className={({ isActive }) => `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`} end>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="7.5" height="7.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
          <rect x="11.5" y="1" width="7.5" height="7.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
          <rect x="1" y="11.5" width="7.5" height="7.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
          <rect x="11.5" y="11.5" width="7.5" height="7.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
        </svg>
        <span className="bottom-nav__label">FEED</span>
      </NavLink>

      <NavLink to="/saved" className={({ isActive }) => `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`}>
        <svg width="18" height="20" viewBox="0 0 18 20" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M1 2.5C1 1.67157 1.67157 1 2.5 1H15.5C16.3284 1 17 1.67157 17 2.5V19L9 14.5L1 19V2.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
        </svg>
        <span className="bottom-nav__label">SAVED</span>
      </NavLink>
    </nav>
  );
}
