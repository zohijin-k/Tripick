import { ArrowLeft, Footprints, MapPinned, Route, ShieldCheck, Sparkles, Star, Users } from 'lucide-react';
import { courseImageFor } from '../data/courseImages';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import MapWrapper from '../components/MapWrapper';
import NotFound from '../components/NotFound';
import ScoreBar from '../components/ScoreBar';
import StarRow from '../components/StarRow';
import {
  formatAverageRating,
  formatCompletionRate,
  isVerifiedCourse,
  MIN_VERIFIED_PERFORMERS,
} from '../utils/courseMetrics';
import PageFallback from '../components/PageFallback';
import { useServerCourses } from '../hooks/useServerCourses';
import { findCourse } from '../utils/courseStorage';
import {
  getReviewsForCourse,
  mergeRatings,
  PARTIAL_REVIEW_WEIGHT,
  REVIEW_FULL_WEIGHT_COMPLETION,
} from '../utils/reviewStorage';
import { calculateTripickScore } from '../utils/score';
import { spotSubtitle } from '../utils/spotInfo';
import { calculateTrustScore } from '../utils/trustScore';

function formatDate(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function TrustItem({ item }) {
  const pct = item.max > 0 ? Math.round((item.value / item.max) * 100) : 0;
  return (
    <div className="trust-item">
      <div className="trust-item__header">
        <span className="trust-item__label">{item.label}</span>
        <span className="trust-item__value">
          {item.value}
          <small>/{item.max}</small>
        </span>
      </div>
      <div
        className="trust-item__bar"
        role="meter"
        aria-label={item.label}
        aria-valuemin={0}
        aria-valuemax={item.max}
        aria-valuenow={item.value}
      >
        <div className="trust-item__fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="trust-item__desc">{item.description}</p>
    </div>
  );
}

function CourseDetailPage() {
  const [failedCover, setFailedCover] = useState(null);
  const { courseId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { courses: serverCourses, status } = useServerCourses();
  // 사용자 코스는 findCourse가 매번 새 객체를 만들므로 id·서버 목록 기준으로 고정합니다.
  const course = useMemo(() => findCourse(courseId, serverCourses), [courseId, serverCourses]);
  const reviews = useMemo(() => getReviewsForCourse(courseId), [courseId]);

  // 직접 링크로 들어온 서버 코스는 목록을 받는 동안 기다립니다.
  if (!course) return status === 'loading' ? <PageFallback /> : <NotFound />;

  const cover = courseImageFor(course);
  const verified = isVerifiedCourse(course);
  // 집계 평균(수행자 수만큼의 평가로 간주)에 이 기기의 리뷰를 가중 병합 — 리뷰 1개가 평균을 덮어쓰지 않습니다.
  const mergedRating =
    mergeRatings(
      { average: course.averageRating, count: course.reviewCount ?? course.performers },
      reviews,
    ) ?? course.averageRating;
  const ratedCourse = { ...course, averageRating: mergedRating };
  const { totalScore, performerScore, ratingScore, hiddenBonus, dispersionBonus, discoveryBonus } =
    calculateTripickScore(ratedCourse);
  const trustData = calculateTrustScore(course, reviews);
  const reasons = Array.isArray(course.recommendationReasons) ? course.recommendationReasons : [];
  const hasLocalReviews = reviews.length > 0;

  return (
    <div className="page page--detail">
      <div className="detail-hero">
        {cover && cover !== failedCover ? (
          <img className="detail-hero__img" src={cover} onError={() => setFailedCover(cover)} alt="" decoding="async" />
        ) : null}
        <button
          type="button"
          className="icon-button icon-button--floating"
          onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/'))}
          aria-label="뒤로 가기"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
      </div>

      <section className="detail-hero__content" aria-labelledby="course-title">
        <div className="detail-hero__badges">
          <span className={`pill pill--light${verified ? ' pill--strong' : ''}`}>
            {verified ? '검증된 코스' : course.isUserCreated ? '내가 만든 코스' : '신규 코스'}
          </span>
          <span className="pill pill--light">{course.theme}</span>
        </div>
        <h1 id="course-title" className="page-title">
          {course.title}
        </h1>
        <ul className="detail-hero__meta" aria-label="코스 요약">
          <li>{course.area}</li>
          <li>{course.distance}</li>
          <li>{course.spotCount}개 지점</li>
          {course.transport && <li>{course.transport}</li>}
        </ul>
      </section>

      <section className="section section--compact" aria-label="코스 지표">
        <div className="info-grid">
          <div className="info-chip">
            <Footprints size={18} aria-hidden="true" />
            <div>
              <span>완주율</span>
              <strong>{formatCompletionRate(course)}</strong>
            </div>
          </div>
          <div className="info-chip">
            <Star className="star-icon star-icon--filled" size={18} aria-hidden="true" />
            <div>
              <span>평균 만족도</span>
              <strong>
                {formatAverageRating(ratedCourse)}
                {mergedRating > 0 && <small> / 5</small>}
              </strong>
            </div>
          </div>
          <div className="info-chip">
            <Users size={18} aria-hidden="true" />
            <div>
              <span>수행자 수</span>
              <strong>{course.performers}명</strong>
            </div>
          </div>
          <div className="info-chip">
            <Route size={18} aria-hidden="true" />
            <div>
              <span>거리</span>
              <strong>{course.distance}</strong>
            </div>
          </div>
        </div>
        {hasLocalReviews && (
          <p className="helper-text">
            만족도에 이 기기에서 남긴 리뷰 {reviews.length}개가 가중 반영되었어요 (완주율{' '}
            {REVIEW_FULL_WEIGHT_COMPLETION}% 미만 리뷰는 {PARTIAL_REVIEW_WEIGHT.toFixed(2)}배).
          </p>
        )}
      </section>

      {course.performers > 0 ? (
        <section className="section section--compact" aria-labelledby="score-title">
          <div className="panel">
            <div className="panel__headline">
              <div>
                <p className="eyebrow" id="score-title">
                  TRIPICK Score
                </p>
                <p className="panel__score">{totalScore}</p>
              </div>
              <Sparkles size={22} aria-hidden="true" className="panel__icon" />
            </div>
            <p className="formula">
              TRIPICK Score = (완주율 × 50% + 만족도 × 30% + 수행자 수 × 20%)
              <br />× (1 + 숨은 전주 보너스)
            </p>
            <ScoreBar label="완주율 · 50%" value={course.completionRate} tone="brand" />
            <ScoreBar label="만족도 · 30%" value={ratingScore} tone="navy" />
            <ScoreBar label="수행자 수 · 20%" value={performerScore} tone="mint" />
            <p className="bonus-row">
              <span>숨은 전주 보너스</span>
              <strong>+{Math.round(hiddenBonus * 100)}%</strong>
            </p>
            <p className="helper-text">
              {dispersionBonus > 0 ? '한옥마을 밖 코스 +20%' : '한옥마을 핵심권 코스 (분산 보너스 없음)'}
              {discoveryBonus > 0 && ` · 검증된 숨은 스팟 +${Math.round(discoveryBonus * 100)}%`}
            </p>
            {!verified && (
              <p className="notice notice--info">
                수행자 {MIN_VERIFIED_PERFORMERS}명 이상이 모이면 검증 랭킹에 올라가요.
              </p>
            )}
          </div>
        </section>
      ) : (
        <section className="section section--compact">
          <p className="notice notice--info">
            아직 수행 기록이 없는 코스예요. 첫 번째로 걸어보고 점수를 만들어 주세요!
          </p>
        </section>
      )}

      <section className="section section--compact" aria-labelledby="trust-title">
        <div className="panel">
          <div className="panel__headline">
            <div>
              <p className="eyebrow" id="trust-title">
                Trust Score
              </p>
              <p className="panel__score panel__score--navy">{trustData.score}</p>
            </div>
            <ShieldCheck size={22} aria-hidden="true" className="panel__icon panel__icon--navy" />
          </div>
          <p className="formula">신뢰도 = 완주 검증 35 · 리뷰 신뢰도 25 · 수행자 수 20 · GPS 검증 10 · 데이터 품질 10</p>
          <div className="trust-items">
            {trustData.items.map((item) => (
              <TrustItem key={item.label} item={item} />
            ))}
          </div>
        </div>
      </section>

      {reasons.length > 0 && (
        <section className="section section--compact" aria-labelledby="reasons-title">
          <div className="section__header">
            <div>
              <p className="eyebrow">Why This Course</p>
              <h2 id="reasons-title">추천 이유</h2>
            </div>
          </div>
          <ul className="reason-list">
            {reasons.map((reason, i) => (
              // 문장이 중복될 수 있어 순서를 키로 씁니다 (목록은 정적).
              <li key={i} className="reason-item">
                {reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section section--compact" aria-labelledby="map-title">
        <div className="section__header">
          <div>
            <p className="eyebrow">Course Map</p>
            <h2 id="map-title">코스 지도</h2>
          </div>
        </div>
        <MapWrapper spots={course.spots} />
      </section>

      <section className="section section--compact" aria-labelledby="spots-title">
        <div className="section__header">
          <div>
            <p className="eyebrow">Course Spots</p>
            <h2 id="spots-title">코스 지점</h2>
          </div>
          <span className="section__count">{course.spots.length}곳</span>
        </div>

        <ol className="spot-list">
          {course.spots.map((spot, index) => {
            const subtitle = spotSubtitle(spot);
            return (
              <li className="spot-item" key={spot.id}>
                <span className="spot-item__index" aria-hidden="true">
                  {index + 1}
                </span>
                {spot.imageUrl ? (
                  <img className="spot-item__thumb" src={spot.imageUrl} alt="" loading="lazy" />
                ) : null}
                <div className="spot-item__body">
                  <strong>{spot.name}</strong>
                  {subtitle && <span>{subtitle}</span>}
                </div>
                <MapPinned size={18} aria-hidden="true" className="spot-item__status" />
              </li>
            );
          })}
        </ol>
      </section>

      {hasLocalReviews && (
        <section className="section section--compact" aria-labelledby="reviews-title">
          <div className="section__header">
            <div>
              <p className="eyebrow">My Reviews</p>
              <h2 id="reviews-title">내가 남긴 후기</h2>
            </div>
            <span className="section__count">{reviews.length}개</span>
          </div>
          <ul className="review-list">
            {reviews.map((review) => (
              <li key={review.id} className="review-item">
                <div className="review-item__header">
                  <StarRow rating={review.rating} />
                  <span className="review-item__score">{review.rating.toFixed(1)}</span>
                  {review.completionRate != null && review.completionRate < REVIEW_FULL_WEIGHT_COMPLETION && (
                    <span className="pill pill--muted">완주율 {review.completionRate}%</span>
                  )}
                  <time className="review-item__date" dateTime={review.createdAt}>
                    {formatDate(review.createdAt)}
                  </time>
                </div>
                {review.comment && <p className="review-item__comment">{review.comment}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sticky-action">
        <Link className="btn btn--primary" to={`/trace/${encodeURIComponent(course.id)}`}>
          <Footprints size={18} aria-hidden="true" />이 코스 걸어보기
        </Link>
      </div>
    </div>
  );
}

export default CourseDetailPage;
