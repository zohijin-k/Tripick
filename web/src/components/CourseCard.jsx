import { useState } from 'react';
import { Link } from 'react-router-dom';
import { courseImageFor } from '../data/courseImages';
import { formatAverageRating, formatCompletionRate, isVerifiedCourse, scoreOf } from '../utils/courseMetrics';
import RouteGlyph from './RouteGlyph';

function CourseCard({ course, rank }) {
  const verified = isVerifiedCourse(course);
  const [failedUrl, setFailedUrl] = useState(null);
  const url = courseImageFor(course);
  const hasPhoto = url && url !== failedUrl;
  const departure = course.spots?.[0]?.name;
  return (
    <Link className="course-card" to={`/courses/${encodeURIComponent(course.id)}`}>
      <div className={`course-card__cover${hasPhoto ? '' : ' course-card__cover--route'}`}>
        {hasPhoto ? (
          <img
            src={url}
            alt=""
            loading={rank === 1 ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => setFailedUrl(url)}
          />
        ) : (
          <RouteGlyph spots={course.spots} />
        )}
        <div className="course-card__badges">
          {rank && <span aria-label={`TOP ${rank}`}>{rank}위</span>}
          {!verified && !course.isUserCreated && <span>신규</span>}
          <span>{course.theme}</span>
        </div>
        <div className="course-card__caption">
          <h3>{course.title}</h3>
          <p>
            {departure ? `${departure} 출발` : course.area} · {course.distance} · {course.spotCount}곳
          </p>
        </div>
      </div>
      {verified && (
        <div className="course-card__metrics">
          <strong>TRIPICK {scoreOf(course).toFixed(1)}</strong>
          <span>완주율 {formatCompletionRate(course)}</span>
          <span className="rating-value">★ {formatAverageRating(course)}</span>
          <span>수행자 {course.performers}명</span>
        </div>
      )}
    </Link>
  );
}

export default CourseCard;
