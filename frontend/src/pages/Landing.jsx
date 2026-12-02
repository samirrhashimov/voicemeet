import { useEffect, useState } from "react";
import { FiMoon, FiSun } from "react-icons/fi";
import { Link } from "../router";
import "./Landing.css";

const DEMO_SCENARIOS = [
  {
    text: "Sabah saat 10-da Elvinlə ofisdə görüş təyin et",
    card: { date: "Sabah, 10:00", duration: "60 dəq", participant: "Elvin", place: "Ofis" },
  },
  {
    text: "Cümə saat 3-də Aysel ilə Zoom görüşü yarat",
    card: { date: "Cümə, 15:00", duration: "45 dəq", participant: "Aysel", place: "Zoom" },
  },
  {
    text: "Bazar ertəsi saat 2-də komanda ilə Meet iclası planla",
    card: { date: "B.e., 14:00", duration: "30 dəq", participant: "Komanda", place: "Google Meet" },
  },
  {
    text: "Axşam saat 6-da Anarla kafedə görüş təyin et",
    card: { date: "Bu gün, 18:00", duration: "60 dəq", participant: "Anar", place: "Kafe" },
  },
];

const TYPE_MS = 42;
const ANALYZE_MS = 800;
const HOLD_MS = 3000;
const EXIT_MS = 320;

function LandingDemo() {
  const [reduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ===
        true
  );
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState(() =>
    reduced ? DEMO_SCENARIOS[0].text.length : 0
  );
  const [phase, setPhase] = useState(() => (reduced ? "card" : "typing"));
  const [leaving, setLeaving] = useState(false);

  const scenario = DEMO_SCENARIOS[index];

  useEffect(() => {
    if (reduced) return;
    if (phase === "typing") {
      if (typed < scenario.text.length) {
        const t = setTimeout(() => setTyped((v) => v + 1), TYPE_MS);
        return () => clearTimeout(t);
      }
      const t = setTimeout(() => setPhase("analyzing"), 400);
      return () => clearTimeout(t);
    }
    if (phase === "analyzing") {
      const t = setTimeout(() => setPhase("card"), ANALYZE_MS);
      return () => clearTimeout(t);
    }
    if (phase === "card" && !leaving) {
      const t = setTimeout(() => setLeaving(true), HOLD_MS);
      return () => clearTimeout(t);
    }
    if (phase === "card" && leaving) {
      const t = setTimeout(() => {
        setIndex((i) => (i + 1) % DEMO_SCENARIOS.length);
        setTyped(0);
        setPhase("typing");
        setLeaving(false);
      }, EXIT_MS);
      return () => clearTimeout(t);
    }
  }, [typed, phase, leaving, index, reduced, scenario.text.length]);

  return (
    <div className="landing-mock">
      <div className="landing-mock-chat" aria-hidden="true">
        <div className="landing-mock-user">
          {scenario.text.slice(0, typed)}
          {phase !== "card" && <span className="typing-cursor" />}
        </div>

        {phase === "analyzing" && (
          <div className="landing-mock-analyzing">
            <span />
            <span />
            <span />
          </div>
        )}

        {phase === "card" && (
          <div className={`landing-mock-card ${leaving ? "is-leaving" : ""}`}>
            <p className="landing-mock-title">Görüş kartı</p>
            <dl>
              <div>
                <dt>Tarix</dt>
                <dd>{scenario.card.date}</dd>
              </div>
              <div>
                <dt>Müddət</dt>
                <dd>{scenario.card.duration}</dd>
              </div>
              <div>
                <dt>İştirakçı</dt>
                <dd>{scenario.card.participant}</dd>
              </div>
              <div>
                <dt>Ünvan</dt>
                <dd>{scenario.card.place}</dd>
              </div>
            </dl>
            <span className="landing-mock-btn">Təsdiqlə</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Landing({ firebaseUser, theme, onThemeChange }) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Link to="/" className="landing-logo">
          VoiceMeet
        </Link>

        <div className="landing-nav-actions">
          <button
            className="icon-btn"
            onClick={() =>
              onThemeChange(theme === "light" ? "dark" : "light")
            }
            title={theme === "light" ? "Qaranlıq tema" : "İşıqlı tema"}
          >
            {theme === "light" ? <FiMoon /> : <FiSun />}
          </button>

          {firebaseUser ? (
            <Link to="/app" className="btn btn-primary landing-cta">
              Tətbiqə keç
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost landing-cta">
                Daxil ol
              </Link>
              <Link to="/register" className="btn btn-primary landing-cta">
                Pulsuz başla
              </Link>
            </>
          )}
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <h1>
              Sadəcə <span className="hl">danış</span>,
              <br /> görüşün hazır olsun.
            </h1>
            <p>
              VoiceMeet sənin dediklərini anlayır, Google Calendar-da
              görüş yaradır.
            </p>
            <div className="landing-hero-actions">
              <Link
                to={firebaseUser ? "/app" : "/register"}
                className="btn btn-primary btn-lg"
              >
                İndi sına
              </Link>
              <a href="#nece-isleyir" className="landing-secondary">
                Necə işləyir?
              </a>
            </div>
          </div>

          <LandingDemo />
        </section>

        <section id="nece-isleyir" className="landing-steps">
          <h2>Üç addım və görüş hazırdır</h2>
          <ol>
            <li>
              <span className="step-no">01</span>
              <h3>De və ya yaz</h3>
              <p>
                Mikrofonu bas və de: “Cümə saat 3-də Aysel ilə Zoom
                görüşü”.
              </p>
            </li>
            <li>
              <span className="step-no">02</span>
              <h3>Yoxla</h3>
              <p>
                Bir şey əskikdirsə VoiceMeet bunu təyin edir və səndən
                əskik məlumatı soruşur. Sən yalnız hazır görüş kartını
                yoxlayırsan.
              </p>
            </li>
            <li>
              <span className="step-no">03</span>
              <h3>Təsdiqlə</h3>
              <p>
                Bir kliklə tədbir Calendar-a düşür. Dəvət göndərilir,
                Meet linki yaranır.
              </p>
            </li>
          </ol>
        </section>

        <section id="imkanlar" className="landing-features">
          <h2>Nə bacarır?</h2>
          <ul>
            <li>
              <h3>Azərbaycan dilində səsli idarə</h3>
              <p>
                Sərbəst danış. Tarix, saat, iştirakçı və platformanı
                özü seçir.
              </p>
            </li>
            <li>
              <h3>Ağıllı dəqiqləşdirmə</h3>
              <p>
                Saat və ya e-poçt əskikdirsə, konkret sualla soruşur.
              </p>
            </li>
            <li>
              <h3>Google Calendar + Meet</h3>
              <p>
                Tədbiri yaradır, dəvəti göndərir, Meet linkini hazır
                edir. Sən heç nəyə toxunmursan.
              </p>
            </li>
            <li>
              <h3>Görüş tarixçəsi</h3>
              <p>
                “Görüşlərim” yaz. Yaxınlaşan görüşləri və son
                fəaliyyəti dərhal gör.
              </p>
            </li>
          </ul>
        </section>

        <section className="landing-final">
          <h2>İlk görüşünü səslə yarat</h2>
          <p>Qeydiyyat bir dəqiqə çəkir. Google hesabın kifayətdir.</p>
          <Link
            to={firebaseUser ? "/app" : "/register"}
            className="btn btn-light btn-lg"
          >
            {firebaseUser ? "Tətbiqə keç" : "Pulsuz başla"}
          </Link>
        </section>
      </main>
      <footer className="landing-footer">
        <span>© 2026 VoiceMeet</span>
        <Link to="/privacy-policy">Məxfilik siyasəti</Link>
      </footer>
    </div>
  );
}

export default Landing;
