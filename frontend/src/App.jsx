import { lazy, Suspense, useState, useEffect, useRef, useCallback } from "react";
import { FiCalendar } from "react-icons/fi";
import { LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
import { hasGrantedAllScopesGoogle, useGoogleLogin } from "@react-oauth/google";
import SettingsDrawer from "./components/SettingsDrawer";
import Landing from "./pages/Landing";
import { Link, Navigate, Route, Router, Routes } from "./router";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "./App.css";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase/config";
import {
  clearCalendarToken,
  loadCalendarToken,
  saveCalendarToken,
} from "./services/calendarToken";
import {
  loadHistoryEnabled,
  saveHistoryEnabled,
} from "./services/chatHistory";

// Səhifələr yalnız lazım olanda yüklənir (ilk yükləmə yüngül qalır).
// Görüşlərin hamısı chat-dədir — ayrıca Görüşlər səhifəsi yoxdur.
const Chat = lazy(() => import("./components/Chat"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));

function PageLoading() {
  return (
    <div className="app" role="status" aria-live="polite">
      <span className="sr-only">Yüklənir…</span>
      <div className="page-loading" aria-hidden="true">
        <div className="page-loading-head">
          <span className="skeleton skel-logo" />
          <span className="skeleton skel-avatar" />
        </div>
        <div className="page-loading-body">
          <div className="skeleton skel-line skel-w40" />
          <div className="skeleton skel-line" />
          <div className="skeleton skel-line skel-w80" />
          <div className="skeleton skel-line skel-w60" />
        </div>
      </div>
    </div>
  );
}

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

// Təqvim bağlantısını idarə edir: saxlama, vaxtı keçəndə təmizləmə və
// icazə varsa səssiz bərpa. Alınmasa qoşma ikonu görünür.
function useCalendarConnection(firebaseUser) {
  const [accessToken, setAccessToken] = useState(() => loadCalendarToken());
  const silentTried = useRef(false);
  const persistOk = useRef(true);
  const uidRef = useRef(firebaseUser?.uid);

  const handleTokenReceived = useCallback((token) => {
    persistOk.current = saveCalendarToken(token);
    setAccessToken(token);
  }, []);

  const handleTokenCleared = useCallback(() => {
    // Əl ilə kəsilib — səssiz bərpa cəhd edilməsin.
    silentTried.current = true;
    clearCalendarToken();
    setAccessToken(null);
  }, []);

  const silentLogin = useGoogleLogin({
    scope: CALENDAR_SCOPE,
    prompt: "none",
    onSuccess: (response) => {
      if (hasGrantedAllScopesGoogle(response, CALENDAR_SCOPE)) {
        handleTokenReceived(response.access_token);
      }
    },
    onError: () => {},
  });

  // Yeni token gələndə növbəti kəsilmədə səssiz cəhd yenidən icazəlidir.
  useEffect(() => {
    if (accessToken) silentTried.current = false;
  }, [accessToken]);

  // İstifadəçi dəyişəndə (çıxış/giriş) bayraq sıfırlanır.
  useEffect(() => {
    if (uidRef.current !== firebaseUser?.uid) {
      uidRef.current = firebaseUser?.uid;
      silentTried.current = false;
    }
  }, [firebaseUser]);

  // Giriş var, token yoxdur — bir dəfə səssiz bərpa cəhdi.
  useEffect(() => {
    if (!firebaseUser || accessToken || silentTried.current) return;
    silentTried.current = true;
    try {
      silentLogin();
    } catch {
      // Alınmasa qoşma ikonu qalır.
    }
  }, [firebaseUser, accessToken, silentLogin]);

  // Vaxtı keçmiş tokeni təmizlə — sonra səssiz cəhd işə düşür.
  useEffect(() => {
    const id = setInterval(() => {
      if (!persistOk.current) return;
      if (!loadCalendarToken()) setAccessToken(null);
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  return { accessToken, handleTokenReceived, handleTokenCleared };
}

// Giriş tələb edən səhifələrin ortaq çərçivəsi: başlıq + naviqasiya.
function AppShell({
  firebaseUser,
  accessToken,
  onTokenReceived,
  onCalendarDisconnect,
  onLoggedOut,
  theme,
  onThemeChange,
  onMenuClick,
  sidebarOpen,
  historyEnabled,
  onHistoryChange,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="app">
      <header className="chat-header">
        <div className="header-left">
          {onMenuClick && (
            <button
              type="button"
              className="icon-btn"
              onClick={onMenuClick}
              title={sidebarOpen ? "Bağla" : "Söhbətlər"}
            >
              {sidebarOpen ? <LuPanelLeftClose /> : <LuPanelLeftOpen />}
            </button>
          )}
          <Link to="/" className="logo logo-link">
            VoiceMeet
          </Link>
        </div>

        <div className="header-right">
          {!accessToken && (
            <button
              className="icon-btn nav-connect"
              onClick={() => setDrawerOpen(true)}
              title="Google Calendar-ı qoş"
            >
              <FiCalendar />
            </button>
          )}
          <SettingsDrawer
            firebaseUser={firebaseUser}
            isCalendarConnected={!!accessToken}
            onTokenReceived={onTokenReceived}
            onCalendarDisconnect={onCalendarDisconnect}
            onLoggedOut={onLoggedOut}
            theme={theme}
            onThemeChange={onThemeChange}
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            historyEnabled={historyEnabled}
            onHistoryChange={onHistoryChange}
          />
        </div>
      </header>

      <main className="chat-main">{children}</main>
    </div>
  );
}

function App() {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const { accessToken, handleTokenReceived, handleTokenCleared } =
    useCalendarConnection(firebaseUser);
  const [sidebarOpen, setSidebarOpenState] = useState(() => {
    if (typeof window !== "undefined" && window.innerWidth < 860) return false;
    try {
      return localStorage.getItem("voicemeet-sidebar") !== "closed";
    } catch {
      return true;
    }
  });
  const [historyEnabled, setHistoryEnabled] = useState(() =>
    loadHistoryEnabled()
  );

  const handleHistoryChange = (on) => {
    setHistoryEnabled(on);
    saveHistoryEnabled(on);
  };

  const setSidebarOpen = (open) => {
    setSidebarOpenState(open);
    try {
      localStorage.setItem("voicemeet-sidebar", open ? "open" : "closed");
    } catch {}
  };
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
    onTokenReceived: handleTokenReceived,
    onCalendarDisconnect: handleTokenCleared,
    onLoggedOut: handleTokenCleared,
    theme,
    onThemeChange: setTheme,
    historyEnabled,
    onHistoryChange: handleHistoryChange,
  };

  const guard = (page, shellExtra = {}) =>
    authLoading ? (
      <PageLoading />
    ) : firebaseUser ? (
      <AppShell {...shellProps} {...shellExtra}>
        {page}
      </AppShell>
    ) : (
      <Navigate to="/login" />
    );

  return (
    <Router>
      <ToastContainer
        position="bottom-right"
        autoClose={4000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        theme={theme}
      />
      <Suspense fallback={<PageLoading />}>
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
              onTokenReceived={handleTokenReceived}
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
              onTokenReceived={handleTokenReceived}
            />
          }
        />
        <Route
          path="/privacy-policy"
          element={<PrivacyPolicy theme={theme} onThemeChange={setTheme} />}
        />
        <Route
          path="/app"
          element={guard(
            <Chat
              accessToken={accessToken}
              sidebarOpen={sidebarOpen}
              onSidebarOpenChange={setSidebarOpen}
              historyEnabled={historyEnabled}
              onHistoryChange={handleHistoryChange}
            />,
            {
              onMenuClick: () => setSidebarOpen(!sidebarOpen),
              sidebarOpen,
            }
          )}
        />
        <Route path="/meetings" element={<Navigate to="/app" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
