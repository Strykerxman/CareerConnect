import React, { useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { getUser } from '../auth';
import NotificationsLink from './NotificationsLink';

const navClass = ({ isActive }) =>
  isActive ? 'nav-link active' : 'nav-link';

// RF-01.1 - Reusable navigation dropdown.

function NavGroup({ label, children }) {
  const groupRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(event) {
      const group = groupRef.current;

      if (group && !group.contains(event.target)) {
        group.open = false;
      }
    }

    document.addEventListener(
      'pointerdown',
      handleOutsideClick
    );

    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutsideClick
      );
    };
  }, []);

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      groupRef.current.open = false;
      groupRef.current.querySelector('summary')?.focus();
    }
  }

  function handleSelection(event) {
    if (event.target.closest('a, button')) {
      groupRef.current.open = false;
    }
  }

  return (
    <details
      ref={groupRef}
      className="nav-group"
      name="career-navigation"
      onKeyDown={handleKeyDown}
    >
      <summary className="nav-group-trigger">
        {label}
        <span
          className="nav-chevron"
          aria-hidden="true"
        />
      </summary>

      <div
        className="nav-dropdown"
        onClick={handleSelection}
      >
        {children}
      </div>
    </details>
  );
}


function AppLayout() {
  const isRecruiter = getUser()?.role === 'recruiter';
  const navigate = useNavigate();

  function handleLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login', { replace: true });
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-content">

          {/* CareerConnect branding */}
          <div className="brand-group">
            <NavLink to="/profile" className="brand">
              CareerConnect
            </NavLink>

            <span
              className={`role-badge ${
                isRecruiter ? 'role-recruiter' : 'role-seeker'
              }`}
            >
              {isRecruiter ? 'Recruiter' : 'Job Seeker'}
            </span>
          </div>

          {/* Role-based navigation */}
          <nav className="navigation" aria-label="Main navigation">

            {isRecruiter ? (
              <>
                <NavLink to="/jobs" className={navClass}>
                  Jobs
                </NavLink>

                <NavLink to="/recruiter/jobs" className={navClass}>
                  Dashboard
                </NavLink>

                <NavLink to="/interviews" className={navClass}>
                  Interviews
                </NavLink>
              </>
            ) : (
              <>
                <NavGroup label="Jobs">
                  <NavLink to="/jobs" className={navClass}>
                    Browse Jobs
                  </NavLink>

                  <NavLink to="/recommended-jobs" className={navClass}>
                    Recommended Jobs
                  </NavLink>

                  <NavLink to="/saved-jobs" className={navClass}>
                    Saved Jobs
                  </NavLink>
                </NavGroup>

                <NavGroup label="Applications">
                  <NavLink to="/applications" className={navClass}>
                    My Applications
                  </NavLink>

                  <NavLink to="/application-stats" className={navClass}>
                    Statistics
                  </NavLink>

                  <NavLink to="/interviews" className={navClass}>
                    Interviews
                  </NavLink>

                  <NavLink to="/reminders" className={navClass}>
                    Reminders
                  </NavLink>
                </NavGroup>
              </>
            )}

            {/* Existing notification functionality */}
            <NotificationsLink className={navClass} />

            {/* Account navigation */}
            <NavGroup label="Profile">
              <NavLink to="/profile" className={navClass}>
                Edit Profile
              </NavLink>

              {!isRecruiter && (
                <NavLink to="/resumes" className={navClass}>
                  Manage Resumes
                </NavLink>
              )}

              <div className="nav-divider" />

              <button
                type="button"
                className="nav-logout"
                onClick={handleLogout}
              >
                Log Out
              </button>
            </NavGroup>

          </nav>
        </div>
      </header>

      <main className="page-container">
        <Outlet />
      </main>
    </div>
  );
}

export default AppLayout;
