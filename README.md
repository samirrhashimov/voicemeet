<h1 align="center">VoiceMeet</h1>


<p align="center">
<img src="https://skillicons.dev/icons?i=html,css,js,react,vite,nodejs,express,firebase,gcp,vercel,git" />
</p>

> Holberton Azerbaijan / AI for Engineers kursu üçün komanda layihəsi.


Səsli idarə olunan görüş köməkçisi. İstifadəçi Azərbaycan dilində danışır (və ya yazır), tətbiq görüşün təfərrüatlarını başa düşür, çatışmayanı soruşur, Google Calendar-da görüş yaradır və Firestore-da saxlayır.



**Canlı demo:** https://voicemeetai.vercel.app

**API və Swagger sənədi:** https://api-voicemeet.samirrhashimov.duckdns.org/api-docs



## Nə edir?

Məsələn: *"Sabah saat 10-da Elvinlə ofisdə görüş təyin et"* deyirsən. VoiceMeet tarixi, vaxtı, iştirakçını və məkanı çıxarır, çatışmayan məlumatı (məsələn e-poçt) soruşur və **görüş kartı** göstərir. Təsdiq edəndə tədbir Google Calendar-a düşür, onlayn görüşlər üçün Google Meet linki yaranır.

## Xüsusiyyətlər

- **Səsli və mətnli giriş** — Azərbaycan dilində (Web Speech API, `az-AZ`).
- **Ağıllı təhlil** — AI (OpenRouter) ilə görüş məlumatının çıxarılması; AI əlçatmazdırsa və ya açar yoxdursa regex əsaslı ehtiyat parser işləyir.
- **Görüş kartı və təsdiq** — istifadəçi yaradılmazdan əvvəl məlumatı yoxlayır.
- **Google Calendar inteqrasiyası** — tədbir və Meet linki avtomatik yaradılır.
- **Görüşləri Chat-dən idarə etmək** — ayrıca səhifə yoxdur: "görüşlərim", "sabahkı görüşü 15:00-a keçir", "ikinci görüşü sil" kimi sərbəst əmrlərlə siyahı, redaktə və silmə. Niyyət AI ilə (əlçatmazdırsa qaydalarla) təyin olunur; dəyişiklik Google Calendar-a da tətbiq olunur.
- **Giriş və qeydiyyat** — Firebase Authentication.
- **Söhbət tarixçəsi** — cihazda saxlanılır, Tənzimləmələrdən söndürülə bilər.
- **Məxfilik siyasəti** səhifəsi və alt keçidlər.
- **İşıqlı və tünd tema**, mobil uyğun (responsive) dizayn.
- **Yüklənmə, boş və xəta vəziyyətləri**, bildirişlər (toast).
- **Dayanıqlılıq** — backend əlçatmazdırsa frontend birbaşa Firestore/Google Calendar rejiminə keçir.
- **Təhlükəsizlik** — `helmet` başlıqları, sorğu limiti (rate limit), Firebase ID token yoxlaması.
- **Performans** — səhifələr lazy loading ilə yüklənir.

## Ekran görüntüləri

| Ana səhifə | Görüş kartı |
| --- | --- |
| ![Ana səhifə](docs/screenshots/landing.png) | ![Görüş kartı](docs/screenshots/chat.png) |

| Chat-də görüşlərin siyahısı | Mobil görünüş |
| --- | --- |
| ![Chat-də görüşlər](docs/screenshots/chat-meetings.png) | ![Mobil](docs/screenshots/mobile.png) |

## Texnologiyalar

| Hissə | Texnologiya |
| --- | --- |
| Frontend | React, Vite, react-toastify |
| Backend | Node.js, Express 4, Swagger UI (OpenAPI) |
| Giriş və verilənlər bazası | Firebase Authentication, Cloud Firestore |
| Təqvim | Google Calendar API, Google OAuth |
| AI | OpenRouter (model `OPENROUTER_MODEL` ilə seçilir) |
| Yerləşdirmə | Frontend: Vercel · Backend: ayrıca server (`api-voicemeet.samirrhashimov.duckdns.org`) |

## Arxitektur

```
Brauzer (React)
   │  1) Backend əlçatandırsa: /api/...
   ▼
Express API ──► Firebase Admin (Firestore)
            ├─► OpenRouter (AI parser)
            └─► Google Calendar API

   2) Əlçatmazdırsa: frontend birbaşa Firestore + Google Calendar
```

## API qısa icmalı

Tam interaktiv sənəd: `/api-docs` (Swagger UI). Mənbə: `backend/src/docs/openapi.yaml`.

| Metod | Yol | Auth | Təyinat |
| --- | --- | --- | --- |
| GET | `/health` | — | Status və Firestore hazırlığı |
| POST | `/api/meetings/parse` | — | Mətndən görüş məlumatı çıxarır |
| POST | `/api/meetings/parse/update` | — | Cavabla çatışmayan sahəni tamamlayır |
| POST | `/api/meetings/intent` | — | Mesajın niyyətini təyin edir (siyahı, yarat, dəyiş, sil, təsdiq, ləğv) |
| POST | `/api/meetings` | Calendar token, ID token (opsional) | Görüş yaradır |
| GET | `/api/meetings` | Firebase ID token | İstifadəçinin görüşləri |
| GET | `/api/meetings/:id` | Firebase ID token | Bir görüş |
| PUT | `/api/meetings/:id` | Firebase ID token | Görüşü yeniləyir |
| DELETE | `/api/meetings/:id` | Firebase ID token | Görüşü silir |

Limitlər: `/api` üçün dəqiqədə 120, `parse` və `intent` endpoint-ləri üçün dəqiqədə 20 sorğu (aşıldıqda `429`).

## Verilənlər bazası strukturu

Məlumatlar Firebase Firestore-da `meetings` kolleksiyasında saxlanılır. Hər sənəd bir görüşdür; backend yalnız sahibinin (`userId`) sənədlərini qaytarır, dəyişir və silir.

| Sahə | Tip | Təsvir |
|---|---|---|
| `userId` | string | Görüşün sahibi (Firebase UID) |
| `title` | string | Başlıq |
| `date` | string | Tarix (`YYYY-MM-DD`) |
| `time` | string | Saat (`HH:mm`) |
| `duration` | number | Müddət (dəqiqə) |
| `participant` | string | İştirakçının adı |
| `email` | string | İştirakçının e-poçtu |
| `platform` | string | Google Meet, Zoom və s. |
| `location` | string | Məkan (məsələn, Ofis) |
| `status` | string | `created` və ya `demo` |
| `calendarEventId` | string | Google Calendar hadisəsinin ID-si |
| `calendarLink` | string | Calendar hadisəsinin linki |
| `meetLink` | string | Google Meet linki |
| `operations` | array | Əməliyyat qeydi (`calendar.create`, `firestore.save`, `meeting.update`) |
| `createdAt` | timestamp | Yaradılma vaxtı |
| `updatedAt` | timestamp | Son yenilənmə vaxtı |

## Test və keyfiyyət

- Avtomatik testlər: `npm --prefix backend test` (parser, validasiya, API, təhlükəsizlik başlıqları, Swagger) və `npm --prefix frontend test` (parser, Calendar sinxronu, validasiya).
- Hər dəyişiklik kiçik pull request ilə `main`-ə gedir, birbaşa push olmur.
- Canlı sayt əl ilə yoxlanılıb: giriş → səsli/mətnli əmr → görüş kartı → təsdiq → Google Calendar → Chat-də görüşlərin siyahısı, redaktəsi və silinməsi.
- Final yoxlamada tapılıb düzəldilən qüsurlar: redaktə/silmə Google Calendar-a təsir etmirdi; müddət sualına "45" cavabı tanınmırdı; "Leyla" kimi -la/-lə ilə bitən adlar "Ley" kimi kəsilirdi.

## Məlum məhdudiyyətlər

- Səs tanıma brauzerin Web Speech API-sinə bağlıdır; Azərbaycan dilində keyfiyyət brauzerə görə dəyişir (Chrome tövsiyə olunur). Mətnlə giriş həmişə mümkündür.
- AI parser pulsuz OpenRouter modelindən istifadə edir; cavab gec gələrsə və ya xəta olarsa regex parser işləyir.
- Google Calendar token-i təxminən bir saat etibarlıdır; bitəndə Calendar yenidən qoşulmalıdır.

## Komanda

- **Samir Hashimov** — repo maintainer, frontend, deploy
- **Xalid Ahmadov** — backend
- **Afət Hüseynzadə** — performans, təhlükəsizlik, test və canlı yoxlama
- **İsa İbadov**, **Ravan** — komanda üzvləri

## Struktur

```text
voicemeet/
├── frontend/          # React + Vite tətbiqi
│   ├── public/
│   ├── src/
│   │   ├── components/    # Chat (söhbət UI), GoogleCalendarAuth
│   │   ├── firebase/      # Auth + Firestore (birbaşa rejim üçün)
│   │   └── services/      # api.js (backend klienti), meetingParser.js (fallback)
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── backend/           # Express API
│   └── src/
│       ├── server.js          # giriş nöqtəsi
│       ├── app.js             # Express tətbiqi
│       ├── routes/            # /api/meetings endpoint-ləri
│       ├── services/          # parser, calendar, firestore
│       └── middleware/        # Firebase auth
└── package.json       # root skriptlər (hər iki tərəfi idarə edir)
```

## İş rejimləri

Frontend **backend-öncəlikli** işləyir:

1. Backend əlçatandırsa (`VITE_API_URL`) — bütün əməliyyatlar API üzərindən gedir.
2. Backend əlçatmazdırsa — frontend köhnə birbaşa rejimə keçir
   (brauzerdən Google Calendar + Firestore-a birbaşa sorğu).

Backend-də Firestore opsionaldır: Firebase Admin credential-ı verilməyibsə
görüşlər yalnız Google Calendar-da yaradılır, siyahı endpoint-i 503 qaytarır
və frontend siyahını birbaşa Firestore-dan oxuyur.

## Tez başlanğıc

```bash
# 1. Asılılıqlar (root-dan bir dəfə)
npm run install:all
npm install

# 2. Konfiqurasiya faylları (dəyərləri doldur, bax: "Konfiqurasiya")
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env      # Windows-da: copy ...

# 3a. Hər ikisini bir yerdə
npm run dev:all

# 3b. və ya ayrı terminallarda
npm run dev:frontend   # http://localhost:5173
npm run dev:backend    # http://localhost:3001
```

## Konfiqurasiya

| Fayl                  | Mənbə              | Təyinat                                   |
| --------------------- | ------------------ | ----------------------------------------- |
| `frontend/.env`       | `frontend/.env.example` | Google OAuth + Firebase (client) + `VITE_API_URL` |
| `backend/.env`        | `backend/.env.example`  | `PORT`, `FRONTEND_URL`, Firebase Admin (opsional) |

Backend-də Firestore yaddaşını aktivləşdirmək üçün ya
`GOOGLE_APPLICATION_CREDENTIALS` (service account faylı), ya da
`FIREBASE_SERVICE_ACCOUNT_JSON` (JSON mətni) doldurulmalıdır.

## Skriptlər (root)

| Skript             | Təyinat                          |
| ------------------ | -------------------------------- |
| `npm run dev:all`  | frontend + backend birlikdə      |
| `npm run build`    | frontend production build-i      |
| `npm run lint`     | frontend lint (oxlint)           |
| `npm run preview`  | build-i lokalda önizləmə         |
| `npm run start:backend` | backend production rejimdə  |

## API sənədi (Swagger)

Backend işləyəndə interaktiv sənəd: **http://localhost:3001/api-docs**
(OpenAPI JSON: `/api-docs.json`, mənbə: `backend/src/docs/openapi.yaml`).
`POST /api/meetings` sorğusunu `"demo": true` ilə Google tokeni olmadan sınaya bilərsən.
Qısa cədvəl: [backend/README.md](backend/README.md)

## Design System

Rənglər, tipoqrafiya, komponentlər və responsive qaydaları: [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)



## Autentifikasiya

Sign Up / Login **Firebase Authentication** ilə frontend-də həyata keçirilir
(`/login`, `/register`). Ayrıca backend Sign Up/Login endpoint-i yoxdur:
backend Firebase ID tokenini `Authorization: Bearer <token>` başlığı ilə qəbul edib yoxlayır
(`GET /api/meetings` üçün məcburi, `POST /api/meetings` üçün opsional).

## Testlər

```bash
npm --prefix backend test    # parser, validasiya, API, Swagger; saat qurşağından asılı deyil
npm --prefix frontend test   # parser, niyyət tanıma, Calendar sinxronu, validasiya
```
