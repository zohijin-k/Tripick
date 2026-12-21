import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

function NotFound({
  title = '코스를 찾을 수 없어요',
  description = '삭제되었거나 이 브라우저에 저장되지 않은 코스입니다. 내가 만든 코스는 만든 기기·브라우저에서만 볼 수 있어요.',
}) {
  return (
    <div className="page">
      <div className="empty-state empty-state--page">
        <div className="empty-state__icon" aria-hidden="true">
          <Compass size={26} />
        </div>
        <h1 className="empty-state__title">{title}</h1>
        <p className="empty-state__desc">{description}</p>
        <Link className="btn btn--primary btn--inline" to="/">
          홈으로 가기
        </Link>
      </div>
    </div>
  );
}

export default NotFound;
