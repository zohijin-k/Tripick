# TRIPICK (트리픽)

> **직접 걸어서 검증하는 전주 여행 코스**
> 실제로 걸은 사람의 GPS 체크인으로 코스와 별점을 검증하고, 한옥마을에 몰리지 않도록 숨은 전주를 더 높이 추천합니다.

`2026 관광데이터 활용 공모전 · 웹·앱 개발 부문` 출품작 · Team **Retour**

## 기획 의도

처음 가는 여행지의 코스를 짤 때는 주로 블로그나 여행 홍보 글을 찾아봤습니다. 하지만 추천 글이 광고인지, 그 코스를 직접 따라가 본 사람들도 만족했는지는 알기 어려웠습니다.

트리픽에서는 한 여행자가 전주 여행 코스를 올리면 다른 여행자들이 그 길을 따라 걸으며 별점을 남깁니다. 다음 여행자는 GPS 체크인으로 확인한 완주율과 별점을 함께 보고 코스를 고를 수 있습니다.

## 바로 써보기

| 채널 | 링크 | 비고 |
|---|---|---|
| 안드로이드 앱 | https://onesto.re/0001008195 | 원스토어 · 메인 서비스 |
| 웹 | https://tripick-retour.vercel.app | 로그인 없이 이용 · 서버의 실제 코스 표시 |
| API | https://tripick-api.onrender.com/api | 공개 베타 |
| API 문서 | https://tripick-api.onrender.com/api-docs | Swagger |

- **로그인이 필요 없습니다.** 앱은 처음 실행할 때 기기별 계정을 자동으로 만들고, 웹은 계정 없이 동작합니다.
- **전주에 없어도 끝까지 체험할 수 있습니다.** 코스 상세 → **이 코스 걸어보기** → **체험 모드로 둘러보기**를 누르면 GPS 없이 체크인·완주·리뷰까지 진행됩니다. 체험 기록은 실제 GPS 기록과 구분해 저장하고, 별점·랭킹 집계에서는 제외합니다.

## 화면

### 안드로이드 앱 · 카카오맵 코스 지도 (1.0.3)

<img src="docs/screenshots/app-kakao-map.png" alt="안드로이드 앱의 전주 야경 산책로 상세 화면. 카카오맵 위에 5개 지점의 번호와 경로가 표시된다" width="300" />

실제 안드로이드 기기에서 캡처한 화면입니다. 코스 상세의 경로를 카카오맵 위에 표시하고, 지도를 불러오지 못하면 좌표로 그린 경로 도식을 대신 보여 줍니다.

### 모바일 앱 미리보기

예시 데이터로 구성한 개발 버전을 React Native Web에서 캡처했습니다. 실제 기기에서는 글꼴과 유리 효과가 다르게 보일 수 있습니다.

| 사진으로 코스 둘러보기 | 코스 상세 | 내 코스에 저장 |
|---|---|---|
| ![전주 여행 코스 사진 카드](docs/screenshots/app-preview-home.png) | ![전주 야경 산책로의 지표와 경로](docs/screenshots/app-preview-detail.png) | ![자동 생성한 코스의 이름 편집과 저장](docs/screenshots/app-preview-save.png) |

<details>
<summary>웹 화면 보기</summary>

| 검증 랭킹 TOP 5 (예시 데이터) | 미식 시드 코스 상세 | 코스 수행 (GPS 체크인) | 자동 코스 생성 (TourAPI 관광지) |
|---|---|---|---|
| ![웹 홈](docs/screenshots/web-home.png) | ![웹 코스 상세](docs/screenshots/web-detail.png) | ![웹 코스 수행](docs/screenshots/web-trace.png) | ![웹 자동 생성](docs/screenshots/web-smart.png) |

</details>

<details>
<summary>원스토어 배포 버전의 안드로이드 화면 보기</summary>

| 홈 | 코스 상세 | 코스 수행 |
|---|---|---|
| ![배포 버전 홈](docs/screenshots/home.png) | ![배포 버전 코스 상세](docs/screenshots/detail.png) | ![배포 버전 코스 수행](docs/screenshots/trace.png) |

</details>

## 핵심 기능

### 1. 체크인 기반 검증 별점
지점 50m 안에 GPS로 체크인한 사람만 그 지점에 별점을 남길 수 있습니다. 지점 목록에는 `★ 4.5 · 검증된 방문자 12명`처럼 검증된 방문자의 평가만 보입니다. 코스 리뷰도 GPS 완주율이 70% 이상이면 가중치 1, 그보다 낮으면 1/3을 줍니다. 체험 체크인만 있거나 코스 제작자 본인이 쓴 리뷰는 0으로 계산합니다.

### 2. 숨은 전주 보너스 점수식
한옥마을 중심 600m 밖 코스에는 **분산 보너스 +20%**, 다른 사람이 GPS로 2회 이상 확인한 숨은 스팟마다 **발굴 보너스 +10%(최대 +20%)**를 더합니다. 점수 순으로 추천하기 때문에 객리단길·서학동·남부시장처럼 덜 알려진 코스가 자연스럽게 위로 올라옵니다.

### 3. 위치 정보 온디바이스 처리
실시간 좌표는 기기 안에서만 씁니다. 서버로는 지점까지의 거리와 이동 속도 같은 파생값만 보내고, 서버는 원좌표를 저장하지 않습니다. 시속 144km를 넘는 비정상 이동이 감지되면 체크인을 거부해 위치 조작을 막습니다.

### 4. 전주 미식 시드 코스
전주는 2012년 국내 최초로 유네스코 음식창의도시로 지정됐습니다. 이 정체성을 담은 **새벽 콩나물국밥 로드**와 **가맥 골목 투어**를 비롯해 9개 코스를 기본으로 제공합니다.

### 5. 숨은 스팟 발굴
자동 생성한 코스에 내가 아는 로컬 스팟을 이름과 현재 위치로 추가할 수 있습니다. 다른 사람이 GPS로 2회 이상 체크인하면 "검증된 숨은 스팟"이 되어 발굴 보너스에 반영됩니다.

### 그 밖의 기능
- **자동 코스 생성**: 여행 스타일·소요 시간·이동 방식을 고르면 TourAPI 관광지 중에서 동선이 짧은 코스를 짜 줍니다. 테마에 맞는 장소를 먼저 고르고, 최근접 이웃 탐색과 2-opt로 방문 순서를 정합니다.
- **지금 전주는**: TourAPI 축제·행사 정보로 진행 중이거나 다가오는 전주 행사를 홈에서 보여 줍니다.
- **지도**: 웹은 카카오맵 위에 코스 경로와 지점 순서를 그리고, 지도를 불러오지 못하면 자체 경로 미리보기로 대신합니다.

## TRIPICK Score

[서버의 점수 계산](backend/src/courses/courses.service.ts)은 GPS 체크인이 하나라도 있는 수행자를 세고, 그중 모든 지점을 확인한 사람의 비율을 완주율로 씁니다. 만족도는 리뷰 가중치를 반영한 평균 별점입니다.

```text
참여 점수 = min(100, log₁₀(수행자 수 + 1) / log₁₀(100) × 100)
기본 점수 = 0.5 × 완주율(%) + 0.3 × (평균 별점 / 5 × 100) + 0.2 × 참여 점수
최종 점수 = min(100, 기본 점수 × (1 + 분산 보너스 + 발굴 보너스))
```

- 좌표가 있는 지점의 과반이 한옥마을 중심 반경 600m 안에 있으면 핵심권 코스로 보고 분산 보너스를 주지 않습니다.
- 예: 기본 점수 70점, 핵심권 밖, 검증된 숨은 스팟 1곳 → 70 × (1 + 0.2 + 0.1) = 91점
- 수행자 5명 이상이고 평균 별점이 있는 코스만 "검증된 코스" 랭킹에 오릅니다.
- 점수가 같으면 **수행자 수 → 조회자 수** 순으로 정렬합니다. 조회자는 코스 상세를 본 고유 사용자 수이며, 같은 사람은 한 번만 세고 코스 제작자는 세지 않습니다.

## 활용 데이터

| 데이터 | 사용처 |
|---|---|
| 한국관광공사 TourAPI 4.0 `areaBasedList2` (지역기반 관광정보) | 자동 코스 생성의 전주 관광지 후보, 코스 만들기의 장소 목록 |
| 한국관광공사 TourAPI 4.0 `searchFestival2` (축제·행사) | 홈 "지금 전주는" 영역. 진행·예정 행사가 없는 비수기에는 최근 행사를 "지난 행사"로 표시 |
| 한국관광공사 관광지 대표 이미지 | 시드 코스와 장소의 대표 사진 |
| 네이버 지도 좌표 (참고 자료) | 콩나물국밥집·가맥집 등 로컬 스팟 좌표 확정 |

TourAPI는 **백엔드에서만** 호출합니다. 전주는 법정동 코드(전북특별자치도 `52`, 완산구 `111`·덕진구 `113`)로 조회합니다. 예전 지역코드(`37`/`12`)로는 일부 항목만 나오기 때문입니다. 키는 서버 환경변수 `TOUR_API_KEY`로만 관리하고 앱·웹 코드에는 넣지 않습니다. 관광지는 6시간, 축제는 1시간 동안 서버에 캐시합니다.

## 구조

```
tripick/
├── app/        # React Native · Expo 54 · TypeScript — 메인 안드로이드 앱
├── web/        # React 18 · Vite — 웹 (Vercel)
├── backend/    # NestJS · Prisma · PostgreSQL(Neon) — API 서버, TourAPI 프록시 (Render)
└── docs/       # 스크린샷, 코스 대표 이미지
```

| 패키지 | 기술 | 문서 |
|---|---|---|
| `app/` | React Native 0.81 · Expo 54 · React Navigation 7 · expo-location | [`app/README.md`](app/README.md) |
| `web/` | React 18 · Vite 5 · React Router 6 · 카카오맵 JavaScript SDK | [`web/README.md`](web/README.md) |
| `backend/` | NestJS · Prisma · PostgreSQL · JWT · Swagger | [`backend/README.md`](backend/README.md) |

백엔드는 요청 횟수 제한, 보안 헤더(helmet), 입력 검증, scrypt 비밀번호 해싱, 전역 예외 처리를 적용했습니다. 서버에 연결할 수 없을 때 앱과 웹은 내장 예시 데이터로 화면을 유지하고, 웹은 예시라는 안내를 함께 보여 줍니다.

### 서버의 코스 평가 코드

[코스 서비스](backend/src/courses/courses.service.ts)에서 사용자별 기록을 모은 뒤 [리뷰 가중치](backend/src/courses/scoring/reviews.ts)와 [랭킹 점수](backend/src/courses/scoring/ranking.ts)를 계산합니다. [거리 계산](backend/src/courses/scoring/distance.ts)은 주변 검색, 체크인 검증, 분산 보너스 판정에서 공유합니다. 경계값은 [점수 테스트](backend/test/course-scoring.test.mjs)에서 DB 없이 확인할 수 있습니다.

## 실행 방법

### 앱

```bash
cd app
npm install
cp .env.example .env   # EXPO_PUBLIC_API_BASE_URL=https://tripick-api.onrender.com/api
npx expo start
```

실기기(Expo Go)에서 로컬 백엔드에 붙을 때는 `localhost` 대신 컴퓨터의 로컬 IP를 쓰세요(`ipconfig getifaddr en0`).

### 백엔드

```bash
cd backend
npm install
cp .env.example .env   # DATABASE_URL, TOUR_API_KEY 입력
npm run start:dev      # http://localhost:3000/api · 문서 http://localhost:3000/api-docs
```

키가 없어도 서버는 뜨고 관광지·축제 API만 503을 돌려줍니다. PostgreSQL·Prisma 로컬 설정과 Neon 운영 DB 연결은 [`backend/README.local-setup.md`](backend/README.local-setup.md)를 참고하세요.

### 웹

```bash
cd web
npm install
cp .env.example .env   # VITE_API_BASE_URL, VITE_KAKAO_MAP_KEY
npm run dev            # http://localhost:5173
```

`VITE_API_BASE_URL`(끝에 `/api` 포함)을 비워 두면 서버 없이 내장 예시 코스와 관광지 데이터를 씁니다. 카카오맵 키가 없거나 등록되지 않은 도메인이면 자체 경로 미리보기로 대신합니다.

## 테스트 · 운영

push와 PR마다 GitHub Actions([`ci.yml`](.github/workflows/ci.yml))가 아래 검사를 실행합니다.

| 패키지 | 명령 | 내용 |
|---|---|---|
| app | `npx tsc --noEmit` · `npm test` | 타입 검사, 점수식·경로 계획·지도 투영·검색 단위 테스트 |
| web | `npm run lint` · `npm test` · `npm run build` | ESLint(react-hooks·jsx-a11y), Vitest 단위·렌더 테스트 |
| backend | `npm run test:unit` · `npm test` | DB 없는 단위 테스트, 실제 PostgreSQL 대상 API 통합 테스트 |

- 배포: 백엔드는 Render, 웹은 Vercel, DB는 Neon을 씁니다.
- 서버 유지: Render 무료 인스턴스가 잠들지 않도록 [`keepalive.yml`](.github/workflows/keepalive.yml)이 10분마다 DB를 건드리지 않는 `/api-docs`를 호출합니다. 별도로 UptimeRobot이 API와 웹을 5분마다 확인하고, 응답이 없으면 메일로 알립니다.

## Team Retour

전주를 걷고, 데이터로 검증하는 여행을 만듭니다.
