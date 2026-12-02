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

## 따라 부르기 쉽게 (연습 도구)

| 기능 | 내용 |
|---|---|
| **음정 막대** | 멜로디를 막대로 보여줍니다 (높이 = 음 높이, 길이 = 음 길이). 막대 안에 도레미 / 숫자보 / C D E를 표시하고, 키를 바꾸면 같이 움직입니다 |
| **내 음정 보기** | 마이크로 부른 음정을 점으로 찍습니다 (YIN 알고리즘, 기기 안에서만 처리). 옥타브는 무시하고 비교해서, 남녀가 한 옥타브 차이로 불러도 맞게 봅니다. 한 줄이 끝날 때마다 "잘 맞았어요 / 거의 맞았어요 / 한 번 더" 피드백 |
| **내게 맞는 키 찾기** | 편한 최저음·최고음을 3초씩 불러 음역을 재고, 곡 음역과 비교해 키(−6~+6)와 옥타브를 추천합니다. 음역은 브라우저에 저장되어 다른 곡에서도 바로 추천합니다 |
| **가이드 볼륨** | 켜기/끄기 대신 0~100% 슬라이더 |
| **들어갈 타이밍** | 전주 카운트다운, 그리고 쉬는 구간 뒤 줄 앞에 ● ● ● 표시 |
| **속도 90% · 80%** | 음정은 그대로 두고 느리게. 처음 요청할 때 서버가 Rubber Band로 만들고 저장합니다 |
| **이 줄 반복** | 지금 줄을 1.5초 앞부터 계속 반복 |
| **파트별 가이드** | 알토·테너·베이스 가이드를 따로 듣고(내 파트 크게 / 내 파트만), 음정 막대도 그 파트를 따라갑니다 |

- 멜로디 데이터: 데모 곡은 악보에서, 업로드 곡은 MIDI 파일이 있으면 MIDI에서, 없으면 가이드 멜로디 음원에서 자동 추출합니다 (`lib/music/pitch.ts`, `notes.ts`, `midi.ts`). 도레미 기준음은 Krumhansl 조성 추정으로 정합니다.
- 데모 곡의 알토·테너·베이스는 코드 진행에서 자동으로 만든 화음입니다.
- 파트 음원과 느린 속도 음원은 키 0만 미리 만들고, 나머지는 처음 요청할 때 만들어 저장합니다. R2를 쓰는 경우에는 미리 만들어 올려야 합니다.
- 방송 화면도 속도와 파트를 따라갑니다.

## 얼굴 대신 캐릭터 (선택)

직접 송출할 때 내 얼굴 대신 캐릭터가 화면에 나와 함께 노래합니다. 얼굴 영상이 퍼지지 않아 딥페이크·사진 도용 위험을 줄이고, 학생부 방송에도 쓸 수 있습니다. **기본은 꺼져 있고, 켜는 사람이 고르는 선택 기능입니다.**

- **캐릭터:** 성가대 친구(피부·머리 모양·머리색·가운 색), 어린 양, 비둘기. 실존 인물을 닮지 않도록 코드로 직접 그린 자체 캐릭터입니다 (`lib/avatar/draw.ts`).
- **움직이는 방법**
  - **내 목소리로 (기본, 카메라 없음):** 노래하는 소리 크기에 맞춰 입이 움직이고, 마이크를 끄면 멜로디 음표에 맞춰 움직입니다. 얼굴 데이터를 전혀 쓰지 않습니다.
  - **카메라로 표정 따라 하기 (직접 켜야 함):** MediaPipe 얼굴 인식이 브라우저 안에서 입 벌림·눈 깜빡임·고개 방향 숫자만 뽑습니다. 카메라 영상은 송출 화면에 그려지지 않고, 저장·전송되지 않습니다. 이 선택은 기억하지 않아 매번 다시 켜야 합니다.
- 인식 모델과 런타임은 직접 호스팅합니다: `npm run assets:avatar` (→ `public/vendor/mediapipe`, Git에는 올리지 않음). 다른 위치에 두려면 `NEXT_PUBLIC_FACE_ASSET_BASE`를 쓰세요.
- 출시 전 확인할 것: 카메라 모드는 얼굴 정보를 기기 안에서만 처리하지만, 미국 일부 주(일리노이 BIPA 등)의 생체정보 규정 해당 여부를 변호사와 확인하세요. 딥페이크 대응은 캐릭터 외에도 오디오 워터마크, 출처 서명(C2PA), 사칭·음성 복제 금지 약관과 신고 절차가 함께 필요합니다.

## 다국어

**화면 10개 언어:** 한국어 · English · 日本語 · Español · 繁體中文 · 简体中文 · Português (Brasil) · Filipino · Tiếng Việt · Bahasa Indonesia
- 브라우저 언어(`Accept-Language`)로 자동 선택되고, 머리글의 🌐 메뉴에서 바꿀 수 있습니다. 선택한 언어는 `lang` 쿠키에 저장됩니다. 중국어는 zh-TW·HK이면 번체, 그 외에는 간체로 맞춥니다.
- 문구는 `messages/<언어>.json`에 있습니다. 한국어(`ko.json`)가 원본이라, 다른 언어에 빠진 키는 한국어로 표시됩니다. API 오류 메시지도 요청한 사람의 언어로 돌려줍니다.
- 금액은 미국 달러로 결제하되, 표시는 각 언어 형식을 따릅니다 (`$6.99`, `6,99 US$` 등).

**가사 다국어 트랙** (`lib/tracks.ts`, `lib/lyric-view.ts`)
- 곡 하나(반주 하나)에 여러 언어 가사를 붙입니다.
  - **번역:** 원곡 한 줄마다 번역 한 줄. 노래방에서 원곡 아래 줄에 보입니다.
  - **부를 가사:** 그 언어로 따라 부르는 가사. LRC로 시간을 직접 적거나, 원곡과 줄마다 음절 수를 맞춘 줄글을 올리면 원곡 음절 타이밍에 그대로 얹습니다 (`retime`).
- 업로드할 때 함께 올리거나, 이미 있는 곡에 `/studio/track/<곡>`에서 다른 사람이 추가할 수 있습니다.
- **저작권 확인은 가사 언어별로 받습니다.** "출판된 번역을 옮겼다"를 고르면 막힙니다. 원곡이 퍼블릭 도메인이어도 번역 가사는 따로 보호될 수 있기 때문입니다.

**발음 표기** (`lib/i18n/`)
- 한국어 → 로마자 자동 변환 (국어의 로마자 표기법, 연음·ㄹㄹ·비음화 반영): `주 은혜 놀라워` → `ju eunhye nollawo`
- 일본어·중국어 → 가사에 `{漢字|かんじ}`, `{平安|píng'ān}`처럼 읽는 법을 달면 글자 위에 작게 표시됩니다(ruby). 일본어는 로마자 줄도 자동으로 만듭니다.
- 노래방, OBS 자막, 프로젝터, 직접 송출 화면 모두 같은 설정(부를 가사, 아래 줄 언어, 발음 표기)을 따릅니다. 인도자가 바꾸면 연결된 화면이 같이 바뀝니다.

**데모 가사:** `content/tracks/<곡>/<언어>.<translation|sing>.txt`. `npm run content:sync`로 카탈로그에 반영하며, 업로드와 같은 검사(줄 수, 음절 수, 권리)를 거칩니다. 데모 번역은 찬송가집 번역을 옮기지 않고 새로 쓴 것입니다. 기계 번역 초안이므로 출시 전에 각 언어 원어민의 검수가 필요합니다.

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
  studio/track/[id]        이미 있는 곡에 다른 언어 가사 추가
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
  i18n/                    locales(언어 협상), core(t·금액 형식), server, romanize(한국어), kana(일본어), ruby, pron
  tracks.ts · lyric-view.ts · track-input.ts   다국어 가사 트랙, 화면에 보일 줄 계산, 업로드 검사
messages/                  화면 문구 10개 언어
content/tracks/            데모 곡의 다국어 가사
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
npm test          # 가사·수수료·로열티·방송·언어 협상·로마자·가나·루비·트랙 검사 (24개)
npm run typecheck
```
