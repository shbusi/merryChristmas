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

## 구조

```
app/
  page.tsx                 곡 목록
  sing/[id]/page.tsx       노래방 + 후원
  studio/page.tsx          업로드 (MR + 가이드 + LRC 가사, 권리 선언)
  creators/page.tsx        정산 현황, 정산 수단 등록, 운영자 정산 실행
  pricing/page.tsx         구독 (Stripe / PayPal)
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
- [ ] 녹음과 커버 기능 (AudioWorklet), 한·영 가사 동시 표시

## 테스트

```bash
npm test          # 가사 파서, 수수료, 로열티 배분, 잔액 계산 (11개)
npm run typecheck
```
