import { Compass, Footprints, Map, PlusCircle, Route } from 'lucide-react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { findCourse } from '../utils/courseStorage';
import { getLastTraceCourseId } from '../utils/traceStorage';
import LiquidRefraction from './LiquidRefraction';

const getNavClassName = ({ isActive }) =>
  isActive ? 'bottom-nav__item bottom-nav__item--active' : 'bottom-nav__item';

function BottomNav() {
  // 라우트가 바뀔 때마다 다시 렌더링해 '수행 중' 탭을 최신 상태로 유지합니다.
  const { pathname } = useLocation();
  // 진행 중인 수행이 있으면 바로 돌아갈 수 있는 탭을 보여줍니다.
  const lastTraceId = getLastTraceCourseId();
  const hasActiveTrace = Boolean(lastTraceId && findCourse(lastTraceId));

  const items = [
    { to: '/', end: true, label: '둘러보기', Icon: Compass },
    { to: '/smart', label: '자동 생성', Icon: Route },
    { to: '/create', label: '직접 만들기', Icon: PlusCircle },
    { to: '/mine', label: '내 코스', Icon: Map },
  ];
  if (hasActiveTrace) {
    items.push({ to: `/trace/${encodeURIComponent(lastTraceId)}`, label: '수행 중', Icon: Footprints });
  }

  // 유리 방울(indicator)이 놓일 칸. 상세 화면처럼 해당 탭이 없으면 숨깁니다.
  const activeIndex = items.findIndex(({ to, end }) =>
    matchPath({ path: to, end: Boolean(end) }, pathname),
  );

  return (
    <nav
      className="bottom-nav liquid-glass"
      aria-label="주요 메뉴"
      style={{ '--nav-cols': items.length, '--nav-active': Math.max(activeIndex, 0) }}
    >
      <LiquidRefraction />
      <div className="bottom-nav__track">
        <span
          className={`bottom-nav__indicator${activeIndex < 0 ? ' bottom-nav__indicator--hidden' : ''}`}
          aria-hidden="true"
        >
          {/* key가 바뀔 때마다 늘어났다 돌아오는 '물방울' 애니메이션을 다시 재생 */}
          <span key={activeIndex} className="bottom-nav__blob" />
        </span>
        {items.map(({ to, end, label, Icon }) => (
          <NavLink key={label} to={to} end={end} className={getNavClassName}>
            <Icon className="bottom-nav__icon" size={22} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export default BottomNav;
