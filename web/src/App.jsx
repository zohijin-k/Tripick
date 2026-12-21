import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import BottomNav from './components/BottomNav';
import NotFound from './components/NotFound';
import PageFallback from './components/PageFallback';
import HomePage from './pages/HomePage';

// 홈은 첫 화면이라 즉시 로드하고, 나머지 화면은 라우트 단위로 분할합니다.
const CourseDetailPage = lazy(() => import('./pages/CourseDetailPage'));
const CreateCoursePage = lazy(() => import('./pages/CreateCoursePage'));
const SmartCoursePage = lazy(() => import('./pages/SmartCoursePage'));
const TracePage = lazy(() => import('./pages/TracePage'));

/** 라우트가 바뀌면 맨 위로 스크롤 (뒤로가기는 브라우저 복원에 맡김) */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function App() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        본문으로 건너뛰기
      </a>
      <div className="app-frame">
        <ScrollToTop />
        <header className="app-header">
          <Link className="wordmark" to="/" aria-label="트리픽 홈">TRIPICK</Link>
          <BottomNav />
        </header>
        <main id="main-content" className="app-content" tabIndex={-1}>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<HomePage key="explore" />} />
              <Route path="/mine" element={<HomePage key="mine" mine />} />
              <Route path="/create" element={<CreateCoursePage />} />
              <Route path="/smart" element={<SmartCoursePage />} />
              <Route path="/courses/:courseId" element={<CourseDetailPage />} />
              <Route path="/trace/:courseId" element={<TracePage />} />
              <Route
                path="*"
                element={
                  <NotFound
                    title="페이지를 찾을 수 없어요"
                    description="주소가 바뀌었거나 삭제된 페이지입니다."
                  />
                }
              />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default App;
