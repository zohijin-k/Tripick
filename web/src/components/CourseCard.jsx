import { MapPin, Route } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  formatAverageRating,
  formatCompletionRate,
  isVerifiedCourse,
  MIN_VERIFIED_PERFORMERS,
} from '../utils/courseMetrics';
import { calculateTripickScore } from '../utils/score';

/**
 * @param {{course: object, rank?: number}} props rank가 없으면 '내 코스' 카드
 */
function CourseCard({ course, rank }) {
  const verified = isVerifiedCourse(course);
  const { totalScore, hiddenBonus } = calculateTripickScore(course);
  const isMine = rank == null;
  const badge = isMine ? 'MY' : verified ? `TOP ${rank}` : '신규';

  return (
    <Link className="course-card" to={`/courses/${encodeURIComponent(course.id)}`}>
      <div className="course-card__media">
        {course.imageUrl ? (
          <img
            className="course-card__img"
            src={course.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : null}
        <div className="course-card__overlay">
          <div className="course-card__badges">
            <span className={`pill${verified && !isMine ? ' pill--strong' : ''}`}>{badge}</span>
            <span className="pill">{course.theme}</span>
            {hiddenBonus > 0 && verified && <span className="pill pill--accent">숨은 전주</span>}
          </div>
          <div>
            <h3 className="course-card__title">{course.title}</h3>
            <p className="course-card__meta">
              <span>
                <MapPin size={13} aria-hidden="true" />
                {course.area}
              </span>
              <span>
                <Route size={13} aria-hidden="true" />
                {course.distance} · {course.spotCount}곳
              </span>
            </p>
          </div>
        </div>
      </div>

      {verified ? (
        <dl className="course-card__metrics">
          <div className="metric metric--primary">
            <dt>TRIPICK</dt>
            <dd>{totalScore}</dd>
          </div>
          <div className="metric">
            <dt>완주율</dt>
            <dd>{formatCompletionRate(course)}</dd>
          </div>
          <div className="metric">
            <dt>만족도</dt>
            <dd>{formatAverageRating(course)}</dd>
          </div>
          <div className="metric">
            <dt>수행자</dt>
            <dd>{course.performers}명</dd>
          </div>
        </dl>
      ) : (
        <p className="course-card__pending">
          검증 데이터를 모으는 중이에요 · 수행자 {course.performers ?? 0}/{MIN_VERIFIED_PERFORMERS}명
        </p>
      )}
    </Link>
  );
}

export default CourseCard;
