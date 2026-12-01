import { useCallback, useEffect, useRef, useState } from "react";
import { FiEdit2, FiTrash2, FiRefreshCw } from "react-icons/fi";

import { Link } from "../router";
import { auth } from "../firebase/config";
import {
  deleteMeetingById,
  getMeetingsRemote,
  isBackendUnreachable,
  updateMeetingById,
} from "../services/api";
import "./Meetings.css";

const PLATFORMS = ["Google Meet", "Zoom", "Microsoft Teams"];

function formatDate(date) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return date || "—";
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

function friendlyError(error) {
  if (isBackendUnreachable(error)) {
    return "Backend-ə qoşulmaq mümkün olmadı. Serverin işlədiyini yoxla (localhost:3001).";
  }
  if (error.status === 401) return "Sessiyanın vaxtı bitib. Yenidən daxil ol.";
  if (error.status === 503) {
    return "Verilənlər bazası (Firestore) hazırda aktiv deyil. Backend konfiqurasiyasını yoxla.";
  }
  if (Array.isArray(error.data?.errors) && error.data.errors.length > 0) {
    return error.data.errors.join(" ");
  }
  return error.message || "Gözlənilməz xəta baş verdi.";
}

// Frontend validasiyası backend qaydaları ilə eynidir.
function validateForm(form) {
  const errors = {};
  if (!form.title.trim()) errors.title = "Başlıq boş ola bilməz.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) errors.date = "Tarix seçin.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) errors.time = "Saat seçin.";
  const duration = Number(form.duration);
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
    errors.duration = "Müddət 5 ilə 480 dəqiqə arasında olmalıdır.";
  }
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = "E-poçt ünvanı düzgün deyil.";
  }
  return errors;
}

function Meetings() {
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [meetings, setMeetings] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((type, text) => {
    setToast({ type, text });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const getIdToken = () => auth.currentUser.getIdToken();

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const data = await getMeetingsRemote(await getIdToken());
      setMeetings(data.meetings || []);
      setStatus("ready");
    } catch (error) {
      setLoadError(friendlyError(error));
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="meetings-page" aria-labelledby="meetings-title">
      <div className="meetings-head">
        <div>
          <h1 id="meetings-title">Görüşlərim</h1>
          <p className="meetings-sub">Yaratdığın görüşləri bura baxıb dəyişə və ya silə bilərsən.</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost meetings-refresh"
          onClick={load}
          disabled={status === "loading"}
        >
          <FiRefreshCw aria-hidden="true" /> Yenilə
        </button>
      </div>

      {status === "loading" && (
        <div className="meetings-list" aria-busy="true" aria-label="Yüklənir">
          {[0, 1, 2].map((i) => (
            <div key={i} className="meeting-card skeleton" />
          ))}
        </div>
      )}

      {status === "error" && (
        <div className="meetings-state meetings-state-error" role="alert">
          <h2>Görüşləri yükləmək mümkün olmadı</h2>
          <p>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={load}>
            Yenidən cəhd et
          </button>
        </div>
      )}

      {status === "ready" && meetings.length === 0 && (
        <div className="meetings-state">
          <h2>Hələ görüşün yoxdur</h2>
          <p>Söhbətdə cümlə yaz və ya səsləndir, görüş burada görünəcək.</p>
          <Link to="/app" className="btn btn-primary meetings-cta">
            Görüş yarat
          </Link>
        </div>
      )}

      {status === "ready" && meetings.length > 0 && (
        <ul className="meetings-list">
          {meetings.map((m) => (
            <li key={m.id} className="meeting-card">
              <div className="meeting-main">
                <h3>
                  {m.title || "Görüş"}
                  {m.status === "demo" && <span className="meeting-badge">DEMO</span>}
                </h3>
                <p className="meeting-when">
                  {formatDate(m.date)} · {m.time || "—"} · {m.duration || "—"} dəq
                </p>
                <p className="meeting-meta">
                  {[m.participant, m.platform, m.location].filter(Boolean).join(" · ") ||
                    "Əlavə məlumat yoxdur"}
                </p>
                {(m.meetLink || m.calendarLink) && (
                  <p className="meeting-links">
                    {m.meetLink && (
                      <a href={m.meetLink} target="_blank" rel="noreferrer">Meet linki</a>
                    )}
                    {m.calendarLink && (
                      <a href={m.calendarLink} target="_blank" rel="noreferrer">Calendar-da aç</a>
                    )}
                  </p>
                )}
              </div>
              <div className="meeting-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditing(m)}
                  aria-label={`${m.title || "Görüş"} görüşünü dəyiş`}
                >
                  <FiEdit2 aria-hidden="true" /> Dəyiş
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-danger"
                  onClick={() => setDeleting(m)}
                  aria-label={`${m.title || "Görüş"} görüşünü sil`}
                >
                  <FiTrash2 aria-hidden="true" /> Sil
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <EditDialog
          meeting={editing}
          onCancel={() => setEditing(null)}
          onSave={async (fields) => {
            const data = await updateMeetingById(
              editing.id,
              fields,
              await getIdToken()
            );
            setMeetings((list) =>
              list.map((x) => (x.id === editing.id ? { ...x, ...data.meeting } : x))
            );
            setEditing(null);
            notify("success", "Görüş yeniləndi.");
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          meeting={deleting}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await deleteMeetingById(deleting.id, await getIdToken());
              setMeetings((list) => list.filter((x) => x.id !== deleting.id));
              notify("success", "Görüş silindi.");
            } catch (error) {
              notify("error", friendlyError(error));
            } finally {
              setDeleting(null);
            }
          }}
        />
      )}

      {toast && (
        <div className={`meetings-toast ${toast.type}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      )}
    </section>
  );
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ConfirmDialog({ meeting, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const needsCalendarNote = meeting.status !== "demo";

  return (
    <Modal title="Görüşü silmək istəyirsən?" onClose={busy ? () => {} : onCancel}>
      <p>
        <strong>{meeting.title || "Görüş"}</strong> ({formatDate(meeting.date)} {meeting.time}) silinəcək.
      </p>
      {needsCalendarNote && (
        <p className="modal-note">
          Görüş yalnız VoiceMeet siyahısından silinir. Google Calendar-dakı tədbir qalır,
          onu Calendar-da özün silə bilərsən.
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Ləğv et
        </button>
        <button
          type="button"
          className="btn btn-primary btn-danger-solid"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
          }}
        >
          {busy ? "Silinir..." : "Bəli, sil"}
        </button>
      </div>
    </Modal>
  );
}

function EditDialog({ meeting, onCancel, onSave }) {
  const [form, setForm] = useState({
    title: meeting.title || "",
    date: meeting.date || "",
    time: meeting.time || "",
    duration: String(meeting.duration || ""),
    participant: meeting.participant || "",
    email: meeting.email || "",
    platform: meeting.platform || "",
    location: meeting.location || "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  // Onlayn platforma ilə fiziki ünvan bir-birini istisna edir.
  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((f) => {
      const next = { ...f, [field]: value };
      if (field === "platform" && value) next.location = "";
      if (field === "location" && value.trim()) next.platform = "";
      return next;
    });
  };

  async function submit(e) {
    e.preventDefault();
    const found = validateForm(form);
    setErrors(found);
    setFormError("");
    if (Object.keys(found).length > 0) return;

    // Yalnız dəyişən sahələr göndərilir (köhnə görüşün keçmiş tarixi problem yaratmasın).
    const next = {
      title: form.title.trim(),
      date: form.date,
      time: form.time,
      duration: Number(form.duration),
      participant: form.participant.trim() || null,
      email: form.email.trim() || null,
      platform: form.platform || null,
      location: form.location.trim() || null,
    };
    const changes = {};
    for (const [key, value] of Object.entries(next)) {
      if (value !== (meeting[key] ?? null)) changes[key] = value;
    }

    if (Object.keys(changes).length === 0) {
      setFormError("Heç nə dəyişməyib.");
      return;
    }

    setBusy(true);
    try {
      await onSave(changes);
    } catch (error) {
      setFormError(friendlyError(error));
      setBusy(false);
    }
  }

  const field = (name, label, input) => (
    <label className={errors[name] ? "has-error" : ""}>
      {label}
      {input}
      {errors[name] && <span className="field-error">{errors[name]}</span>}
    </label>
  );

  return (
    <Modal title="Görüşü dəyiş" onClose={busy ? () => {} : onCancel}>
      <form onSubmit={submit} noValidate className="edit-form">
        {field("title", "Başlıq", <input value={form.title} onChange={set("title")} maxLength={120} />)}
        <div className="edit-row">
          {field("date", "Tarix", <input type="date" value={form.date} onChange={set("date")} />)}
          {field("time", "Saat", <input type="time" value={form.time} onChange={set("time")} />)}
        </div>
        {field(
          "duration",
          "Müddət (dəqiqə)",
          <input type="number" min="5" max="480" value={form.duration} onChange={set("duration")} />
        )}
        {field("participant", "İştirakçı", <input value={form.participant} onChange={set("participant")} maxLength={80} />)}
        {field("email", "E-poçt", <input type="email" value={form.email} onChange={set("email")} />)}
        {field(
          "platform",
          "Onlayn platforma",
          <select value={form.platform} onChange={set("platform")}>
            <option value="">—</option>
            {PLATFORMS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
        {field("location", "Fiziki ünvan (platforma ilə birlikdə olmur)", <input value={form.location} onChange={set("location")} maxLength={200} />)}

        {meeting.status !== "demo" && (
          <p className="modal-note">
            Dəyişiklik VoiceMeet siyahısında saxlanılır. Google Calendar-dakı tədbir avtomatik
            yenilənmir.
          </p>
        )}
        {formError && <p className="field-error" role="alert">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Ləğv et
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saxlanılır..." : "Yadda saxla"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default Meetings;
