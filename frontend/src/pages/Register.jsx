import { useState } from "react";
import { FiCheck, FiMoon, FiSun } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { Link, Navigate, useNavigate } from "../router";
import { toast } from "react-toastify";
import {
  registerWithEmail,
  loginWithGoogle,
  translateAuthError,
} from "../firebase/authService";
import { isValidEmail } from "../services/validation";
import "./Auth.css";

function Register({ firebaseUser, theme, onThemeChange, onTokenReceived }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (firebaseUser) return <Navigate to="/app" />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!name.trim() || !email.trim() || !password) {
      setError("Bütün xanaları doldurun.");
      return;
    }

    if (!isValidEmail(email)) {
      setError("E-poçt ünvanı düzgün formatda deyil.");
      return;
    }

    if (password.length < 6) {
      setError("Şifrə ən azı 6 simvol olmalıdır.");
      return;
    }

    setLoading(true);
    try {
      await registerWithEmail(name, email, password);
      toast.success("Hesabın yaradıldı. Xoş gəldin!");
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
      toast.success("Hesabın yaradıldı. Xoş gəldin!");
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
          <h1>Bir dəqiqəyə ilk görüşün hazır.</h1>
          <p>
            Qeydiyyatdan keç, Calendar-ı qoş, danış. Qalanını
            VoiceMeet həll edir.
          </p>
          <ul>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              Pulsuz başla, kart lazım deyil
            </li>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              Google hesabı ilə bir kliklə giriş
            </li>
            <li>
              <span className="auth-check">
                <FiCheck />
              </span>
              “Sabah 10-da görüş təyin et”. Vəssalam.
            </li>
          </ul>
        </div>

        <div className="auth-card">
          <h2>Qeydiyyat</h2>
          <p className="auth-sub">Pulsuz hesab yarat. Bir dəqiqə çəkir.</p>

          <form onSubmit={handleSubmit}>
            <label>
              Ad Soyad
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aysel Məmmədova"
                autoComplete="name"
              />
            </label>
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
                placeholder="Ən azı 6 simvol"
                autoComplete="new-password"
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
              Hesab yarat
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
            Artıq hesabın var? <Link to="/login">Daxil ol</Link>
          </p>
          <p className="auth-switch">
            <Link to="/privacy-policy">Məxfilik siyasəti</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Register;
