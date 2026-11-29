# 지름신 퇴치소

사고 싶은 물건, 구독, 명품·보석, 주식·코인, 여행 같은 경험을 입력하면 충동구매인지 따져 주는 웹앱이에요.

**바로 써 보기: https://jirumsin.com/**

## 할 수 있는 것

- **세계 보유율 추정**: 전 세계에서 몇 명 중 한 명이 가졌는지, 한국 추정치, 추정 범위, 근거, 신뢰도
- **판정 부적**: 결제 중지 · 72시간 보류 · 재고 요망 · 통과, 충동 지수(0~100)와 점수 근거
- **구매 심리 분석**: 지금 작동하는 심리와 '사실 원하는 것'
- **결제 전 영수증**: 숨은 비용, 되팔 때 남는 값, 노동 시간, 10년 뒤 기회비용, "치킨 ○마리" 환산
- **영수증 이미지**: 판정 도장이 찍힌 영수증을 SNS용 그림(폭 1080px)으로 저장하거나 휴대폰 공유 시트로 바로 보내기
- **설렘 유통기한 그래프**, 사기 전에 해 볼 것, 1년 뒤의 나에게서 온 편지
- **보류함**(24시간~30일 타이머)과 **참은 돈 저금통**(목표 설정)
- **Claude 정밀 분석**과 **지름신과 담판 짓기**: claude.ai 아티팩트에서 열었을 때만 동작해요. GitHub Pages 주소에서는 앱에 담긴 통계로 분석해요.

## 파일 구성

| 파일 | 내용 |
| --- | --- |
| `src/head.html`, `src/body.html` | 페이지 머리와 화면 뼈대 |
| `src/web-head.html` | GitHub Pages용 페이지에만 넣는 머리(공유 미리보기, 아이콘, 기본 스타일, Umami 통계와 내 방문 빼기) |
| `src/style-1.css`, `src/style-2.css` | 색 토큰(밝은·어두운 모드)과 화면 스타일 |
| `src/data-items.js` | 품목별 보유율·가격 통계(한 줄에 한 품목) |
| `src/data-cats.js` | 분류별 기본값, 심리 설명, 예시 |
| `src/engine.js` | 품목 찾기, 비용 계산, 충동 지수, 이유와 편지 만들기 |
| `src/render.js` | 결과 화면 그리기 |
| `src/ai.js` | Claude 정밀 분석과 담판 대화 |
| `src/card.js` | 공유용 영수증 그림 그리기, 저장·공유 창 |
| `src/app.js` | 신고서, 결정 바, 보류함, 저금통, 화면 전환, 익명 통계 이벤트(`track`) |
| `build.sh` | 조각을 합쳐 `index.html`과 `docs/index.html`을 만들어요 |
| `src/og.html`, `og.sh` | 링크 공유 미리보기 그림 `docs/og.png`(1200×630)의 원본과 찍는 스크립트 |
| `src/icon.html`, `icon.sh` | 휴대폰 홈 화면 아이콘(`docs/apple-touch-icon.png`, `icon-192.png`, `icon-512.png`)의 원본과 찍는 스크립트. 앱 이름과 아이콘 목록은 `docs/manifest.webmanifest`에 있어요 |
| `docs/sw.js` | 서비스 워커. 연결되어 있으면 늘 서버에서 새로 받고(새 버전이 곧바로 보여요), 끊겼을 때만 담아 둔 첫 화면을 보여 줘요. 캐시에는 첫 화면과 `manifest.webmanifest`, 홈 화면 아이콘 세 개만 담아요(`SHELL` 목록). 먼저 시작한 요청이 늦게 끝나도 더 새 판을 덮지 않아요. 같은 주소의 요청만 다루고 Umami·구글 글꼴 요청은 건드리지 않아요 |
| `docs/404.html` | 없는 주소로 들어왔을 때 보이는 안내. 어느 깊이의 주소에서도 열리므로 링크는 모두 `/`로 시작해요 |
| `docs/robots.txt`, `docs/sitemap.xml` | 검색엔진 안내. 사이트맵에는 첫 화면 주소 하나만 있어요 |

## 빌드와 미리보기

```bash
./build.sh
```

- `index.html`: claude.ai 아티팩트 게시용이에요(문서 머리 없이 본문만 있어요).
- `docs/index.html`: GitHub Pages가 보여 주는 완전한 페이지예요. 로컬에서도 브라우저로 바로 열어 볼 수 있어요.

소스는 `src`에서 고치고, 고친 뒤에는 `build.sh`를 다시 실행해요. 링크 미리보기 그림은 `src/og.html`을 고친 뒤 `./og.sh`로 다시 찍어요(Google Chrome과 인터넷 연결이 필요해요). 다시 찍었으면 `src/web-head.html`의 `og:image`와 `twitter:image`, JSON-LD의 `image` 주소 끝 `?v=` 숫자를 함께 하나 올려 주세요. 카카오톡은 같은 주소의 그림을 오래 기억해서, 주소가 바뀌어야 새 그림을 가져가요. 홈 화면 아이콘은 `src/icon.html`을 고친 뒤 `./icon.sh`로 다시 찍어요. `docs/index.html`이 바뀐 채로 `main`에 올라가면 GitHub Pages도 1~2분 뒤에 새 버전으로 바뀌어요.

## 익명 사용 통계

GitHub Pages판에만 [Umami](https://umami.is) 추적 코드가 들어 있어요(`src/web-head.html`). claude.ai 아티팩트판에는 없어요. `data-domains="jirumsin.com"`이라서 그 주소에서 연 방문만 세고, 로컬 미리보기나 다른 주소에 복사된 페이지에서는 보내지 않아요. 도메인을 바꾸면 이 값도 함께 고쳐 주세요. `data-exclude-hash="true"`라서 통계에 남는 주소에서는 `#` 뒤(`#s=`, `#wait`, `#jar`)가 빠지고, `?utm_source=` 같은 꼬리표는 그대로 남아요.

- 이벤트는 `src/app.js`의 `track()`으로 보내요: `analyze`, `decide`, `share`(`how`: `copy`·`card`·`link`), `wait_action`(캘린더 파일은 `ics`), `open_wait`, `open_jar`, `jar_goal_set`, `feedback`, `open_shared`(공유 링크로 들어옴), `shared_mine`(링크로 본 뒤 '내 것도 따져 보기'), `backup`(`action`: `file`·`code`·`import`).
- 결과 공유 링크는 입력을 주소의 `#s=` 뒤에 담아요. 시급은 담지 않고, 받은 쪽에서는 Umami가 주소를 읽기 전에 `#s=` 부분을 지워서 품목 이름이 통계로 가지 않아요. 링크로 들어온 방문은 `?utm_source=result_link`로 구분돼요.
- 입력한 품목 이름, 정확한 가격, 시급, 저금통 목표 이름은 보내지 않아요. 사전에 없는 품목은 `other`로, 가격은 만 원 단위 구간(`under3`, `3to10`, `10to50`, `50to200`, `over200`)으로만 보내요.
- 내 방문 빼기: 주소 끝에 `?notrack=1`을 붙여 한 번 열면 그 브라우저의 방문은 통계에서 빠져요. `?notrack=0`으로 열면 다시 잡혀요. 브라우저(기기)마다 따로 해야 해요. 사생활 보호 설정 등으로 저장소를 쓸 수 없는 브라우저에서는 기억이 안 돼서, 그렇게 연 화면에서만 빠진다고 안내해요(`data-before-send`가 그 화면의 전송을 모두 취소해요). 이 콜백은 `src/web-head.html`의 첫 스크립트 맨 앞에서 정해서, 저장이나 주소 정리(`history.replaceState`)가 실패해도 제외가 풀리지 않아요. 주소 정리가 막힌 환경에서는 주소에 `notrack`이 남을 뿐이에요.
- 결과 화면 맨 아래 피드백 버튼(👍 👎)과 바닥글의 통계 안내는 Pages판에서만 보여요.

## 알아 둘 점

- 보유율·가격·하락폭은 공개 자료와 업계 추정치를 바탕으로 한 대략적인 값이라 실제와 다를 수 있어요.
- 주식·코인 분석은 투자 권유가 아니라 충동적인 결정을 막기 위한 위험 점검표예요.
- 보류함과 저금통 기록은 쓰는 브라우저의 localStorage(`jirumsin.v1`)에만 저장돼요.
- 색은 WCAG AA 대비(글자 4.5:1, 입력칸 테두리 3:1)에 맞춰 골랐어요. 색을 바꿀 때는 밝은·어두운 모드 대비를 다시 확인해 주세요.

## 배포 체크리스트

`main`에 올려 Pages가 새 버전으로 바뀐 뒤 확인해요. 처음 한 번만 하면 되는 일은 (처음)으로 적었어요.

1. `https://jirumsin.com/`, `https://jirumsin.com/robots.txt`, `https://jirumsin.com/sitemap.xml`, 없는 주소(예: `/abc`)가 각각 제대로 열리는지 봐요.
2. (처음) 구글 서치 콘솔(https://search.google.com/search-console)에 속성을 추가해요. 'URL 접두어'로 `https://jirumsin.com/`을 넣고 'HTML 태그' 방식을 고르면 `<meta name="google-site-verification" content="…">`를 줘요. 도메인 DNS를 고칠 수 있다면 '도메인' 속성에 TXT 레코드를 넣는 쪽이 코드를 안 건드려서 더 깔끔해요.
3. (처음) 네이버 서치어드바이저(https://searchadvisor.naver.com) 웹마스터 도구에 `https://jirumsin.com`을 등록하고 'HTML 태그' 방식을 고르면 `<meta name="naver-site-verification" content="…">`를 줘요.
4. 받은 태그는 `src/web-head.html`의 '검색엔진 소유 확인 태그 자리' 주석 안에 있는 빈 줄을 주석 밖으로 꺼내 `content` 값을 채우고 `./build.sh` 뒤 `main`에 올린 다음 각 사이트에서 '확인'을 눌러요. 다음(Daum) 검색은 다음 웹마스터도구(https://webmaster.daum.net)에서 사이트를 등록하면 돼요. 이쪽은 `robots.txt`에 확인 문구를 넣는 방식이라 필요하면 `docs/robots.txt` 맨 아래에 한 줄 덧붙여요.
5. (처음) 구글 서치 콘솔과 네이버 서치어드바이저에 사이트맵 `https://jirumsin.com/sitemap.xml`을 제출해요. 네이버는 '요청 > 웹 페이지 수집'으로 첫 화면 수집도 요청해 둬요.
6. 링크 미리보기 그림이나 문구를 바꿨다면 카카오 공유 디버거(https://developers.kakao.com/tool/debugger/sharing)에 `https://jirumsin.com/`과 채널별 주소(예: `https://jirumsin.com/?utm_source=clien`)를 넣고 '캐시 초기화'를 눌러요. 카카오는 주소 끝 `/` 유무나 꼬리표가 다르면 따로 기억하니 공유한 주소마다 해 줘요. 미리보기 카드를 눌렀을 때 `?utm_source=`가 남는지도 이때 확인해요.
7. 휴대폰에서 한 번 연 뒤 비행기 모드로 다시 열어 첫 화면이 뜨는지 봐요(서비스 워커). 연결이 아주 느리면(4초 넘게 응답이 없으면) 담아 둔 이전 화면이 먼저 뜰 수 있어요. 그때는 새로 고침하면 새 버전이 보여요.
