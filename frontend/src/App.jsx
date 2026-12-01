import { useState, useEffect } from "react";
import Chat from "./components/Chat";
import SettingsDrawer from "./components/SettingsDrawer";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Meetings from "./pages/Meetings";
import Register from "./pages/Register";
import { Link, Navigate, Route, Router, Routes } from "./router";
import "./App.css";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase/config";

// Giriş tələb edən səhifələrin ortaq çərçivəsi: başlıq + naviqasiya.
function AppShell({
  firebaseUser,
  accessToken,
  onTokenReceived,
  onCalendarDisconnect,
  onLoggedOut,
  theme,
  onThemeChange,
  children,
}) {
  return (
    <div className="app">
      <header className="chat-header">
        <Link to="/" className="logo logo-link">
          VoiceMeet
        </Link>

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

      <main className="chat-main">{children}</main>
    </div>
  );
}

function App() {
  const [accessToken, setAccessToken] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState(
    () => localStorage.getItem("voicemeet-theme") || "light"
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("voicemeet-theme", theme);
  }, [theme]);

  const shellProps = {
    firebaseUser,
    accessToken,
    onTokenReceived: setAccessToken,
    onCalendarDisconnect: () => setAccessToken(null),
    onLoggedOut: () => setAccessToken(null),
    theme,
    onThemeChange: setTheme,
  };

  const guard = (page) =>
    authLoading ? (
      <div className="app app-loading">Yüklənir...</div>
    ) : firebaseUser ? (
      <AppShell {...shellProps}>{page}</AppShell>
    ) : (
      <Navigate to="/login" />
    );

  return (
    <Router>
      <Routes>
        <Route
          path="/"
          element={
            <Landing
              firebaseUser={firebaseUser}
              theme={theme}
              onThemeChange={setTheme}
            />
          }
        />
        <Route
          path="/login"
          element={
            <Login
              firebaseUser={firebaseUser}
              theme={theme}
              onThemeChange={setTheme}
            />
          }
        />
        <Route
          path="/register"
          element={
            <Register
              firebaseUser={firebaseUser}
              theme={theme}
              onThemeChange={setTheme}
            />
          }
        />
        <Route path="/app" element={guard(<Chat accessToken={accessToken} />)} />
        <Route path="/meetings" element={guard(<Meetings />)} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Router>
  );
}

export default App;
