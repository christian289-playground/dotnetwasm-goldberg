# 골드버그 장치 · 작업 규칙

- 공개 저장소: christian289-playground/dotnetwasm-goldberg. GitHub CLI와 원격 git 작업 전에 환경 변수 GH_TOKEN/GITHUB_TOKEN을 해제하고 gh api user --jq .login으로 christian289 확인, 다르면 gh auth switch -u christian289. 한국어로 결과를 보고한다.
- 커밋은 관례형 접두사와 한글 요약으로 쓴다. 요청한 배포 범위에서 검증 후 master로 한 번만 푸시한다. 강제 푸시, 검사 우회, 브랜치 보호 완화 금지.

## 사용 기술과 역할

- .NET 11(net11.0) WebAssembly로 C# 계산을 실행한다. Blazor 없이 Microsoft.NET.Sdk.WebAssembly와 JSExport로 연결한다. Three.js가 화면과 입출력, Sculta WASM이 실제 형상 생성, NVIDIA SimReady GLB가 대상 물체를 담당한다.
- 독립 앱이며 목록은 https://christian289-playground.github.io/dotnetwasm-toy/ 이다. 이 저장소만 빌드·배포한다.

## 앱 구조

- src/Physics.cs는 2차원 강체 해석기(볼록 다각형·원 충돌, 마찰, 반발, 회전축, 레일, 줄)이고 240Hz 고정 간격이라 같은 설계는 같은 결과를 낸다. src/Machine.cs는 설계 검사, 조립, 힘의 전달 경로 추적, 성공·실패와 점수를 맡는다. 화면 코드가 성공 여부를 정하지 않는다.
- web/parts.js의 Sculta 겉치수와 web/scene.js의 GLB 배율은 src/Machine.cs의 충돌 도형과 맞춘다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
- web/designs.js의 완성 예제는 실제 계산으로 성공해야 하며 scripts/smoke.mjs가 확인한다. 설계 형식은 버전 1 JSON이고 공유 링크는 주소의 #d= 뒤에 담는다.
- 사용 모형: misc_golfBall_a01, bucket_utility_red_a01, box_cardboard_a01, handTool_hammer_rubberMallet_a01, cabinet_file_d04(실제로 분리된 서랍 두 칸).

## 구현 방식

- src/는 .NET 프로젝트, web/는 esbuild 브라우저 모듈, src/wwwroot/는 정적 화면·모형이다. npm ci --ignore-scripts → npm run build → npm test 후 필요시 npm start 로 /dotnetwasm-goldberg/를 확인한다. GitHub Actions는 검사된 artifacts/site/를 Jekyll 없이 Pages에 직접 게시한다. _framework 누락 금지.
- 자산과 WASM은 상대 경로, 대량 자료는 픽셀별 호출 대신 버퍼로 일괄 전달한다. SimReady 원저작자 NVIDIA, codepawl 변환 출처, CC BY 4.0 링크 및 변경 내역을 유지한다.

## 기술적 한계

- GitHub Pages는 정적 호스팅이다. 서버, 교차 출처 격리 헤더, 공유 메모리에 의존하지 않는다. .NET은 단일 스레드로 실행하고 별도 Worker는 메시지로 통신한다. 사용자 자료는 브라우저 안에서만 처리한다.
- WebGL 2 지원 브라우저가 필요하다. 변환된 모형과 단순화된 시뮬레이션은 실제 물체의 정밀 측정·판정을 대신하지 않는다.
- 물체는 작업대 평면에서만 움직인다. 줄은 다른 부품과 부딪히지 않고, 질량·마찰은 놀이용 값이다. 브라우저에서 1칸을 1m로 계산하므로 모형의 실제 크기와 다르다.
