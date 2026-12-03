# VoiceMeet AI — Backend

Express API: səsli mətnin təhlili, Google Calendar-da görüş yaratma,
Firestore-da saxlama.

## İşə salma

```bash
npm install
cp .env.example .env   # Windows-da: copy .env.example .env
npm run dev            # http://localhost:3001 (watch rejimi)
npm start              # production rejimi
```

Interaktiv Swagger sənədi: `http://localhost:3001/api-docs`

## Endpoint-lər

| Metod | Yol                        | Auth              | Təyinat                          |
| ----- | -------------------------- | ----------------- | -------------------------------- |
| GET   | `/health`                  | —                 | Status + Firestore hazırlığı     |
| POST  | `/api/meetings/parse`      | —                 | `{text}` → `{details, missing}`  |
| POST  | `/api/meetings/parse/update` | —               | `{details, answer}` → tamamlanmış |
| POST  | `/api/meetings/intent`     | —                 | `{text, context}` → `{intent, dateFilter, targetIndex}` (AI aktivdirsə kontekstlə, yoxsa qaydalarla) |
| POST  | `/api/meetings`            | Calendar token (body) + Firebase ID token (opsional, header) | Calendar-da yarat, Firestore-da saxla |
| GET   | `/api/meetings`            | `Authorization: Bearer <Firebase ID token>` | İstifadəçinin görüşləri |
| GET   | `/api/meetings/:id`        | `Authorization: Bearer <Firebase ID token>` | Bir görüş |
| PUT   | `/api/meetings/:id`        | `Authorization: Bearer <Firebase ID token>` | Görüşü yeniləyir (yalnız Firestore; Calendar sinxronunu frontend edir) |
| DELETE | `/api/meetings/:id`       | `Authorization: Bearer <Firebase ID token>` | Görüşü silir (yalnız Firestore; Calendar sinxronunu frontend edir) |

`details` sahələri: `title`, `date`, `time`, `duration`, `participant`,
`email`, `platform` (Google Meet / Zoom / Microsoft Teams), `location`
(fiziki ünvan — varsa fiziki görüş sayılır, Meet linki yaradılmır).

### POST /api/meetings

Sorğu:

```json
{
  "details": {
    "title": "Aysel ilə görüş",
    "date": "2026-12-03",
    "time": "10:30",
    "duration": 45,
    "participant": "Aysel",
    "email": "aysel@example.com",
    "platform": "Google Meet",
    "location": null
  },
  "calendarAccessToken": "<Google OAuth access token>",
  "demo": false
}
```

`demo: true` göndərilərsə token tələb olunmur və `demo: true`
bayraqlı simulyasiya tədbiri qaytarılır (heç bir real sorğu getmir).

Cavab (`201`):

```json
{
  "event": { "id": "...", "htmlLink": "...", "hangoutLink": "..." },
  "meetingId": "<firestore-id və ya null>",
  "stored": true,
  "storeWarning": null
}
```

## Firestore (opsional)

Firebase Admin credential-ı yoxdursa backend Firestore-suz işləyir:

- `POST /api/meetings` görüşü yaradır, `stored: false` + `storeWarning` qaytarır.
- `GET /api/meetings` `503` qaytarır (frontend birbaşa rejimə keçir).

Aktivləşdirmək üçün `.env`-də ya `GOOGLE_APPLICATION_CREDENTIALS`
(service account fayl yolu), ya da `FIREBASE_SERVICE_ACCOUNT_JSON`
(JSON mətni) doldurulmalıdır.
