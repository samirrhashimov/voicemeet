import { Link, usePath } from "../router";
import SettingsDrawer from "./SettingsDrawer";

// Tətbiqin daxili səhifələri üçün ümumi başlıq: loqo, naviqasiya, ayarlar.
export default function AppHeader({
  firebaseUser,
  accessToken,
  onTokenReceived,
  onCalendarDisconnect,
  onLoggedOut,
  theme,
  onThemeChange,
}) {
  const pathname = usePath().split("?")[0];

  return (
    <header className="chat-header">
      <Link to="/" className="logo logo-link">
        VoiceMeet
      </Link>

      <nav className="app-nav" aria-label="Əsas naviqasiya">
        <Link
          to="/app"
          className={`app-nav-link${pathname === "/app" ? " active" : ""}`}
        >
          Söhbət
        </Link>
        <Link
          to="/meetings"
          className={`app-nav-link${pathname === "/meetings" ? " active" : ""}`}
        >
          Görüşlərim
        </Link>
      </nav>

      <div className="header-right">
        <SettingsDrawer
          firebaseUser={firebaseUser}
          isCalendarConnected={!!accessToken}
          onTokenReceived={onTokenReceived}
          onCalendarDisconnect={onCalendarDisconnect}
          onLoggedOut={onLoggedOut}
          theme={theme}
          onThemeChange={onThemeChange}
        />
      </div>
    </header>
  );
}
