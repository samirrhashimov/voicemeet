import { FiMoon, FiSun } from "react-icons/fi";
import { Link } from "../router";
import "./PrivacyPolicy.css";

function PrivacyPolicy({ theme, onThemeChange }) {
  return (
    <div className="landing privacy-page">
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
          <Link to="/login" className="btn btn-ghost landing-cta">
            Daxil ol
          </Link>
        </div>
      </header>

      <main className="privacy-content">
        <Link to="/" className="privacy-back">
          ← Ana səhifəyə qayıt
        </Link>
        <p className="privacy-eyebrow">VOICEMEET</p>
        <h1>Məxfilik siyasəti</h1>
        <p className="privacy-updated">Son yenilənmə: 2 dekabr 2026</p>

        <p className="privacy-intro">
          Bu siyasət VoiceMeet-dən istifadə etdikdə hansı məlumatların
          işləndiyini, harada saxlanıldığını və onlara necə nəzarət edə
          biləcəyinizi izah edir.
        </p>

        <section>
          <h2>1. Hansı məlumatları emal edirik?</h2>
          <ul>
            <li>
              <strong>Hesab məlumatları:</strong> qeydiyyat və giriş üçün ad,
              e-poçt ünvanı və Firebase Authentication tərəfindən idarə olunan
              hesab identifikatoru.
            </li>
            <li>
              <strong>Söhbət və görüş məlumatları:</strong> göndərdiyiniz mətn,
              görüşün tarixi, saatı, müddəti, iştirakçı, e-poçt, ünvan və ya
              platforma kimi yaratmaq istədiyiniz görüşün təfərrüatları.
            </li>
            <li>
              <strong>Təqvim məlumatları:</strong> görüşü Google Calendar-da
              yaratmaq üçün verdiyiniz icazə, yaradılmış tədbirin identifikatoru
              və keçidi.
            </li>
          </ul>
        </section>

        <section>
          <h2>2. Səsli giriş</h2>
          <p>
            Mikrofonla danışdıqda səsin mətnə çevrilməsi brauzerin nitq tanıma
            funksiyası ilə həyata keçirilir. Brauzer və ya onun xidmət təminatçısı
            səs məlumatını öz məxfilik qaydalarına uyğun emal edə bilər.
            VoiceMeet xam audio yazısını saxlamır; tanınmış mətn isə görüş
            sorğusunu emal etmək üçün istifadə olunur.
          </p>
        </section>

        <section>
          <h2>3. Məlumatlardan necə istifadə edirik?</h2>
          <p>
            Məlumatlar hesabınıza giriş vermək, görüş sorğunuzu anlamaq,
            təsdiqlədiyiniz tədbiri Google Calendar-da yaratmaq və
            konfiqurasiya edildikdə görüş tarixçəsini göstərmək üçün işlənir.
            Görüş mətni serverdə AI emalı aktiv olduqda OpenRouter xidmətinə
            göndərilə bilər. AI emalı aktiv olmadıqda sorğu tətbiqin qayda
            əsaslı analizindən istifadə edir.
          </p>
        </section>

        <section>
          <h2>4. Məlumatların saxlanması və paylaşılması</h2>
          <ul>
            <li>
              Söhbət tarixçəsi aktiv olduqda brauzerinizin yaddaşında
              (localStorage) saxlanılır; ən çox 50 söhbət saxlanır. Tarixçəni
              ayarlardan söndürmək gələcək saxlanmanı dayandırır. Əvvəlki
              tarixçəni silmək üçün brauzerinizin VoiceMeet saytına aid
              yaddaşını təmizləyin.
            </li>
            <li>
              Google Calendar giriş tokeni brauzer yaddaşında saxlanır və
              təxminən 55 dəqiqədən sonra etibarsız sayılır. Calendar icazəsi
              tədbir yaratmaq üçün istifadə olunur.
            </li>
            <li>
              Görüş qeydləri serverdə Firestore aktivdirsə hesabınızla
              əlaqələndirilərək saxlanılır. Tətbiqdə görüş qeydini silmək
              Firestore-dakı qeydi silir, Google Calendar-dakı tədbiri isə
              silmir.
            </li>
            <li>
              Xidmət Firebase, Google Calendar və AI emalı aktiv olduqda
              OpenRouter kimi xidmətlərdən istifadə edir. Məlumat bu
              təminatçılara yalnız yuxarıda göstərilən funksiyaları təmin etmək
              üçün ötürülür və onların öz məxfilik şərtlərinə tabedir.
            </li>
          </ul>
        </section>

        <section>
          <h2>5. Məlumatlarınıza nəzarət</h2>
          <p>
            Söhbət tarixçəsini ayarlardan söndürə, brauzerinizdə saxlanan
            məlumatları silə və görüş qeydlərini “Görüşlərim” bölməsindən
            silə bilərsiniz. Google Calendar icazəsini Google hesabınızın
            təhlükəsizlik ayarlarından ləğv edə bilərsiniz. Hesab və ya digər
            şəxsi məlumatlarla bağlı sorğular üçün tətbiq sahibinə müraciət
            edin.
          </p>
        </section>

        <section>
          <h2>6. Təhlükəsizlik və yeniliklər</h2>
          <p>
            Məlumatların qorunması üçün ağlabatan texniki tədbirlər görürük.
            Heç bir internet üzərindən ötürmə və ya saxlama üsulunun tam
            təhlükəsizliyinə zəmanət verilə bilməz. Xidmət dəyişdikcə bu
            siyasəti yeniləyə bilərik; yenilənmiş tarix bu səhifədə göstəriləcək.
          </p>
        </section>
      </main>

      <footer className="privacy-footer">
        <Link to="/">VoiceMeet</Link>
        <span>© 2026 VoiceMeet</span>
      </footer>
    </div>
  );
}

export default PrivacyPolicy;
