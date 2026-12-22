import {
  ArrowLeft,
  Bike,
  Bookmark,
  Bus,
  Camera,
  Clock,
  Footprints,
  Landmark,
  Leaf,
  Loader2,
  Map,
  MapPin,
  Moon,
  RefreshCw,
  Route,
  Utensils,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import MapWrapper from '../components/MapWrapper';
import { useJeonjuSpots } from '../hooks/useJeonjuSpots';
import CoursePhotoPicker from '../components/CoursePhotoPicker';
import { buildUserCourse } from '../utils/courseBuilder';
import { saveUserCourse } from '../utils/courseStorage';
import { generateRecommendationReasons } from '../utils/recommendation';
import { formatDuration, formatKm, planRoute } from '../utils/routePlanner';
import { spotSubtitle } from '../utils/spotInfo';

const ICONS = {
  감성: Camera,
  역사: Landmark,
  야경: Moon,
  먹거리: Utensils,
  자연: Leaf,
  로컬: Map,
  도보: Footprints,
  대중교통: Bus,
  자전거: Bike,
};
const STYLE_OPTIONS = ['감성', '역사', '야경', '먹거리', '자연', '로컬'];
const TRANSPORT_OPTIONS = ['도보', '대중교통', '자전거'];

// 앱 SmartCourseScreen과 동일한 취향 → 관광지 카테고리 매핑
const STYLE_THEMES = {
  감성: ['카페', '예술'],
  역사: ['로컬', '역사'],
  야경: ['야경'],
  먹거리: ['시장', '음식'],
  자연: ['자연'],
  로컬: ['로컬'],
};

const DURATION_INFO = {
  '짧은 코스': { count: 3, hint: '3곳 · 1~2시간' },
  반나절: { count: 5, hint: '5곳 · 3~4시간' },
  하루: { count: 7, hint: '7곳 · 종일' },
};

const TITLE_POOL = {
  감성: ['감성 충전 전주 산책', '오늘의 전주, 감성 코스'],
  역사: ['전주 시간여행 코스', '골목마다 역사, 전주 걷기'],
  야경: ['불 켜진 전주의 밤', '전주 야경 한 바퀴'],
  먹거리: ['전주 미식 로드', '한 입씩, 전주 맛 코스'],
  자연: ['초록 전주 숨 고르기', '전주 자연 산책 코스'],
  로컬: ['로컬처럼 걷는 전주', '동네 사람의 전주 코스'],
};

function OptionGroup({ step, label, options, value, onChange, hints }) {
  const labelId = useId();
  return (
    <div className="form-group">
      <p className="form-label" id={labelId}>
        <span className="step">0{step}</span>
        {label}
      </p>
      <div className="chip-group auto-options" role="group" aria-labelledby={labelId}>
        {options.map((option) => {
          const Icon = ICONS[option];
          return (
            <button
              key={option}
              type="button"
              className="chip"
              aria-pressed={value === option}
              onClick={() => onChange(option)}
            >
              {Icon && <Icon size={22} aria-hidden="true" />}
              {option}
              {hints?.[option] && <span className="chip__hint">{hints[option]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DURATION_HINTS = Object.fromEntries(Object.entries(DURATION_INFO).map(([key, info]) => [key, info.hint]));

function SmartCoursePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { spots, loading, source } = useJeonjuSpots();
  const [style, setStyle] = useState('');
  const [duration, setDuration] = useState('');
  const [transport, setTransport] = useState('');
  const [result, setResult] = useState(null); // { course, plan }
  const [customTitle, setCustomTitle] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000));

  const canGenerate = style !== '' && duration !== '' && transport !== '' && !loading;

  const generate = (nextSeed) => {
    if (!canGenerate) return;
    setError('');
    const plan = planRoute(spots, {
      targetCount: DURATION_INFO[duration].count,
      themes: STYLE_THEMES[style],
      transport,
      seed: nextSeed,
    });
    if (!plan || plan.spots.length < 2) {
      setError('코스를 만들 관광지가 부족해요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    const pool = TITLE_POOL[style];
    const title = pool[nextSeed % pool.length];
    const recommendationReasons = generateRecommendationReasons(plan.spots, { style, duration, transport }, plan);
    const course = buildUserCourse({
      idPrefix: 'smart',
      title,
      theme: style,
      spots: plan.spots,
      imageUrl: plan.spots.find((s) => s.imageUrl)?.imageUrl,
      extra: { transport, recommendationReasons, distance: formatKm(plan.distanceMeters) },
    });
    setResult({ course, plan });
    window.scrollTo(0, 0);
  };

  const handleGenerate = () => generate(seed);

  const handleRegenerate = () => {
    const next = seed + 1;
    setSeed(next);
    generate(next);
  };

  const course = result?.course;
  const title = customTitle ?? course?.title ?? '';
  const handleBack = () => {
    if (course) {
      setResult(null);
      setPhoto(null);
      setError('');
      window.scrollTo(0, 0);
    } else if (location.key === 'default') navigate('/');
    else navigate(-1);
  };

  const handleSave = () => {
    if (photoBusy || !result || !title.trim()) return;
    if (!saveUserCourse({ ...result.course, title: title.trim(), imageUrl: photo ?? result.course.imageUrl })) {
      setError('브라우저 저장 공간에 코스를 저장하지 못했어요. 비공개 모드인지 확인해 주세요.');
      return;
    }
    navigate('/mine', { replace: true, state: { saved: true } });
  };

  return (
    <div className="page page--form">
      <header className="page-nav">
        <button
          type="button"
          className="icon-button"
          disabled={photoBusy}
          onClick={handleBack}
          aria-label={course ? '조건 다시 고르기' : '뒤로 가기'}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div>
          <p className="eyebrow">여행 취향</p>
          <h1 className="page-nav__title">자동 코스 생성</h1>
        </div>
      </header>

      {!course ? (
        <div className="form">
          <p className="helper-text helper-text--flush">
            {loading
              ? '관광지 데이터를 불러오는 중…'
              : source === 'api'
                ? `한국관광공사 TourAPI 기반 · ${spots.length}개 관광지`
                : '내장 관광지 데이터 기반'}
          </p>

          <OptionGroup step={1} label="여행 스타일" options={STYLE_OPTIONS} value={style} onChange={setStyle} />
          <OptionGroup
            step={2}
            label="소요 시간"
            options={Object.keys(DURATION_INFO)}
            value={duration}
            onChange={setDuration}
            hints={DURATION_HINTS}
          />
          <OptionGroup
            step={3}
            label="이동 방식"
            options={TRANSPORT_OPTIONS}
            value={transport}
            onChange={setTransport}
          />

          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}

          <div className="sticky-action">
            <button type="button" className="btn btn--primary" disabled={!canGenerate} onClick={handleGenerate}>
              {loading ? (
                <>
                  <Loader2 size={18} className="spin" aria-hidden="true" />
                  관광지 불러오는 중…
                </>
              ) : (
                <>
                  {canGenerate
                    ? '코스 생성하기'
                    : !style
                      ? '여행 스타일을 선택해 주세요'
                      : !duration
                        ? '소요 시간을 선택해 주세요'
                        : '이동 방식을 선택해 주세요'}
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="smart-result" aria-live="polite">
          <article className="smart-result__card">
            <CoursePhotoPicker
              course={course}
              photo={photo}
              onChange={setPhoto}
              busy={photoBusy}
              setBusy={setPhotoBusy}
            />
            <div className="smart-result__body">
              <div className="badge-row">
                <span className="pill pill--brand">{course.theme}</span>
                <span className="pill pill--muted">{transport}</span>
                <span className="pill pill--muted">{duration}</span>
              </div>
              <label className="smart-result__title">
                <span>코스 이름</span>
                <input
                  type="text"
                  value={title}
                  onChange={(event) => setCustomTitle(event.target.value)}
                  maxLength={30}
                  placeholder="코스 이름을 입력해 주세요"
                />
              </label>
              <ul className="stat-row" aria-label="코스 요약">
                <li>
                  <MapPin size={14} aria-hidden="true" />
                  {course.spotCount}곳
                </li>
                <li>
                  <Route size={14} aria-hidden="true" />약 {formatKm(result.plan.distanceMeters)}
                </li>
                <li>
                  <Clock size={14} aria-hidden="true" />
                  {formatDuration(result.plan.durationMinutes)}
                </li>
              </ul>
            </div>
          </article>

          <section className="section section--compact" aria-label="코스 지도">
            <MapWrapper spots={course.spots} height={220} />
          </section>

          <section className="section section--compact" aria-labelledby="smart-spots-title">
            <div className="section__header">
              <div>
                <h2 id="smart-spots-title">방문 순서</h2>
              </div>
              <span className="section__count">{course.spotCount}곳</span>
            </div>
            <ol className="spot-list">
              {course.spots.map((spot, i) => {
                const subtitle = spotSubtitle(spot);
                return (
                  <li key={spot.id} className="spot-item">
                    <span className="spot-item__index" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="spot-item__body">
                      <strong>{spot.name}</strong>
                      {subtitle && <span>{subtitle}</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {course.recommendationReasons.length > 0 && (
            <section className="section section--compact" aria-labelledby="smart-reasons-title">
              <h2 id="smart-reasons-title" className="section__title-sm">
                추천 이유
              </h2>
              <ul className="reason-list">
                {course.recommendationReasons.map((reason) => (
                  <li key={reason} className="reason-item">
                    {reason}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="sticky-action result-actions">
            {error && (
              <p className="sticky-action__hint" role="alert">
                {error}
              </p>
            )}
            <button type="button" className="btn btn--ghost" disabled={photoBusy} onClick={handleRegenerate}>
              <RefreshCw size={16} aria-hidden="true" />
              다시 추천
            </button>
            <button type="button" className="btn btn--primary" onClick={handleSave} disabled={photoBusy || !title.trim()}>
              <Bookmark size={18} aria-hidden="true" />
              {!title.trim() ? '이름을 입력해 주세요' : error ? '다시 저장하기' : '내 코스에 저장'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default SmartCoursePage;
