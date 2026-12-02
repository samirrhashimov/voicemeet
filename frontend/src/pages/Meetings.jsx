import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { FiAlertTriangle, FiCalendar } from "react-icons/fi";
import { Link } from "../router";
import { validateMeetingForm } from "../services/validation";
import { syncCalendarDelete, syncCalendarUpdate } from "../services/calendarSync";
import {
  deleteMeetingRemote,
  getMeetingByIdRemote,
  getMeetingsRemote,
  isBackendUnreachable,
  updateMeetingByIdRemote,
} from "../services/api";
import { auth } from "../firebase/config";
import {
  deleteMeeting,
  getMeetingById,
  getMeetings,
  updateMeeting,
} from "../firebase/meetingService";
import "./Meetings.css";

const EDITABLE_FIELDS = [
  "title",
  "date",
  "time",
  "duration",
  "participant",
  "email",
  "platform",
  "location",
];

const PLATFORMS = ["Google Meet", "Zoom", "Microsoft Teams"];

// Backend əlçatmazdırsa və ya Firestore-u qoşulmayıbsa (503)
// birbaşa Firestore rejiminə keçirik — Chat-dakı qayda ilə eyni.
const shouldUseLocal = (error) =>
  isBackendUnreachable(error) || error?.status === 503;

const meetingTime = (meeting) =>
  new Date(`${meeting.date}T${meeting.time || "00:00"}:00+04:00`);

function splitMeetings(meetings) {
  const now = new Date();
  const upcoming = [];
  const past = [];

  for (const meeting of meetings || []) {
    const at = meetingTime(meeting);

    if (Number.isNaN(at.getTime()) || at >= now) {
      upcoming.push(meeting);
    } else {
      past.push(meeting);
    }
  }

  const key = (m) => `${m.date || ""}T${m.time || ""}`;

  upcoming.sort((a, b) => key(a).localeCompare(key(b)));
  past.sort((a, b) => key(b).localeCompare(key(a)));

  return { upcoming, past };
}

function normalizeField(field, value) {
  if (field === "duration") {
    if (value === "" || value == null) return null;
    return Number(value);
  }

  return value === "" ? null : (value ?? null);
}

// PUT-a yalnız dəyişən sahələr göndərilir.
function diffChanges(original, form) {
  const changes = {};

  for (const field of EDITABLE_FIELDS) {
    const next = normalizeField(field, form[field]);
    const prev = original[field] ?? null;

    if (next !== prev) {
      changes[field] = next;
    }
  }

  return changes;
}

function Meetings() {
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      let data;

      try {
        const idToken = await auth.currentUser?.getIdToken();
        ({ meetings: data } = await getMeetingsRemote(idToken));
      } catch (backendError) {
        if (!shouldUseLocal(backendError)) {
          throw backendError;
        }

        data = await getMeetings();
      }

      setMeetings(data || []);
    } catch (err) {
      setError(err.message || "Görüşləri yükləmək mümkün olmadı.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const openDetail = async (id) => {
    if (detailLoading) return;

    setSelectedId(id);
    setDetail(null);
    setDetailError("");
    setEditing(false);
    setForm(null);
    setSaveError("");
    setConfirmingDelete(false);
    setDetailLoading(true);

    try {
      let meeting;

      try {
        const idToken = await auth.currentUser?.getIdToken();
        ({ meeting } = await getMeetingByIdRemote(id, idToken));
      } catch (backendError) {
        if (!shouldUseLocal(backendError)) {
          throw backendError;
        }

        meeting = await getMeetingById(id);
      }

      setDetail(meeting);
    } catch (err) {
      setDetailError(err.message || "Görüşü açmaq mümkün olmadı.");
    } finally {
      setDetailLoading(false);
    }
  };

  const startEdit = () => {
    if (!detail) return;

    const initial = {};

    for (const field of EDITABLE_FIELDS) {
      initial[field] = detail[field] ?? "";
    }

    setForm(initial);
    setSaveError("");
    setEditing(true);
  };

  // Platforma ilə fiziki ünvan bir-birini istisna edir (backend-lə eyni qayda).
  const handleFormChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };

      if (field === "platform" && value) next.location = "";
      if (field === "location" && value) next.platform = "";

      return next;
    });
  };

  const saveEdit = async () => {
    if (saving || !detail || !form) return;

    const changes = diffChanges(detail, form);

    if (Object.keys(changes).length === 0) {
      setSaveError("Dəyişiklik yoxdur.");
      return;
    }

    const validationError = validateMeetingForm({ ...detail, ...changes });

    if (validationError) {
      setSaveError(validationError);
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      let saved;

      try {
        const idToken = await auth.currentUser?.getIdToken();
        ({ meeting: saved } = await updateMeetingByIdRemote(
          detail.id,
          changes,
          idToken
        ));
      } catch (backendError) {
        if (!shouldUseLocal(backendError)) {
          throw backendError;
        }

        saved = await updateMeeting(detail.id, changes);
      }

      const sync = await syncCalendarUpdate(detail, changes);

      setDetail(saved);
      setMeetings((prev) =>
        prev.map((item) =>
          item.id === saved.id ? { ...item, ...saved } : item
        )
      );
      setEditing(false);
      setForm(null);

      if (sync.status === "ok") {
        toast.success("Dəyişikliklər yadda saxlanıldı və Google Calendar yeniləndi.");
      } else if (sync.status === "no-token" || sync.status === "error") {
        toast.success("Dəyişikliklər yadda saxlanıldı.");
        toast.warning(sync.message);
      } else {
        toast.success("Dəyişikliklər yadda saxlanıldı.");
      }
    } catch (err) {
      toast.error(err.message || "Dəyişiklikləri yadda saxlamaq olmadı.");
    } finally {
      setSaving(false);
    }
  };

  const removeMeeting = async () => {
    if (deleting || !detail) return;

    setDeleting(true);
    setDetailError("");

    try {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        await deleteMeetingRemote(detail.id, idToken);
      } catch (backendError) {
        if (!shouldUseLocal(backendError)) {
          throw backendError;
        }

        await deleteMeeting(detail.id);
      }

      const sync = await syncCalendarDelete(detail);

      setMeetings((prev) => prev.filter((item) => item.id !== detail.id));
      setSelectedId(null);
      setDetail(null);
      setConfirmingDelete(false);

      if (sync.status === "ok") {
        toast.success("Görüş silindi və Google Calendar-dan çıxarıldı.");
      } else if (sync.status === "no-token" || sync.status === "error") {
        toast.success("Görüş silindi.");
        toast.warning(sync.message);
      } else {
        toast.success("Görüş silindi.");
      }
    } catch (err) {
      toast.error(err.message || "Görüşü silmək mümkün olmadı.");
    } finally {
      setDeleting(false);
    }
  };

  const { upcoming, past } = splitMeetings(meetings);

  return (
    <div className="meetings-page">
      <div className="meetings-head">
        <div>
          <h1>Görüşlərim</h1>
          {!loading && !error && meetings.length > 0 && (
            <p>{meetings.length} görüş</p>
          )}
        </div>
        <button
          className="btn btn-ghost"
          onClick={loadList}
          disabled={loading}
        >
          {loading && <span className="btn-spinner" aria-hidden="true" />}
          Yenilə
        </button>
      </div>

      {loading && <MeetingsSkeleton />}

      {!loading && error && (
        <ErrorBlock message={error} onRetry={loadList} />
      )}

      {!loading && !error && meetings.length === 0 && <MeetingsEmpty />}

      {!loading && !error && meetings.length > 0 && (
        <div className="meetings-layout">
          <div>
            <p className="meetings-group-title">Yaxınlaşan görüşlər</p>
            {upcoming.length === 0 ? (
              <p className="hint">Yaxınlaşan görüş yoxdur.</p>
            ) : (
              <div className="meeting-list">
                {upcoming.map((meeting) => (
                  <MeetingRow
                    key={meeting.id}
                    meeting={meeting}
                    selected={meeting.id === selectedId}
                    onOpen={openDetail}
                  />
                ))}
              </div>
            )}

            {past.length > 0 && (
              <>
                <p className="meetings-group-title">Keçmiş görüşlər</p>
                <div className="meeting-list">
                  {past.map((meeting) => (
                    <MeetingRow
                      key={meeting.id}
                      meeting={meeting}
                      selected={meeting.id === selectedId}
                      onOpen={openDetail}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div>
            {detailLoading && <DetailSkeleton />}

            {!detailLoading && detailError && (
              <ErrorBlock
                message={detailError}
                onRetry={() => openDetail(selectedId)}
              />
            )}

            {!detailLoading && !detailError && !detail && (
              <div className="card">
                <h3>Görüş detalı</h3>
                <p className="hint">
                  Baxmaq, düzəliş etmək və ya silmək üçün siyahıdan görüş seçin.
                </p>
              </div>
            )}

            {!detailLoading && !detailError && detail && !editing && (
              <MeetingDetail
                meeting={detail}
                deleting={deleting}
                confirmingDelete={confirmingDelete}
                onEdit={startEdit}
                onAskDelete={() => setConfirmingDelete(true)}
                onCancelDelete={() => setConfirmingDelete(false)}
                onConfirmDelete={removeMeeting}
              />
            )}

            {!detailLoading && !detailError && detail && editing && form && (
              <MeetingEditForm
                form={form}
                saving={saving}
                saveError={saveError}
                onChange={handleFormChange}
                onSave={saveEdit}
                onCancel={() => {
                  setEditing(false);
                  setForm(null);
                  setSaveError("");
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MeetingsSkeleton() {
  return (
    <>
      <span className="sr-only" role="status">
        Görüşlər yüklənir...
      </span>
      <div className="meetings-layout" aria-hidden="true">
        <div>
          <div className="skeleton skel-title" />
          <div className="meeting-list">
            {[0, 1, 2].map((index) => (
              <div key={index} className="meeting-item">
                <span className="skeleton skel-line skel-w80" />
                <span className="skeleton skel-line skel-w60" />
                <span className="skeleton skel-line skel-w40" />
              </div>
            ))}
          </div>
        </div>
        <DetailSkeleton />
      </div>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="card" aria-hidden="true">
      <div className="skeleton skel-line skel-w40" />
      <div className="skeleton skel-line" />
      <div className="skeleton skel-line skel-w80" />
      <div className="skeleton skel-line skel-w60" />
    </div>
  );
}

function MeetingsEmpty() {
  return (
    <div className="card meetings-empty">
      <span className="card-icon">
        <FiCalendar />
      </span>
      <h3>Hələ görüş yoxdur</h3>
      <p className="hint">İlk görüşünü səslə yarat — bir dəqiqə çəkir.</p>
      <Link to="/app" className="btn btn-primary">
        Görüş yarat
      </Link>
    </div>
  );
}

function ErrorBlock({ message, onRetry }) {
  return (
    <div className="card meetings-error-card">
      <span className="card-icon danger">
        <FiAlertTriangle />
      </span>
      <p>{message}</p>
      {onRetry && (
        <button className="btn btn-ghost" onClick={onRetry}>
          Yenidən cəhd et
        </button>
      )}
    </div>
  );
}

function MeetingRow({ meeting, selected, onOpen }) {
  return (
    <button
      type="button"
      className={`meeting-item meeting-row${selected ? " selected" : ""}`}
      aria-current={selected ? "true" : undefined}
      onClick={() => onOpen(meeting.id)}
    >
      <strong>
        {meeting.title || `${meeting.participant || "İştirakçı"} ilə görüş`}
        {meeting.status && (
          <span
            className={`status-pill ${meeting.status === "demo" ? "demo" : "created"}`}
          >
            {meeting.status === "demo" ? "DEMO" : "YARADILDI"}
          </span>
        )}
      </strong>
      <span>
        {meeting.date}, {meeting.time}
        {meeting.duration ? ` (${meeting.duration} dəq)` : ""}
      </span>
      <span>
        {meeting.participant}
        {meeting.email ? ` (${meeting.email})` : ""}
      </span>
      <span>{meeting.location || meeting.platform || ""}</span>
    </button>
  );
}

function MeetingDetail({
  meeting,
  deleting,
  confirmingDelete,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>{meeting.title || "Görüş"}</h3>
        {meeting.status && (
          <span
            className={`status-pill ${meeting.status === "demo" ? "demo" : "created"}`}
          >
            {meeting.status === "demo" ? "DEMO" : "YARADILDI"}
          </span>
        )}
      </div>

      <dl className="detail-grid">
        <dt>Tarix</dt>
        <dd>{meeting.date || "—"}</dd>
        <dt>Saat</dt>
        <dd>
          {meeting.time || "—"}
          {meeting.duration ? ` (${meeting.duration} dəq)` : ""}
        </dd>
        <dt>İştirakçı</dt>
        <dd>{meeting.participant || "—"}</dd>
        <dt>E-poçt</dt>
        <dd>{meeting.email || "—"}</dd>
        <dt>Məkan</dt>
        <dd>{meeting.location || meeting.platform || "—"}</dd>
        {meeting.meetLink && (
          <>
            <dt>Qoşul</dt>
            <dd>
              <a
                href={meeting.meetLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                Görüşə qoşul
              </a>
            </dd>
          </>
        )}
        {meeting.calendarLink && (
          <>
            <dt>Təqvim</dt>
            <dd>
              <a
                href={meeting.calendarLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                Calendar-da aç
              </a>
            </dd>
          </>
        )}
        <dt>Qeyd ID-si</dt>
        <dd>
          <span className="mono">{meeting.id}</span>
        </dd>
      </dl>

      {!confirmingDelete ? (
        <div className="button-row">
          <button className="btn btn-primary" onClick={onEdit}>
            Düzəliş et
          </button>
          <button
            className="btn btn-danger"
            onClick={onAskDelete}
            disabled={deleting}
          >
            Sil
          </button>
        </div>
      ) : (
        <div className="delete-confirm">
          <p>Bu görüş silinsin? Qeyd və Google Calendar-dakı tədbir silinəcək.</p>
          <div className="button-row">
            <button
              className="btn btn-danger"
              onClick={onConfirmDelete}
              disabled={deleting}
            >
              {deleting && (
                <span className="btn-spinner" aria-hidden="true" />
              )}
              Bəli, sil
            </button>
            <button
              className="btn btn-ghost"
              onClick={onCancelDelete}
              disabled={deleting}
            >
              Xeyr
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MeetingEditForm({ form, saving, saveError, onChange, onSave, onCancel }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>Düzəliş</h3>
      </div>

      <div className="details-grid">
        <label>
          Başlıq
          <input
            type="text"
            value={form.title}
            onChange={(e) => onChange("title", e.target.value)}
          />
        </label>

        <label>
          Tarix
          <input
            type="date"
            value={form.date}
            onChange={(e) => onChange("date", e.target.value)}
          />
        </label>

        <label>
          Saat
          <input
            type="time"
            value={form.time}
            onChange={(e) => onChange("time", e.target.value)}
          />
        </label>

        <label>
          Müddət (dəq)
          <input
            type="number"
            min="1"
            value={form.duration}
            onChange={(e) => onChange("duration", e.target.value)}
          />
        </label>

        <label>
          İştirakçı
          <input
            type="text"
            value={form.participant}
            onChange={(e) => onChange("participant", e.target.value)}
          />
        </label>

        <label>
          E-poçt (dəvət üçün)
          <input
            type="email"
            value={form.email}
            onChange={(e) => onChange("email", e.target.value)}
          />
        </label>

        <label>
          Platforma
          <select
            value={form.platform}
            onChange={(e) => onChange("platform", e.target.value)}
          >
            <option value="">Seçin...</option>
            {PLATFORMS.map((platform) => (
              <option key={platform}>{platform}</option>
            ))}
          </select>
        </label>

        <label>
          Fiziki ünvan
          <input
            type="text"
            value={form.location}
            onChange={(e) => onChange("location", e.target.value)}
            placeholder="Onlayndırsa boş saxlayın"
          />
        </label>
      </div>

      <p className="hint">
        Platforma seçilərsə ünvan, ünvan yazılarsa platforma təmizlənir.
        Düzəliş yalnız saxlanılan qeydə aiddir, Calendar tədbiri dəyişmir.
      </p>

      {saveError && <p className="error-message">{saveError}</p>}

      <div className="button-row">
        <button
          className="btn btn-primary"
          onClick={onSave}
          disabled={saving}
        >
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          Yadda saxla
        </button>
        <button
          className="btn btn-ghost"
          onClick={onCancel}
          disabled={saving}
        >
          Ləğv et
        </button>
      </div>
    </div>
  );
}

export default Meetings;
