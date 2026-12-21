import { Loader2 } from 'lucide-react';

function PageFallback() {
  return (
    <div className="page-fallback" role="status" aria-live="polite">
      <Loader2 size={24} className="spin" aria-hidden="true" />
      <span>화면을 불러오는 중…</span>
    </div>
  );
}

export default PageFallback;
