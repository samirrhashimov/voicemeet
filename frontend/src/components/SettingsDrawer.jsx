import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useGoogleLogin } from "@react-oauth/google";
import { toast } from "react-toastify";
import { FiLogOut, FiMoon, FiSettings, FiSun, FiX } from "react-icons/fi";
import { useNavigate } from "../router";
import {
  loginWithGoogle,
  logoutFromFirebase,
} from "../firebase/authService";
import "./SettingsDrawer.css";

function SettingsDrawer({
  firebaseUser,
  isCalendarConnected,
  onTokenReceived,
  onCalendarDisconnect,
  onLoggedOut,
  theme,
  onThemeChange,
  open,
  onOpenChange,
  historyEnabled,
  onHistoryChange,
}) {
  const setOpen = onOpenChange;
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const calendarLogin = useGoogleLogin({
    scope: "https://www.googleapis.com/auth/calendar.events",
    onSuccess: (tokenResponse) => {
      onTokenReceived(tokenResponse.access_token);
      setError("");
      setLoading(false);
      toast.success("Google Calendar qoşuldu.");
    },
    onError: () => {
      setError("Google Calendar bağlantısı alınmadı.");
      setLoading(false);
    },
  });

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, setOpen]);

  const close = () => {
    setOpen(false);
    setError("");
  };

  const handleConnect = async () => {
    try {
      setLoading(true);
      setError("");

      if (!firebaseUser) {
        const { calendarAccessToken } = await loginWithGoogle();

        // Giriş pəncərəsində təqvim icazəsi də verilibsə ikinci popup lazım deyil.
        if (calendarAccessToken) {
          onTokenReceived(calendarAccessToken);
          setError("");
          setLoading(false);
          toast.success("Google Calendar qoşuldu.");
          return;
        }
      }

      calendarLogin();
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleCalendarDisconnect = () => {
    onCalendarDisconnect();
    setError("");
    toast.info("Google Calendar bağlantısı kəsildi.");
  };

  const handleLogout = async () => {
    try {
      setLoading(true);
      setError("");
      await logoutFromFirebase();
      onLoggedOut();
      setOpen(false);
      navigate("/");
      toast.info("Çıxış edildi.");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        className="icon-btn drawer-gear"
        onClick={() => setOpen(true)}
        title="Tənzimləmələr"
      >
        <FiSettings />
        {!isCalendarConnected && <span className="drawer-alert-dot" />}
      </button>

      {open &&
        createPortal(
          <>
            <div className="drawer-overlay" onClick={close} />
            <aside className="drawer">
              <div className="drawer-head">
                <h2>Tənzimləmələr</h2>
                <button className="icon-btn" onClick={close} title="Bağla">
                  <FiX />
                </button>
              </div>

              <div className="drawer-body">
                <section className="drawer-section">
                  <h3>Görünüş</h3>
                  <div className="theme-switch drawer-theme">
                    <button
                      className={theme === "light" ? "active" : ""}
                      onClick={() => onThemeChange("light")}
                    >
                      <FiSun />
                      İşıqlı
                    </button>
                    <button
                      className={theme === "dark" ? "active" : ""}
                      onClick={() => onThemeChange("dark")}
                    >
                      <FiMoon />
                      Qaranlıq
                    </button>
                  </div>
                </section>

                <section className="drawer-section">
                  <h3>Məxfilik</h3>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={historyEnabled}
                    aria-label="Mesaj keçmişi"
                    className="switch-row"
                    onClick={() => onHistoryChange(!historyEnabled)}
                  >
                    <span className="switch-text">
                      <span className="switch-title">Mesaj keçmişi</span>
                      <span className="hint">
                        Söhbətlər bu cihazda saxlanılır.
                      </span>
                    </span>
                    <span
                      className={`switch${historyEnabled ? " on" : ""}`}
                      aria-hidden="true"
                    >
                      <span className="switch-knob" />
                    </span>
                  </button>
                </section>

                <section className="drawer-section">
                  <h3>Google Calendar</h3>
                  <p className="drawer-status">
                    <span
                      className={`drawer-dot ${isCalendarConnected ? "on" : "off"}`}
                    />
                    {isCalendarConnected ? "Qoşulub" : "Qoşulmayıb"}
                  </p>
                  {!isCalendarConnected && (
                    <p className="hint">Görüş yaratmaq üçün təqvimini qoş.</p>
                  )}
                  {isCalendarConnected ? (
                    <button
                      className="btn btn-ghost drawer-btn"
                      onClick={handleCalendarDisconnect}
                    >
                      Bağlantını kəs
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary drawer-btn"
                      onClick={handleConnect}
                      disabled={loading}
                    >
                      {loading && (
                        <span className="btn-spinner" aria-hidden="true" />
                      )}
                      Təqvimi qoş
                    </button>
                  )}
                </section>

                <section className="drawer-section">
                  <h3>Hesab</h3>
                  <p className="drawer-email">{firebaseUser?.email}</p>
                  <button
                    className="btn btn-ghost drawer-btn"
                    onClick={handleLogout}
                    disabled={loading}
                  >
                    {loading ? (
                      <span className="btn-spinner" aria-hidden="true" />
                    ) : (
                      <FiLogOut />
                    )}
                    Çıxış
                  </button>
                </section>

                {error && <p className="drawer-error">{error}</p>}
              </div>
            </aside>
          </>,
          document.body
        )}
    </>
  );
}

export default SettingsDrawer;
