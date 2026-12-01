# VoiceMeet AI — Design System (v0.1)

Mənbə: `frontend/src/App.css` (`:root` və `[data-theme="dark"]`), `frontend/src/index.css`.
Yeni komponent yazanda rəngi **yalnız CSS dəyişənindən** götür (`var(--...)`), sərt hex yazma.

## 1. Tema
- İki tema: `light` (default) və `dark`. `document.documentElement.dataset.theme` ilə dəyişir, seçim `localStorage["voicemeet-theme"]`-də saxlanılır.
- Hər yeni rəng dəyişəni həm `:root`-da, həm `[data-theme="dark"]`-da təyin olunmalıdır.

## 2. Rənglər (light → dark)
Baza ağ-qaradır, vurğu yaşıl. Funksional qırmızılar (xəta, səsyazma, silmə) dəyişmir.
| Token | Light | Dark | İstifadə |
|---|---|---|---|
| `--bg` | `#fafafa` | `#000000` | Səhifə fonu |
| `--card-bg` | `#ffffff` | `#111111` | Kart, panel |
| `--text` | `#171717` | `#f5f5f5` | Əsas mətn |
| `--text-soft` | `#404040` | `#d4d4d4` | İkinci dərəcəli mətn |
| `--muted` / `--faint` | `#6b6b6b` / `#a3a3a3` | `#a3a3a3` / `#737373` | Köməkçi mətn, placeholder |
| `--border` | `#e5e5e5` | `#262626` | Kart və bölmə sərhədi |
| `--input-border` / `--input-bg` | `#d4d4d4` / `#ffffff` | `#3d3d3d` / `#1a1a1a` | Input |
| `--accent` / `--accent-hover` | `#15803d` / `#166534` | `#4ade80` / `#86efac` | Yaşıl vurğu, `btn-primary` |
| `--on-accent` | `#ffffff` | `#052e16` | Vurğu üzərində mətn |
| `--link` | `#15803d` | `#4ade80` | Keçidlər |
| `--btn-dark-bg` | `#171717` | `#f5f5f5` | Tünd düymələr (mikrofon, demo, final panel) |
| `--bubble-bg` / `--bubble-text` | `#171717` / `#ffffff` | `#f5f5f5` / `#111111` | İstifadəçi mesaj balonu |
| `--success-bg` / `--success-text` | `#e9f7ee` / `#15803d` | `#0d2b18` / `#4ade80` | `YARADILDI` nişanı, aktiv nav |
| `--error-bg/-border/-text` | `#fdecec / #f5c2c2 / #b42318` | `#3a2124 / #7a3434 / #ffa09e` | Xəta mesajı |

## 3. Tipoqrafiya
- Şrift: **Inter** (400/500/600/700/800), ehtiyat `Arial, sans-serif`.
- Düymə mətni: 14px / 600. Başlıqlar 600–800 çəki. Landing H1 böyük (hero), H2 bölmə başlığı.

## 4. Forma və məsafə
- Kart: `border-radius: 16px`, `padding: 18px`, `border: 1px solid var(--border)`, kölgə `0 2px 12px var(--shadow-soft)`.
- Düymə: `border-radius: 10px`, `padding: 11px 20px`.
- Söhbət balonları: istifadəçi `18px 18px 4px 18px`, asistent `4px 18px 18px 18px`.

## 5. Komponentlər
| Class | Təyinat |
|---|---|
| `.btn` | Baza düymə (həmişə digər variantla birlikdə) |
| `.btn-primary` | Əsas əməliyyat (accent rəngi) |
| `.btn-ghost` | İkinci dərəcəli əməliyyat (kənarlıq, fon `--ghost-bg`) |
| `.btn-demo` | Demo/simulyasiya əməliyyatı (tünd düymə) — yaşıl real əməliyyatdan fərqlənir |
| `.card`, `.card-head` | Görüş kartı və başlığı |
| `SettingsDrawer` | Tema və hesab ayarları (yan panel) |
| `Landing`, `Login`, `Register` | Səhifə şablonları (`pages/`) |

## 6. Responsive
- Landing: `860px` və `640px` breakpoint-lər. Auth: `860px`. Chat/App: `650px`. SettingsDrawer: `720px`.
- Qayda: mobil (≥ 360px) və desktop-da üfüqi scroll olmamalıdır.
- `prefers-reduced-motion` hörmət olunur (Landing, SettingsDrawer).

## 7. Qaydalar (PR yoxlaması)
- [ ] Yeni rəng `var(--...)` ilə, light və dark üçün təyin olunub.
- [ ] Düymələr `.btn` + variant class-ı ilə yazılıb.
- [ ] Demo rejimi `.btn-demo` və ya "DEMO" nişanı ilə aydın etiketlənib.
- [ ] 390px və 1366px-də yoxlanılıb.

## 8. Qlobal qaydalar
- Əsas düymə (`btn-primary`) hər yerdə yaşıl vurğudur — Landing, auth, tətbiq və tənzimləmə paneli eyni dildədir.
- Demo elementləri neytraldır: `.btn-demo` tünd düymə, `.demo-badge` və `.status-pill.demo` boz.
- Fokus: `:focus-visible` yaşıl kontur; inputlarda kənarlıq yaşılı olur.
- Keçidlər (düymə, naviqasiya, ikon) 0.15s-dir və `prefers-reduced-motion`-a hörmət edir.
