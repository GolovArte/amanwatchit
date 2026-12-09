import { Link } from 'react-router-dom';

const ABOUT_PAGE_BG_URL = '/assets/aistudio/images__7__b9fad72f.jpg';

export function AboutPage() {
  return (
    <>
      {/* Full-viewport atmospheric backdrop for the About («О проекте и TMDB») page */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={ABOUT_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/68 via-[#0B0B0E]/50 to-[#0B0B0E]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.8)_100%)]" />
      </div>

      <div className="relative z-10 max-w-3xl space-y-8">
        <div className="border-b border-white/[0.08] pb-6">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            О проекте и TMDB
          </h1>
          <p className="mt-2 text-sm text-[#9A968E]">
            Личный сервис совместного выбора фильмов, сериалов, мультфильмов и аниме через виртуальные
            е-баллы и честное серверное колесо фортуны.
          </p>
        </div>

        <section className="space-y-3 text-sm text-[#D4D0C8] leading-relaxed">
          <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">Как это работает</h2>
          <p>
            Участники предлагают тайтлы через поиск TMDB или вручную. Администратор одобряет заявки и
            распределяет их по категориям каталога. Каждый активный участник получает ежедневный бонус
            виртуальных е-баллов (один раз в сутки) и может вкладывать их в любые активные тайтлы
            каталога.
          </p>
          <p>
            Перед запуском колеса премиум-пользователь или администратор формирует аукцион: все лоты,
            в которые инвестировано любое количество е-баллов, включаются обязательно, а лоты без е-баллов
            добавляются по желанию (с базовым весом 10). Победитель определяется строго на сервере с
            сохранением криптографического seed и SHA-256 хеша, после чего колесо анимирует остановку
            на выбранном секторе.
          </p>
        </section>

        <section className="p-6 rounded-xl border border-[#D4A853]/30 bg-[#141419]/90 backdrop-blur-[2px] space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#D4A853]">
            Атрибуция TMDB (Credits)
          </h2>
          <p className="text-sm text-[#F5F3EE] font-medium">
            Данные и изображения предоставлены TMDB.
          </p>
          <p className="text-xs text-[#9A968E] leading-relaxed">
            Этот продукт использует API The Movie Database (TMDB), но не одобрен и не сертифицирован
            TMDB. Все запросы к TMDB выполняются исключительно на стороне сервера с кэшированием
            результатов поиска.
          </p>
        </section>

        <div>
          <Link
            to="/catalog"
            className="inline-flex px-4 py-2 rounded-lg border border-white/12 bg-[#141419]/70 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors"
          >
            Вернуться в каталог
          </Link>
        </div>
      </div>
    </>
  );
}
