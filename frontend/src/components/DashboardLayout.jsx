import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Home, LogOut, Menu, RefreshCw } from 'lucide-react'

/**
 * Shared responsive dashboard shell with collapsible sidebar and sticky topbar
 * used by both Coordinator and Responder portals.
 */
export default function DashboardLayout({
  portalTitle,
  portalRoleLabel,
  brandIcon,
  brandAccent = 'coord',
  navItems,
  activeTab,
  onSelectTab,
  user,
  onLogout,
  pageTitle,
  pageSubtitle,
  liveLabel = 'Operations Sync Active',
  onRefresh,
  headerActions,
  children,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="dash-shell">
      {sidebarOpen && (
        <div
          className="dash-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`dash-sidebar ${sidebarOpen ? 'dash-sidebar--open' : ''}`}>
        <div className="dash-sidebar-header">
          <div className="dash-brand">
            <span
              className={`dash-brand-badge ${
                brandAccent === 'coord' ? 'dash-brand-badge--coord' : ''
              }`}
            >
              {brandIcon}
            </span>
            <div>
              <p className="dash-brand-title">{portalTitle}</p>
              <p className="dash-brand-role">{portalRoleLabel}</p>
            </div>
          </div>
        </div>

        <nav className="dash-nav" aria-label={`${portalRoleLabel} Navigation`}>
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`dash-nav-item ${isActive ? 'dash-nav-item--active' : ''}`}
                onClick={() => {
                  onSelectTab(item.id)
                  setSidebarOpen(false)
                }}
              >
                <span className="dash-nav-left">
                  <Icon size={17} />
                  <span>{item.label}</span>
                </span>
                {item.count > 0 && (
                  <span
                    className={`dash-nav-count ${
                      item.countTone === 'blue' ? 'dash-nav-count--blue' : ''
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="dash-sidebar-footer">
          <div className="dash-user-card">
            <span className="dash-user-name">{user?.name}</span>
            <span className="dash-user-meta">
              {user?.responderCode || user?.email}
            </span>
          </div>
          <Link to="/" className="dash-home-link">
            <Home size={14} />
            Portal Home
          </Link>
          <button type="button" className="dash-logout-btn" onClick={onLogout}>
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="dash-main">
        <header className="dash-topbar">
          <div className="dash-topbar-left">
            <button
              type="button"
              className="dash-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={19} />
            </button>
            <div>
              <h1 className="dash-page-title">{pageTitle}</h1>
              <p className="dash-page-sub">{pageSubtitle}</p>
            </div>
          </div>

          <div className="dash-topbar-actions">
            <span className="dash-pill-live">
              <span className="pulse-dot" />
              {liveLabel}
            </span>
            {headerActions}
            {onRefresh && (
              <button type="button" className="dash-btn" onClick={onRefresh}>
                <RefreshCw size={15} />
                Sync
              </button>
            )}
          </div>
        </header>

        <div className="dash-content">{children}</div>
      </div>
    </div>
  )
}
