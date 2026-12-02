# 찬양방 웹앱 (Next.js)

UGC 찬양 노래방 플랫폼의 MVP입니다. 지연 없는 재생, 키 13개 사전 렌더링, Stripe와 PayPal 결제, 크리에이터 정산까지 구현되어 있습니다.

## 빠르게 실행하기

```bash
cd web
npm install
npm run media:demo      # 데모 곡 4개의 MR과 가이드 렌더링 → 키 13개 생성 (ffmpeg + rubberband 필요, 약 2분)
npm run dev             # http://localhost:3000
```

결제 키가 없으면 모든 결제가 **데모 모드**로 동작합니다. 실제 돈은 오가지 않고, 원장(ledger)에만 기록되어 정산 화면에 반영됩니다. 실제 결제를 연결하려면 `.env.example`을 `.env.local`로 복사하고 값을 채우세요.

## 노래방이 렉 없이 동작하는 이유

| 원칙 | 구현 위치 |
|---|---|
| 시계는 `AudioContext.currentTime` 하나만 사용. 가사는 매 프레임 이 값을 읽어 DOM 클래스만 바꾸고, React 리렌더링은 하지 않음 | `lib/audio/engine.ts`, `components/Player.tsx` |
| 곡 전체를 받아서 디코딩한 뒤 재생하므로, 재생 중 버퍼링이 없음. 인접 키(±1)도 미리 받아 둠 | `KaraokeEngine.prepare()`, `warm()` |
| 키 변경은 서버에서 미리 만든 파일로 교체. 같은 위치에서 30ms 크로스페이드로 이어 붙임 | `lib/processing.ts` (Rubber Band), `KaraokeEngine.setKey()` |
| MR과 가이드 멜로디를 같은 샘플 시각에 시작해서 항상 정렬됨 | `startAt()` |
| 출력 지연(`outputLatency`)과 사용자 보정값(블루투스용)을 가사 시계에서 빼서 보정 | `position()`, 싱크 맞추기 슬라이더 |
| AAC(m4a)로 인코딩해서 iOS Safari를 포함한 모든 브라우저에서 디코딩 가능. 재생은 사용자의 탭으로 시작 | `renderKeys()`, `togglePlay()` |

## 방송 연결

찬양 화면 아래의 **방송 연결** 패널에서 씁니다.

| 방식 | 쓰는 곳 | 동작 |
|---|---|---|
| **OBS 자막** `/live/<세션>?view=overlay` | 유튜브 예배 중계를 OBS로 하는 교회 | 투명 배경 가사 자막. OBS 브라우저 소스(1920×1080)로 추가 |
| **프로젝터 · TV 화면** `/live/<세션>?view=screen` | 예배당 스크린, 소그룹 TV | 큰 글씨 가사 화면, 전체 화면 버튼 |
| **OBS 자막 + 반주** `…&audio=1` | 반주를 OBS가 직접 내보낼 때 | 자막 화면이 반주도 같은 위치로 따라 재생 (0.08초 넘게 어긋나면 다시 맞춤) |
| **직접 송출 (RTMP)** | OBS 없이 노트북 하나로 방송 | 브라우저가 가사 화면(캔버스 720p30), 반주, 마이크를 섞어 중계 서버로 보내고, 중계 서버가 YouTube · Facebook · Twitch · 기타 RTMP로 동시에 송출 |

- **동기화:** 찬양 인도자 화면이 재생, 일시정지, 이동, 키 변경을 세션에 보냅니다. 각 화면은 서버 시계에 맞춰(NTP 방식, 왕복 지연이 가장 짧은 샘플 기준) 같은 위치를 계산하고, 서버는 SSE로 상태를 밀어줍니다. 재생 중에는 3초마다 기준점을 다시 맞춥니다.
- **마이크 지연 보정:** 목소리는 입력 지연만큼 늦게 들어오므로, 반주를 그만큼(기본 40ms) 늦춰 섞습니다. 출력은 리미터를 거쳐 클리핑을 막습니다.
- **중계 서버 (`relay/server.ts`):** ffmpeg 하나로 한 번만 인코딩한 뒤 tee로 여러 곳에 보냅니다. 플랫폼 하나가 실패해도 나머지는 계속 송출됩니다. H.264 2.5Mbps, 키프레임 2초 간격(YouTube·Facebook 권장), AAC 128k.
  - 스트림 키는 저장하지 않고, 로그에는 앞 4자만 남깁니다.
  - 기타 RTMP는 `RELAY_ALLOW_CUSTOM=1`일 때만 허용되고, 내부망 주소는 항상 막힙니다.
  - 접속 토큰은 앱이 HMAC으로 서명하며 10분 뒤 만료됩니다.

```bash
# 중계 서버 실행 (ffmpeg 필요, CPU 1코어 정도 사용 / 송출 1개당)
RELAY_SECRET=... RELAY_ALLOWED_ORIGINS=https://your.app npm run relay
# 앱 쪽: RELAY_URL=wss://relay.your.app/stream, RELAY_SECRET=같은 값
```

중계 서버는 계속 실행되는 서버(Fly.io, Railway, VPS 등)에 띄워야 합니다. Vercel 같은 서버리스에서는 동작하지 않습니다. 라이브 세션 상태는 메모리에 있으므로 앱 서버도 1대 전제이며, 여러 대로 늘릴 때는 Redis pub/sub로 바꿉니다 (`lib/live/hub.ts`).

## 구조

```
app/
  page.tsx                 곡 목록
  sing/[id]/page.tsx       노래방 + 후원
  studio/page.tsx          업로드 (MR + 가이드 + LRC 가사, 권리 선언)
  creators/page.tsx        정산 현황, 정산 수단 등록, 운영자 정산 실행
  pricing/page.tsx         구독 (Stripe / PayPal)
  live/[id]/page.tsx       OBS 자막 · 프로젝터 화면 (세션을 따라가는 화면)
  api/live/*               시계 동기화, 세션 생성, 상태 전송, SSE, 중계 토큰
  media/[...path]          로컬 음원 서빙 (R2를 쓰면 미사용)
  api/upload               업로드 → 음량 정규화 → 키 13개 → (R2) → 게시
  api/pay/stripe/*         후원 Checkout, 구독 Checkout, Connect 온보딩, 웹훅
  api/pay/paypal/*         주문 생성과 승인(capture), 구독 확인, 웹훅
  api/pay/demo             결제 키가 없을 때만 동작하는 데모 결제
  api/admin/close-month    월 마감: 구독 순매출 × 50%를 재생 수 비례로 배분
  api/admin/payouts        잔액 $10 이상 지급: Stripe transfer 또는 PayPal Payouts
lib/
  audio/engine.ts          노래방 오디오 엔진
  lyrics.ts                LRC / Enhanced LRC 파서, 줄 탐색
  fees.ts                  수수료와 후원 분배 (정수 센트)
  payouts.ts               로열티 배분 (최대잉여법), 잔액 계산
  store.ts                 JSON 파일 DB (Postgres로 교체 예정, 함수 시그니처 유지)
  processing.ts            ffmpeg: loudnorm, rubberband, AAC
  payments/                stripe.ts, paypal.ts, record.ts
  live/                    timeline(시계·위치), hub(세션), canvas(송출 화면), destinations(RTMP), token
relay/
  server.ts                WebSocket → ffmpeg → RTMP 다중 송출 중계 서버
scripts/
  render_demo_mr.py        content/scores/*.txt → MR, 가이드, 음절 타이밍
  make_keys.ts             키 13개 렌더링과 카탈로그 등록
  upload-r2.mjs            렌더링된 음원을 R2에 업로드
```

## 결제 흐름

| | Stripe (카드) | PayPal |
|---|---|---|
| 후원 | Checkout. 크리에이터가 Connect를 연결했으면 destination charge로 바로 입금되고, 플랫폼은 수수료만 받음 | Orders v2 생성 후 승인(capture). 플랫폼 잔액에 모였다가 월 정산 때 지급 |
| 구독 | Checkout (subscription), `invoice.paid` 웹훅으로 기록 | JS SDK 구독 버튼, `PAYMENT.SALE.COMPLETED` 웹훅으로 기록 |
| 크리에이터 지급 | Connect Express 계좌로 transfer (미국 은행 필요) | Payouts API로 이메일 송금 (한국 계정도 가능) |
| 수수료 (가정) | 2.9% + $0.30 | 3.49% + $0.49 |

- 후원 금액과 곡 정보는 서버가 만든 주문(PayPal `custom_id`, Stripe metadata)에서만 읽습니다. 브라우저가 보낸 금액은 믿지 않습니다.
- 웹훅은 서명을 검증하고, `(provider, externalId)` 기준으로 중복 기록을 막습니다.
- 지급은 원장에 pending 상태로 먼저 기록한 뒤 실행합니다. 실패하면 failed로 바뀌어 잔액이 복구됩니다. PayPal의 개별 실패는 웹훅으로 반영됩니다.

## 출시 전에 해야 할 것
- [ ] 로그인 붙이기 (Supabase Auth 등). 현재는 크리에이터 본인 확인이 없어서 정산 수단 등록과 Connect 연결을 아무나 할 수 있음
- [ ] `lib/store.ts`를 Postgres로 교체 (현재는 서버 1대 전제)
- [ ] 업로드 처리를 작업 큐로 옮기기 (현재는 같은 프로세스에서 백그라운드 실행)
- [ ] 재생 수 어뷰징 방지 (유저별 중복 제거, 봇 필터)
- [ ] 오디오 핑거프린팅 (기존 음원 무단 업로드 탐지)
- [ ] Cloudflare R2 버킷 생성과 공개 도메인 연결 후 `NEXT_PUBLIC_MEDIA_BASE` 설정
- [ ] 방송 세션 상태를 Redis로 옮기기 (앱 서버 여러 대일 때)
- [ ] 중계 토큰 발급을 로그인 사용자로 제한 (서버 CPU와 대역폭 보호)
- [ ] 녹음과 커버 기능 (AudioWorklet), 한·영 가사 동시 표시

## 테스트

```bash
npm test          # 가사 파서, 수수료, 로열티, 잔액, 방송 시계·RTMP 주소·토큰·가사 와이프 (16개)
npm run typecheck
```
