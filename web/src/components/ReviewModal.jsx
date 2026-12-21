import { Star, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

const RATING_LABELS = {
  1: '아쉬웠어요',
  2: '별로였어요',
  3: '괜찮았어요',
  4: '좋았어요',
  5: '최고였어요!',
};

const STARS = [1, 2, 3, 4, 5];
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 완주 후 코스 평가 모달.
 * - Esc로 닫기, 열릴 때 별점에 포커스, 닫히면 이전 포커스로 복귀, Tab 포커스 트랩
 * - 별점은 radiogroup(roving tabindex, 방향키·Home·End 지원)
 */
/**
 * @param {object} props
 * @param {number} [props.progressPercent] 전체 진행률 (제목 문구)
 * @param {number} [props.completionRate] GPS로 검증된 진행률 — 70% 미만이면 가중치 1/3
 * @param {boolean} [props.isDemo] 체험 체크인 위주로 진행한 경우
 */
function ReviewModal({ courseTitle, progressPercent = 100, completionRate, isDemo = false, onSubmit, onClose }) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [failed, setFailed] = useState(false);
  const dialogRef = useRef(null);
  const starRefs = useRef([]);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descId = useId();
  const ratingLabelId = useId();
  const commentId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const displayRating = hoverRating || rating;
  const isPartial = completionRate != null && completionRate < 70;

  // 포커스 진입/복귀, Esc, 포커스 트랩, 배경 스크롤 잠금
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    starRefs.current[0]?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusables = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = overflow;
      // 모달을 연 버튼이 사라졌으면(예: 완주 후 체크인 버튼) 본문으로 포커스를 돌려 길을 잃지 않게 합니다.
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      } else {
        document.getElementById('main-content')?.focus();
      }
    };
  }, []);

  const selectRating = useCallback((value) => {
    const next = Math.min(5, Math.max(1, value));
    setRating(next);
    starRefs.current[next - 1]?.focus();
  }, []);

  const handleStarKeyDown = (event, value) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        selectRating(value + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        selectRating(value - 1);
        break;
      case 'Home':
        event.preventDefault();
        selectRating(1);
        break;
      case 'End':
        event.preventDefault();
        selectRating(5);
        break;
      default:
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (rating === 0) return;
    setFailed(onSubmit({ rating, comment }) === false);
  };

  return (
    // 배경 클릭으로 닫기는 마우스 보조 수단이며, 키보드 사용자는 Esc·닫기 버튼을 씁니다.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <button type="button" className="modal__close" onClick={onClose} aria-label="평가 닫기">
          <X size={18} aria-hidden="true" />
        </button>

        <p className="eyebrow">코스 리뷰</p>
        <h2 id={titleId} className="modal__title">
          {progressPercent >= 100 ? '코스 완주를 축하해요!' : '여기까지 걸어보니 어떠셨나요?'}
        </h2>
        <p id={descId} className="modal__subtitle">
          {courseTitle}
          {isPartial && (
            <span className="modal__note">
              {isDemo
                ? '체험 체크인은 GPS 검증 전이라, 이 리뷰는 평균에 1/3 가중치로 반영돼요.'
                : `GPS 완주율 ${completionRate}% 리뷰는 평균에 1/3 가중치로 반영돼요.`}
            </span>
          )}
        </p>

        <form onSubmit={handleSubmit}>
          <p id={ratingLabelId} className="sr-only">
            별점
          </p>
          <div className="star-rating" role="radiogroup" aria-labelledby={ratingLabelId}>
            {STARS.map((value) => {
              const checked = rating === value;
              const filled = value <= displayRating;
              return (
                <button
                  key={value}
                  ref={(el) => {
                    starRefs.current[value - 1] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={`${value}점 · ${RATING_LABELS[value]}`}
                  tabIndex={checked || (rating === 0 && value === 1) ? 0 : -1}
                  className={`star-btn${filled ? ' star-btn--filled' : ''}`}
                  onClick={() => selectRating(value)}
                  onKeyDown={(event) => handleStarKeyDown(event, value)}
                  onMouseEnter={() => setHoverRating(value)}
                  onMouseLeave={() => setHoverRating(0)}
                >
                  <Star size={34} strokeWidth={1.8} aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <p className="star-label" aria-live="polite">
            {displayRating > 0 ? RATING_LABELS[displayRating] : '별점을 선택해 주세요'}
          </p>

          <label className="sr-only" htmlFor={commentId}>
            한 줄 후기 (선택)
          </label>
          <textarea
            id={commentId}
            className="textarea"
            placeholder="한 줄 후기를 남겨보세요 (선택)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={80}
            rows={2}
          />
          <p className="textarea-count" aria-hidden="true">
            {comment.length}/80
          </p>

          <div className="modal__actions">
            {failed && (
              <p role="alert" className="notice notice--error">
                저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.
              </p>
            )}
            <button type="submit" className="btn btn--primary" disabled={rating === 0}>
              {failed ? '다시 저장하기' : '평가 저장하기'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              다음에 할게요
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ReviewModal;
