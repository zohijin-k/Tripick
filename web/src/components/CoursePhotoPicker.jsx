import { Camera } from 'lucide-react';
import { useRef, useState } from 'react';
import { courseImageFor } from '../data/courseImages';

// 브라우저에 저장할 작은 표지만 만들고 원본은 전송하지 않는다.
async function makeCover(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const width = Math.min(image.naturalWidth, image.naturalHeight * 16 / 9);
    const height = width * 9 / 16;
    canvas.width = Math.max(1, Math.min(960, width));
    canvas.height = Math.max(1, Math.round(canvas.width * 9 / 16));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2,
      width, height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function CoursePhotoPicker({ course, photo, onChange, busy, setBusy }) {
  const input = useRef(null);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(null);
  const src = photo || courseImageFor(course);
  const hasImage = src && failed !== src;
  const automatic = course.spots.some((s) => s.imageUrl) ? '장소 사진' : '테마 사진';

  async function pick(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setError('');
    setBusy(true);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setError('JPG, PNG 또는 WebP 사진을 선택해 주세요.');
        return;
      }
      onChange(await makeCover(file));
    } catch {
      setError('사진을 불러오지 못했어요. 다른 사진을 선택해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="course-photo">
      <input ref={input} type="file" hidden aria-label="대표 사진 파일" accept="image/jpeg,image/png,image/webp" onChange={pick} />
      <button type="button" className="course-photo__pick" disabled={busy} onClick={() => input.current.click()}>
        {hasImage && <img src={src} alt="" onError={() => setFailed(src)} />}
        <span><Camera size={16} aria-hidden="true" />{busy ? '준비 중…' : hasImage ? '사진 변경' : '사진 추가'}</span>
      </button>
      {photo ? (
        <button type="button" className="link-button" disabled={busy} onClick={() => { onChange(null); setError(''); }}>
          자동 사진으로 되돌리기
        </button>
      ) : hasImage && <span>{automatic} · 자동 선택</span>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
