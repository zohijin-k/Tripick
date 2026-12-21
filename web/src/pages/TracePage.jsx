import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FlaskConical,
  MapPinned,
  MessageSquarePlus,
  Navigation,
  RefreshCw,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import MapWrapper from '../components/MapWrapper';
import NotFound from '../components/NotFound';
import ReviewModal from '../components/ReviewModal';
import PageFallback from '../components/PageFallback';
import { useServerCourses } from '../hooks/useServerCourses';
import { findCourse } from '../utils/courseStorage';
import {
  calculateDistanceMeters,
  computeSpeedMps,
  formatDistanceM,
  GEO_OPTIONS,
  GPS_RADIUS_M,
  hasCoords,
  isAccurateFix,
  isGeolocationSupported,
  isSpoofSpeed,
  MAX_GPS_ACCURACY_M,
  toFix,
} from '../utils/geo';
import { hasReviewedCourse, REVIEW_FULL_WEIGHT_COMPLETION, saveReview } from '../utils/reviewStorage';
import { spotSubtitle } from '../utils/spotInfo';
import {
  addCheckIn,
  CHECK_IN_METHOD,
  clearTrace,
  countByMethod,
  getLastTraceCourseId,
  loadTrace,
  saveTrace,
  setLastTraceCourseId,
} from '../utils/traceStorage';

const GEO_ERROR_MESSAGES = {
  1: '위치 권한이 거부되었어요. 브라우저 주소창의 위치 권한을 허용한 뒤 다시 시도해 주세요.',
  2: '현재 위치를 확인할 수 없어요. 실외로 이동하거나 잠시 후 다시 시도해 주세요.',
  3: '위치 확인이 지연되고 있어요. 계속 시도하는 중입니다…',
};

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** 코스가 바뀌면(trace A → B) 모든 상태가 초기화되도록 courseId를 key로 다시 마운트합니다. */
function TracePage() {
  const { courseId } = useParams();
  return <TraceSession key={courseId} courseId={courseId} />;
}

function TraceSession({ courseId }) {
  const { courses: serverCourses, status } = useServerCourses();
  const found = useMemo(() => findCourse(courseId, serverCourses), [courseId, serverCourses]);
  // 수행 중에는 처음 찾은 코스를 그대로 씁니다. 서버 목록이 새로 와도 진행 중인 화면이 바뀌지 않게 합니다.
  const [course, setCourse] = useState(found);
  if (!course && found) setCourse(found);
  if (!course) return status === 'loading' ? <PageFallback /> : <NotFound />;
  return <TraceView course={course} />;
}

function TraceView({ course }) {
  const courseId = course.id;
  const [trace, setTrace] = useState(() => loadTrace(courseId));
  const initialTraceRef = useRef(trace);
  const [statusMessage, setStatusMessage] = useState('');
  const [tracking, setTracking] = useState(false);
  const [fix, setFix] = useState(null); // 최신 GPS fix {lat,lng,accuracy,t}
  const [demoLocation, setDemoLocation] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [spoofSuspected, setSpoofSuspected] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewed, setReviewed] = useState(() => hasReviewedCourse(courseId));
  const lastAccurateFixRef = useRef(null);
  const checkingSpotIdRef = useRef(null);

  // ── 파생 상태 ──────────────────────────────────────────────────────────────
  const spotIds = useMemo(() => new Set(course.spots.map((s) => s.id)), [course]);
  const visitedIds = useMemo(
    () => trace.visitedSpotIds.filter((id) => spotIds.has(id)),
    [trace.visitedSpotIds, spotIds],
  );
  const methodBySpot = useMemo(
    () => Object.fromEntries(trace.checkIns.map((c) => [c.spotId, c.method])),
    [trace.checkIns],
  );
  const totalSpots = course.spots.length;
  const completedCount = visitedIds.length;
  const progressPercent = percent(completedCount, totalSpots);
  const gpsCount = countByMethod(trace, CHECK_IN_METHOD.GPS);
  const demoCount = countByMethod(trace, CHECK_IN_METHOD.DEMO);
  // 리뷰 가중치는 GPS로 검증된 진행률 기준 — 체험 체크인만으로는 완주로 인정하지 않습니다.
  const verifiedPercent = percent(
    visitedIds.filter((id) => methodBySpot[id] === CHECK_IN_METHOD.GPS).length,
    totalSpots,
  );
  const isCompleted = totalSpots > 0 && completedCount >= totalSpots;
  const currentSpot = course.spots.find((spot) => !visitedIds.includes(spot.id)) ?? null;

  const fixIsAccurate = isAccurateFix(fix);
  const userLocation = demoMode ? demoLocation : fix;
  const distanceToCurrent =
    currentSpot && fix ? calculateDistanceMeters(fix, currentSpot) : null;
  const canGpsCheckIn =
    tracking &&
    !demoMode &&
    fixIsAccurate &&
    !spoofSuspected &&
    currentSpot !== null &&
    hasCoords(currentSpot) &&
    distanceToCurrent !== null &&
    distanceToCurrent <= GPS_RADIUS_M;

  // ── 진행 기록 저장 (마운트 시 불필요한 쓰기 방지) ───────────────────────────
  useEffect(() => {
    if (trace === initialTraceRef.current) return;
    saveTrace(courseId, trace);
  }, [courseId, trace]);

  // ── 하단 내비 '수행 중' 탭 ─────────────────────────────────────────────────
  useEffect(() => {
    if (completedCount > 0 && !isCompleted) setLastTraceCourseId(courseId);
    else if (getLastTraceCourseId() === courseId && (isCompleted || completedCount === 0)) {
      setLastTraceCourseId(null);
    }
  }, [courseId, completedCount, isCompleted]);

  // ── 체크인 공통 ────────────────────────────────────────────────────────────
  const commitCheckIn = useCallback((spot, method, extra = {}) => {
    setTrace((prev) => addCheckIn(prev, { spotId: spot.id, method, ...extra }));
  }, []);

  // ── 리뷰 모달: 진행률이 70%를 처음 넘는 순간 한 번 (이미 리뷰했으면 생략) ──
  const prevProgressRef = useRef(progressPercent);
  useEffect(() => {
    const prev = prevProgressRef.current;
    prevProgressRef.current = progressPercent;
    if (reviewed) return;
    if (prev < REVIEW_FULL_WEIGHT_COMPLETION && progressPercent >= REVIEW_FULL_WEIGHT_COMPLETION) {
      setShowReviewModal(true);
    }
  }, [progressPercent, reviewed]);

  // ── GPS 추적 (watchPosition + clearWatch) ─────────────────────────────────
  useEffect(() => {
    if (!tracking) return undefined;
    if (!isGeolocationSupported()) {
      setGpsError('이 브라우저는 위치 정보를 지원하지 않아요. 체험 모드로 둘러볼 수 있어요.');
      setTracking(false);
      return undefined;
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setGpsError('보안 연결(https)에서만 위치를 확인할 수 있어요.');
      setTracking(false);
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const next = toFix(position);
        setGpsError('');
        setFix(next);
        // 부정확한 fix는 속도 계산(스푸핑 탐지)에도 쓰지 않습니다 — 오차가 가짜 속도를 만듭니다.
        if (!isAccurateFix(next)) return;
        const speed = computeSpeedMps(lastAccurateFixRef.current, next);
        if (speed !== null) setSpoofSuspected(isSpoofSpeed(speed));
        lastAccurateFixRef.current = next;
      },
      (error) => {
        setGpsError(GEO_ERROR_MESSAGES[error.code] ?? '위치를 가져오지 못했어요.');
        if (error.code === 1) setTracking(false);
      },
      GEO_OPTIONS,
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [tracking]);

  // ── 자동 체크인: 현재 목표 반경 50m 이내 + 정확도 50m 이하 + 스푸핑 의심 없음 ──
  useEffect(() => {
    if (!canGpsCheckIn || checkingSpotIdRef.current === currentSpot.id) return;
    checkingSpotIdRef.current = currentSpot.id;
    commitCheckIn(currentSpot, CHECK_IN_METHOD.GPS, {
      distanceMeters: Number(distanceToCurrent.toFixed(1)),
      accuracy: Math.round(fix.accuracy),
    });
    setStatusMessage(`${currentSpot.name} 도착 · GPS 자동 체크인 완료`);
  }, [canGpsCheckIn, currentSpot, distanceToCurrent, fix, commitCheckIn]);

  // ── 핸들러 ────────────────────────────────────────────────────────────────
  const handleToggleTracking = () => {
    if (tracking) {
      setTracking(false);
      setStatusMessage('GPS 자동 체크인을 멈췄어요.');
      return;
    }
    setGpsError('');
    setDemoMode(false);
    setStatusMessage('위치를 확인하는 중…');
    setTracking(true);
  };

  const handleStartDemo = () => {
    setTracking(false);
    setDemoMode(true);
    setStatusMessage('체험 모드를 시작했어요. 체험 체크인은 GPS 기록과 구분되어 저장돼요.');
  };

  const handleDemoCheckIn = () => {
    if (!currentSpot) return;
    if (hasCoords(currentSpot)) {
      setDemoLocation({ lat: Number(currentSpot.lat), lng: Number(currentSpot.lng) });
    }
    commitCheckIn(currentSpot, CHECK_IN_METHOD.DEMO, { distanceMeters: 0 });
    setStatusMessage(`${currentSpot.name} 도착 (체험) · 체크인 완료`);
  };

  const handleReset = () => {
    const empty = { visitedSpotIds: [], checkIns: [] };
    clearTrace(courseId);
    initialTraceRef.current = empty;
    setTrace(empty);
    setConfirmReset(false);
    setShowReviewModal(false);
    checkingSpotIdRef.current = null;
    prevProgressRef.current = 0;
    setStatusMessage('수행 기록을 초기화했어요. 작성한 리뷰는 유지됩니다.');
  };

  const handleReviewSubmit = ({ rating, comment }) => {
    if (!saveReview({ courseId, rating, comment, completionRate: verifiedPercent })) return false;
    setReviewed(true);
    setShowReviewModal(false);
    setStatusMessage('평가를 저장했어요. 감사합니다!');
    return true;
  };

  // ── 렌더 ──────────────────────────────────────────────────────────────────
  const statusLine = (() => {
    if (statusMessage) return statusMessage;
    if (isCompleted) return '모든 지점을 방문했어요. 수고하셨습니다!';
    if (demoMode) return '체험 모드: 버튼으로 다음 지점에 가상 도착할 수 있어요.';
    if (!tracking) return 'GPS 자동 체크인을 켜면 지점 50m 안에 도착할 때 자동으로 기록돼요.';
    return '위치를 추적하는 중이에요.';
  })();

  let gpsBadge = null;
  if (tracking && !demoMode && fix) {
    if (spoofSuspected) {
      gpsBadge = { tone: 'danger', label: '비정상 이동 감지 · 자동 체크인 보류' };
    } else if (!fixIsAccurate) {
      gpsBadge = {
        tone: 'warning',
        label: `GPS 정확도 낮음 (±${Math.round(fix.accuracy)}m) · ${MAX_GPS_ACCURACY_M}m 이하에서 체크인`,
      };
    } else if (distanceToCurrent !== null && currentSpot) {
      gpsBadge =
        distanceToCurrent <= GPS_RADIUS_M
          ? { tone: 'success', label: `${currentSpot.name} 도착` }
          : { tone: 'neutral', label: `${currentSpot.name}까지 ${formatDistanceM(distanceToCurrent)}` };
    }
  }

  return (
    <div className="page page--trace">
      <section className="trace-header" aria-labelledby="trace-title">
        <div className="trace-header__top">
          <p className="eyebrow">Trace Mode</p>
          {demoMode && (
            <span className="pill pill--warning">
              <FlaskConical size={12} aria-hidden="true" />
              체험 모드
            </span>
          )}
        </div>
        <h1 id="trace-title" className="page-title">
          {course.title}
        </h1>
        <div className="trace-stats">
          <div>
            <span>진행</span>
            <strong>
              {completedCount} / {totalSpots}
            </strong>
          </div>
          <div>
            <span>완주율</span>
            <strong>{progressPercent}%</strong>
          </div>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label="코스 진행률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
        >
          <div className="progress-track__fill" style={{ width: `${progressPercent}%` }} />
        </div>
        {(gpsCount > 0 || demoCount > 0) && (
          <p className="trace-header__split">
            GPS 검증 {gpsCount}곳{demoCount > 0 && ` · 체험 체크인 ${demoCount}곳 (검증 제외)`}
          </p>
        )}
      </section>

      <section className="section section--compact" aria-labelledby="next-title">
        <div className={`next-stop-card${isCompleted ? ' next-stop-card--done' : ''}`}>
          <div className="next-stop-card__icon" aria-hidden="true">
            {isCompleted ? <CheckCircle2 size={22} /> : <Navigation size={20} />}
          </div>
          <div className="next-stop-card__body">
            <p className="eyebrow">{isCompleted ? 'Completed' : '다음 목적지'}</p>
            <h2 id="next-title">{currentSpot ? currentSpot.name : '모든 지점 완료'}</h2>
            {currentSpot && spotSubtitle(currentSpot) && (
              <p className="next-stop-card__sub">{spotSubtitle(currentSpot)}</p>
            )}
            <p className="helper-text" role="status" aria-live="polite">
              {statusLine}
            </p>
          </div>
        </div>
      </section>

      <section className="section section--compact" aria-labelledby="live-map-title">
        <div className="section__header">
          <div>
            <p className="eyebrow">Live Map</p>
            <h2 id="live-map-title">코스 지도</h2>
          </div>
        </div>
        <MapWrapper
          spots={course.spots}
          activeSpotId={currentSpot?.id ?? null}
          completedSpotIds={visitedIds}
          userLocation={userLocation}
        />
        {gpsBadge && (
          <p className={`gps-status gps-status--${gpsBadge.tone}`} aria-live="polite">
            {gpsBadge.tone === 'danger' || gpsBadge.tone === 'warning' ? (
              <AlertTriangle size={15} aria-hidden="true" />
            ) : (
              <Crosshair size={15} aria-hidden="true" />
            )}
            {gpsBadge.label}
          </p>
        )}
        {gpsError && (
          <p className="notice notice--error" role="alert">
            {gpsError}
          </p>
        )}
      </section>

      {!isCompleted && (
        <section className="section section--compact" aria-label="체크인">
          <div className="action-stack">
            {demoMode ? (
              <>
                <button type="button" className="btn btn--demo" onClick={handleDemoCheckIn} disabled={!currentSpot}>
                  <FlaskConical size={18} aria-hidden="true" />
                  <span className="btn__stack">
                    <small>체험 모드 · 가상 이동</small>
                    {currentSpot ? `${currentSpot.name} 도착하기` : '완료'}
                  </span>
                </button>
                <p className="helper-text helper-text--center">
                  체험 체크인은 GPS 검증 기록과 구분되어 저장되고, 랭킹·완주 검증에 반영되지 않아요.
                </p>
                <button type="button" className="btn btn--ghost" onClick={() => setDemoMode(false)}>
                  체험 모드 끝내기
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`btn ${tracking ? 'btn--secondary' : 'btn--primary'}`}
                  onClick={handleToggleTracking}
                  aria-pressed={tracking}
                >
                  {tracking ? <Square size={16} aria-hidden="true" /> : <Crosshair size={18} aria-hidden="true" />}
                  {tracking ? 'GPS 자동 체크인 멈추기' : 'GPS 자동 체크인 시작'}
                </button>
                <p className="helper-text helper-text--center">
                  지점 {GPS_RADIUS_M}m 안에 도착하면 자동으로 체크인돼요. 위치 원좌표는 저장하지 않아요.
                </p>
                <button type="button" className="link-button" onClick={handleStartDemo}>
                  지금 전주에 없다면? <strong>체험 모드로 둘러보기 →</strong>
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {isCompleted && (
        <section className="section section--compact">
          <div className="action-stack">
            {!reviewed && (
              <button type="button" className="btn btn--primary" onClick={() => setShowReviewModal(true)}>
                <MessageSquarePlus size={18} aria-hidden="true" />
                코스 평가 남기기
              </button>
            )}
            <Link className="btn btn--secondary" to={`/courses/${encodeURIComponent(courseId)}`}>
              코스 상세로 돌아가기
            </Link>
          </div>
        </section>
      )}

      <section className="section section--compact" aria-labelledby="spot-status-title">
        <div className="section__header">
          <div>
            <p className="eyebrow">Spot Status</p>
            <h2 id="spot-status-title">지점별 방문 상태</h2>
          </div>
        </div>

        <ol className="spot-list">
          {course.spots.map((spot, index) => {
            const visited = visitedIds.includes(spot.id);
            const method = methodBySpot[spot.id];
            const isCurrent = currentSpot?.id === spot.id;
            const subtitle = spotSubtitle(spot);
            let statusText = isCurrent ? '현재 목표' : '방문 전';
            if (visited) statusText = method === CHECK_IN_METHOD.GPS ? 'GPS 체크인' : '체험 체크인';
            return (
              <li
                key={spot.id}
                className={`spot-item${visited ? ' spot-item--done' : ''}${isCurrent ? ' spot-item--current' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span className="spot-item__index" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="spot-item__body">
                  <strong>{spot.name}</strong>
                  <span>
                    {statusText}
                    {subtitle && ` · ${subtitle}`}
                  </span>
                </div>
                <span className="spot-item__status" aria-hidden="true">
                  {visited ? (
                    method === CHECK_IN_METHOD.GPS ? <CheckCircle2 size={18} /> : <FlaskConical size={18} />
                  ) : (
                    <MapPinned size={18} />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="section section--compact">
        {completedCount > 0 && !reviewed && !isCompleted && (
          <button type="button" className="btn btn--ghost" onClick={() => setShowReviewModal(true)}>
            <MessageSquarePlus size={17} aria-hidden="true" />
            지금까지 걸은 코스 평가하기
          </button>
        )}
        {confirmReset ? (
          <div className="confirm-box" role="group" aria-label="기록 초기화 확인">
            <p>방문 기록을 모두 지우고 처음부터 시작할까요? (작성한 리뷰는 유지돼요)</p>
            <div className="confirm-box__actions">
              <button type="button" className="btn btn--danger btn--inline" onClick={handleReset}>
                초기화
              </button>
              <button type="button" className="btn btn--ghost btn--inline" onClick={() => setConfirmReset(false)}>
                취소
              </button>
            </div>
          </div>
        ) : (
          completedCount > 0 && (
            <button type="button" className="link-button link-button--muted" onClick={() => setConfirmReset(true)}>
              <RefreshCw size={14} aria-hidden="true" />
              기록 초기화
            </button>
          )
        )}
      </section>

      {showReviewModal && (
        <ReviewModal
          courseTitle={course.title}
          progressPercent={progressPercent}
          completionRate={verifiedPercent}
          isDemo={demoCount > 0 && verifiedPercent < REVIEW_FULL_WEIGHT_COMPLETION}
          onSubmit={handleReviewSubmit}
          onClose={() => setShowReviewModal(false)}
        />
      )}
    </div>
  );
}

export default TracePage;
