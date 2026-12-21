import { Info, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import CourseCard from '../components/CourseCard';
import mockCourses from '../data/mockCourses';
import { compareRanking, isVerifiedCourse, MIN_VERIFIED_PERFORMERS } from '../utils/courseMetrics';
import { getUserCourses } from '../utils/courseStorage';

const normalize = (value) => value.toLowerCase().replace(/\s+/g, '');

function HomePage() {
  const [query, setQuery] = useState('');
  const searchId = useId();

  const { rankedCourses, isRankingActive } = useMemo(() => {
    const scored = [...mockCourses].sort(compareRanking);
    const verified = scored.filter(isVerifiedCourse);
    // 앱과 동일: 검증된 코스가 있으면 검증 랭킹만, 없으면 새로 열린 코스를 보여줍니다.
    return verified.length > 0
      ? { rankedCourses: verified, isRankingActive: true }
      : { rankedCourses: scored, isRankingActive: false };
  }, []);

  const userCourses = useMemo(() => getUserCourses().slice().reverse(), []);

  const needle = normalize(query.trim());
  const matchesQuery = (course) =>
    !needle || normalize(`${course.title} ${course.area} ${course.theme}`).includes(needle);

  const topFive = rankedCourses.filter(matchesQuery).slice(0, 5);
  const filteredUserCourses = userCourses.filter(matchesQuery);
  const noResults = needle && topFive.length === 0 && filteredUserCourses.length === 0;

  return (
    <div className="page page--home">
      <section className="hero" aria-labelledby="home-title">
        <p className="eyebrow">GPS로 검증된 전주 산책 코스</p>
        <h1 id="home-title" className="hero__title">
          TRIPICK
        </h1>
        <p className="hero__description">
          여행자가 실제로 걸어서 완주한 기록으로 만든 랭킹이에요. 광고 없이, 검증된 코스만
          추천합니다.
        </p>
        <div className="search-box" role="search">
          <Search size={18} aria-hidden="true" />
          <label htmlFor={searchId} className="sr-only">
            코스 검색
          </label>
          <input
            id={searchId}
            type="search"
            placeholder="코스 이름·테마로 검색 (예: 야경)"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            enterKeyHint="search"
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="search-box__clear"
              onClick={() => setQuery('')}
              aria-label="검색어 지우기"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {noResults && (
        <div className="empty-state" role="status">
          <p className="empty-state__title">‘{query.trim()}’에 맞는 코스가 없어요</p>
          <p className="empty-state__desc">다른 테마로 검색하거나 직접 코스를 만들어 보세요.</p>
          <div className="empty-state__actions">
            <button type="button" className="btn btn--secondary btn--inline" onClick={() => setQuery('')}>
              전체 코스 보기
            </button>
            <Link className="btn btn--primary btn--inline" to="/smart">
              자동 코스 생성
            </Link>
          </div>
        </div>
      )}

      {filteredUserCourses.length > 0 && (
        <section className="section" aria-labelledby="my-courses-title">
          <div className="section__header">
            <div>
              <p className="eyebrow">My Courses</p>
              <h2 id="my-courses-title">내가 만든 코스</h2>
            </div>
            <span className="section__count">{filteredUserCourses.length}개</span>
          </div>
          <div className="course-list">
            {filteredUserCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}

      {topFive.length > 0 && (
        <section className="section" aria-labelledby="ranking-title">
          <div className="section__header">
            <div>
              <p className="eyebrow">{isRankingActive ? 'Verified Ranking' : 'New Courses'}</p>
              <h2 id="ranking-title">{isRankingActive ? '검증된 코스 TOP 5' : '새로 열린 코스'}</h2>
            </div>
            <span className="section__count">{topFive.length}개</span>
          </div>

          <details className="score-info">
            <summary>
              <Info size={15} aria-hidden="true" />
              랭킹은 이렇게 만들어져요
            </summary>
            <p className="formula">
              TRIPICK Score = (완주율 × 50% + 만족도 × 30% + 수행자 수 × 20%)
              <br />× (1 + 숨은 전주 보너스)
            </p>
            <p className="score-info__desc">
              광고나 리뷰 조작 없이, GPS로 검증된 실제 수행 데이터만 사용해요. 수행자{' '}
              {MIN_VERIFIED_PERFORMERS}명 이상 모인 코스부터 검증 랭킹에 올라갑니다.
            </p>
            <p className="score-info__desc">
              🌱 숨은 전주 보너스: 한옥마을 밖 코스 +20%, 여행자 체크인으로 검증된 숨은 스팟
              1곳당 +10% (최대 +20%) — 전주의 숨은 곳을 발굴할수록 점수가 올라요.
            </p>
          </details>

          <ol className="course-list course-list--ranked">
            {topFive.map((course, index) => (
              <li key={course.id}>
                <CourseCard course={course} rank={index + 1} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

export default HomePage;
