import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatAverageRating, formatCompletionRate, isVerifiedCourse, scoreOf } from '../utils/courseMetrics';
import RouteGlyph from './RouteGlyph';

function CourseCard({ course, rank }) {
  const verified = isVerifiedCourse(course);
  return (
    <Link className="course-card" to={`/courses/${encodeURIComponent(course.id)}`}>
      {rank && (
        <span className="course-card__rank" aria-label={`TOP ${rank}`}>
          {rank}
        </span>
      )}
      <RouteGlyph spots={course.spots} />
      <div className="course-card__body">
        <p>
          {course.theme} · {course.distance} · {course.spotCount}곳
        </p>
        <h3>{course.title}</h3>
        <p>{course.spots?.[0]?.name ? `${course.spots[0].name} 출발` : course.area}</p>
      </div>
      <ChevronRight className="course-card__arrow" size={19} aria-hidden="true" />
      {verified && (
        <dl className="course-card__metrics">
          <div>
            <dt>TRIPICK</dt>
            <dd>{scoreOf(course).toFixed(1)}</dd>
          </div>
          <div>
            <dt>완주율</dt>
            <dd>{formatCompletionRate(course)}</dd>
          </div>
          <div>
            <dt>만족도</dt>
            <dd>★ {formatAverageRating(course)}</dd>
          </div>
          <div>
            <dt>수행자</dt>
            <dd>{course.performers}명</dd>
          </div>
        </dl>
      )}
    </Link>
  );
}

export default CourseCard;
