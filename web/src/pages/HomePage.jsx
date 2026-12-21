import { Info, Plus, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import CourseCard from '../components/CourseCard';
import PageFallback from '../components/PageFallback';
import mockCourses from '../data/mockCourses';
import { useServerCourses } from '../hooks/useServerCourses';
import { compareRanking, isVerifiedCourse, MIN_VERIFIED_PERFORMERS } from '../utils/courseMetrics';
import { getUserCourses } from '../utils/courseStorage';

const normalize = (value) => value.toLowerCase().replace(/\s+/g, '');

function CourseList({ items, ranked }) {
  return (
    <ol className="course-list">
      {items.map((course, index) => (
        <li key={course.id}>
          <CourseCard course={course} rank={ranked ? index + 1 : undefined} />
        </li>
      ))}
    </ol>
  );
}

function RankingInfo() {
  return (
    <details className="score-info">
      <summary>
        <Info size={16} aria-hidden="true" />
        랭킹 기준
      </summary>
      <p className="formula">
        TRIPICK Score = (완주율 × 50% + 만족도 × 30% + 수행자 수 × 20%) × (1 + 숨은 전주 보너스)
      </p>
      <p className="score-info__desc">
        GPS로 체크인한 수행자가 {MIN_VERIFIED_PERFORMERS}명 이상이고 평점이 있는 코스부터 랭킹에 올라요. 한옥마을
        밖 코스에 20%, 여행자가 검증한 숨은 장소 한 곳당 10%씩 최대 20%의 보너스를 더해요.
      </p>
    </details>
  );
}

function HomePage({ mine = false }) {
  const searchId = useId();
  const searchRef = useRef(null);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const theme = params.get('theme') ?? '';
  const needle = normalize(query);
  const filtering = !!(needle || theme);
  const location = useLocation();
  const navigate = useNavigate();
  const [userCourses] = useState(() => getUserCourses().reverse());
  const { courses: serverCourses, status } = useServerCourses();
  // 서버 코스가 있으면 실제 기록을, 서버에 닿지 못하면 내장 예시 코스를 보여 줍니다.
  const usingExample = !serverCourses;
  const waiting = !mine && usingExample && status === 'loading';
  const { courses, topFive, others } = useMemo(() => {
    const sorted = [...(serverCourses ?? mockCourses)].sort(compareRanking);
    const top = sorted.filter(isVerifiedCourse).slice(0, 5);
    return { courses: sorted, topFive: top, others: sorted.filter((course) => !top.includes(course)) };
  }, [serverCourses]);
  const source = mine ? userCourses : [...userCourses, ...(waiting ? [] : courses)];
  const themes = [...new Set(source.map((course) => course.theme))];
  const results = source.filter(
    (course) =>
      (!theme || course.theme === theme) &&
      (!needle ||
        [course.title, course.area, course.theme, ...(course.spots ?? []).map((s) => s.name)].some(
          (field) => field && normalize(field).includes(needle),
        )),
  );
  const [saved, setSaved] = useState(mine && !!location.state?.saved);
  useEffect(() => {
    if (location.state?.saved) navigate('/mine', { replace: true, state: null });
  }, [location.state, navigate]);
  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(false), 2700);
    return () => clearTimeout(timer);
  }, [saved]);

  function filter(q, selected) {
    setParams({ ...(q && { q }), ...(selected && { theme: selected }) }, { replace: true });
  }

  return (
    <div className="page page--home">
      <h1 className="sr-only">{mine ? '내 코스' : '전주 코스 둘러보기'}</h1>
      {source.length > 0 && (
        <div className="discovery">
          <div className="search-box" role="search">
            <Search size={20} aria-hidden="true" />
            <label htmlFor={searchId} className="sr-only">
              코스 검색
            </label>
            <input
              ref={searchRef}
              id={searchId}
              type="search"
              value={query}
              autoComplete="off"
              placeholder={mine ? '내 코스, 장소, 테마 검색' : '전주 코스, 장소, 테마 검색'}
              onChange={(event) => filter(event.target.value, theme)}
            />
            {query && (
              <button
                type="button"
                className="search-box__clear"
                aria-label="검색어 지우기"
                onClick={() => {
                  filter('', theme);
                  searchRef.current?.focus();
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="theme-tabs" role="group" aria-label="테마 선택">
            {['', ...themes].map((name) => (
              <button key={name} type="button" aria-pressed={theme === name} onClick={() => filter(query, name)}>
                {name || '전체'}
              </button>
            ))}
          </div>
        </div>
      )}
      {filtering ? (
        <section className="section">
          <div className="section__header">
            <h2 aria-live="polite">검색 결과 {results.length}개</h2>
            <button type="button" className="link-button" onClick={() => filter('', '')}>
              전체 보기
            </button>
          </div>
          {results.length ? (
            <CourseList items={results} />
          ) : (
            <div className="empty-state">
              <p className="empty-state__title">일치하는 코스가 없어요</p>
              <p className="empty-state__desc">다른 장소나 테마로 검색해 보세요.</p>
              <Link className="btn btn--secondary btn--inline" to="/smart">
                코스 추천받기
              </Link>
            </div>
          )}
        </section>
      ) : mine ? (
        <section className="section">
          <div className="section__header">
            <h2>내 코스 {userCourses.length}개</h2>
            <Link className="btn btn--ghost btn--inline" to="/create">
              <Plus size={17} />
              직접 만들기
            </Link>
          </div>
          <p className="helper-text">저장한 코스는 이 브라우저에서 볼 수 있어요.</p>
          {userCourses.length ? (
            <CourseList items={userCourses} />
          ) : (
            <div className="empty-state">
              <p className="empty-state__title">첫 코스를 만들어 보세요</p>
              <p className="empty-state__desc">여행 스타일과 시간을 고르면 동선을 짜 드려요.</p>
              <Link className="btn btn--primary btn--inline" to="/smart">
                코스 추천받기
              </Link>
            </div>
          )}
        </section>
      ) : waiting ? (
        <PageFallback />
      ) : (
        <>
          {usingExample && (
            <p className="helper-text" role="status">
              {status === 'disabled' ? '예시 코스와 랭킹입니다.' : '서버 연결 실패 · 예시 코스와 랭킹을 표시합니다.'}
            </p>
          )}
          {topFive.length > 0 && (
            <section className="section ranking">
              <div className="section__header">
                <h2>검증된 코스 TOP 5</h2>
              </div>
              <RankingInfo />
              <CourseList items={topFive} ranked />
            </section>
          )}
          {others.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{topFive.length ? '더 많은 코스' : '새로 열린 코스'}</h2>
              </div>
              <CourseList items={others} />
            </section>
          )}
        </>
      )}
      {saved && (
        <p className="save-feedback" role="status">
          내 코스에 저장했어요
        </p>
      )}
    </div>
  );
}

export default HomePage;
