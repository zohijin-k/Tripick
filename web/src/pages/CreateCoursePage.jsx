import { ArrowLeft, Check, Loader2, MapPin, Bookmark, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useJeonjuSpots } from '../hooks/useJeonjuSpots';
import CoursePhotoPicker from '../components/CoursePhotoPicker';
import { buildUserCourse } from '../utils/courseBuilder';
import { saveUserCourse } from '../utils/courseStorage';
import { formatRouteDistance } from '../utils/geo';

const THEMES = ['야경', '카페', '예술', '로컬', '시장', '자연', '음식', '역사'];
const MIN_SPOTS = 2;

function CreateCoursePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [title, setTitle] = useState('');
  const [theme, setTheme] = useState('');
  const [selectedSpots, setSelectedSpots] = useState([]);
  const [filter, setFilter] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const { spots, loading, source } = useJeonjuSpots();
  const titleId = useId();
  const themeLabelId = useId();
  const spotsLabelId = useId();
  const filterId = useId();

  const selectedIds = useMemo(() => new Set(selectedSpots.map((s) => s.id)), [selectedSpots]);
  const visibleSpots = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return spots;
    return spots.filter((s) => `${s.name} ${s.category ?? ''} ${s.address ?? ''}`.toLowerCase().includes(needle));
  }, [spots, filter]);

  const toggleSpot = (spot) => {
    setSelectedSpots((prev) =>
      prev.some((s) => s.id === spot.id) ? prev.filter((s) => s.id !== spot.id) : [...prev, spot],
    );
  };

  const trimmedTitle = title.trim();
  const hint = !trimmedTitle
    ? '코스 이름을 입력해 주세요'
    : !theme
      ? '테마를 선택해 주세요'
      : selectedSpots.length < MIN_SPOTS
        ? `장소를 ${MIN_SPOTS - selectedSpots.length}곳 더 선택해 주세요`
        : '';
  const isValid = !hint && !photoBusy;

  const handleSave = (event) => {
    event.preventDefault();
    if (!isValid) return;
    const course = buildUserCourse({
      idPrefix: 'user',
      title: trimmedTitle,
      theme,
      spots: selectedSpots,
      imageUrl: photo ?? undefined,
    });
    if (!saveUserCourse(course)) {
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
          onClick={() => (location.key === 'default' ? navigate('/') : navigate(-1))}
          aria-label="뒤로 가기"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div>
          <p className="eyebrow">직접 만들기</p>
          <h1 className="page-nav__title">내 코스 만들기</h1>
        </div>
      </header>

      <form className="form" onSubmit={handleSave} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor={titleId}>
            코스 이름
          </label>
          <input
            id={titleId}
            className="input"
            type="text"
            placeholder="예: 전동성당 야경 코스"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={30}
            autoComplete="off"
          />
        </div>

        <div className="form-group">
          <p className="form-label" id={themeLabelId}>
            테마
          </p>
          <div className="chip-group" role="group" aria-labelledby={themeLabelId}>
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                className="chip"
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <div className="form-group__label-row">
            <p className="form-label" id={spotsLabelId}>
              장소 선택{' '}
              <span className="form-label__sub">
                {selectedSpots.length > 0 ? `${selectedSpots.length}곳 선택됨` : `최소 ${MIN_SPOTS}곳`}
              </span>
            </p>
            {!loading && (
              <span className={`source-badge${source === 'api' ? ' source-badge--api' : ''}`}>
                {source === 'api' ? `TourAPI · ${spots.length}곳` : '내장 관광지 데이터'}
              </span>
            )}
          </div>

          {selectedSpots.length > 0 && (
            <>
              <ol className="selected-spots" aria-label="선택한 장소 (방문 순서)">
                {selectedSpots.map((s, i) => (
                  <li key={s.id} className="selected-spot-tag">
                    {i + 1}. {s.name}
                    <button type="button" onClick={() => toggleSpot(s)} aria-label={`${s.name} 빼기`}>
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
              {selectedSpots.length >= MIN_SPOTS && (
                <p className="helper-text">선택 순서대로 걷는 직선 거리 약 {formatRouteDistance(selectedSpots)}</p>
              )}
            </>
          )}

          {loading ? (
            <div className="loading-box" role="status">
              <Loader2 size={18} className="spin" aria-hidden="true" />
              <span>관광지 정보를 불러오는 중…</span>
            </div>
          ) : (
            <>
              <div className="search-box search-box--compact">
                <Search size={16} aria-hidden="true" />
                <label htmlFor={filterId} className="sr-only">
                  장소 검색
                </label>
                <input
                  id={filterId}
                  type="search"
                  placeholder="장소 이름·카테고리 검색"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  autoComplete="off"
                />
                {filter && (
                  <button
                    className="search-box__clear"
                    type="button"
                    onClick={() => setFilter('')}
                    aria-label="장소 검색어 지우기"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <div className="spot-picker" role="group" aria-labelledby={spotsLabelId}>
                {visibleSpots.length === 0 && (
                  <p className="spot-picker__empty">‘{filter.trim()}’와 일치하는 장소가 없어요.</p>
                )}
                {visibleSpots.map((spot) => {
                  const isSelected = selectedIds.has(spot.id);
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      className="spot-pick-item"
                      aria-pressed={isSelected}
                      onClick={() => toggleSpot(spot)}
                    >
                      <MapPin size={15} className="spot-pick-item__pin" aria-hidden="true" />
                      <span className="spot-pick-item__text">
                        <span className="spot-pick-item__name">{spot.name}</span>
                        {spot.address && <span className="spot-pick-item__addr">{spot.address}</span>}
                      </span>
                      {spot.category && <span className="spot-pick-item__cat">{spot.category}</span>}
                      {isSelected && <Check size={16} className="spot-pick-item__check" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="form-group">
          <CoursePhotoPicker
            course={{ isUserCreated: true, theme, spots: selectedSpots }}
            photo={photo}
            onChange={setPhoto}
            busy={photoBusy}
            setBusy={setPhotoBusy}
          />
        </div>

        <div className="sticky-action">
          {(hint || error) && (
            <p className="sticky-action__hint" role="status">
              {hint || error}
            </p>
          )}
          <button type="submit" className="btn btn--primary" disabled={!isValid}>
            <Bookmark size={18} aria-hidden="true" />
            {error ? '다시 저장하기' : '내 코스에 저장'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default CreateCoursePage;
