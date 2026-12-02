import { useState } from "react";
import { FiCheck, FiMoon, FiSun } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { Link, Navigate, useNavigate } from "../router";
import { toast } from "react-toastify";
import {
  loginWithEmail,
  loginWithGoogle,
  translateAuthError,
} from "../firebase/authService";
import { isValidEmail } from "../services/validation";
import "./Auth.css";

function Login({ firebaseUser, theme, onThemeChange, onTokenReceived }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (firebaseUser) return <Navigate to="/app" />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("E-poçt və şifrəni daxil edin.");
      return;
    }

    if (!isValidEmail(email)) {
      setError("E-poçt ünvanı düzgün formatda deyil.");
      return;
    }

    setLoading(true);
    try {
      await loginWithEmail(email, password);
      toast.success("Xoş gəldin!");
      navigate("/app");
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError("");
    setLoading(true);
    try {
      const { calendarAccessToken } = await loginWithGoogle();
      if (calendarAccessToken) onTokenReceived?.(calendarAccessToken);
      toast.success("Xoş gəldin!");
      navigate("/app");
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <header className="auth-top">
        <Link to="/" className="auth-logo">
          VoiceMeet
        </Link>
        <button
          className="icon-btn"
          onClick={() => onThemeChange(theme === "light" ? "dark" : "light")}
          title={theme === "light" ? "Qaranlıq tema" : "İşıqlı tema"}
        >
          {theme === "light" ? <FiMoon /> : <FiSun />}
        </button>
      </header>

      <div className="auth-wrap">
        <div className="auth-side">
          <h1>Yenidən xoş gəldin.</h1>
          <p>
            Daxil ol və de. Dediklərin avtomatik təqvimə düşür.
          </p>
          <ul>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              Azərbaycan dilində səsli idarə
            </li>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              Avtomatik Meet linki və dəvətlər
            </li>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              Bütün görüşlərin bir tarixçədə
            </li>
          </ul>
        </div>

        <div className="auth-card">
          <h2>Daxil ol</h2>
          <p className="auth-sub">Bir addımla görüşlərinə qayıt.</p>

          <form onSubmit={handleSubmit}>
            <label>
              E-poçt
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="sen@nümunə.az"
                autoComplete="email"
              />
            </label>
            <label>
              Şifrə
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                autoComplete="current-password"
              />
            </label>

            {error && <p className="auth-error">{error}</p>}

            <button
              type="submit"
              className="btn btn-primary auth-submit"
              disabled={loading}
            >
              {loading && (
                <span className="btn-spinner" aria-hidden="true" />
              )}
              Daxil ol
            </button>
          </form>

          <div className="auth-divider">və ya</div>

          <button
            className="btn btn-ghost auth-google"
            onClick={handleGoogle}
            disabled={loading}
          >
            <FcGoogle />
            Google ilə davam et
          </button>

          <p className="auth-switch">
            Hesabın yoxdur? <Link to="/register">Qeydiyyatdan keç</Link>
          </p>
          <p className="auth-switch">
            <Link to="/privacy-policy">Məxfilik siyasəti</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;
