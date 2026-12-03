# Desktop 0.49.0 설치 후보

2026-12-03. 0.49 통합 소스 `0c535fd59d0334659327f6f2d4a7a1c27316734e`에서 Desktop `0.49.0`과 내장 확장 `0.202.0`을 패키징했다. 이 파일은 개발 채널 후보이며 설치하거나 GitHub Release에 게시하지 않았다. 설치 파일의 서명 상태는 `unsigned-development`다.

고정 Code OSS 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`의 별도 원본 사본에 Workbench 소스 패치가 적용됐다. 수정된 TypeScript 13개 파일의 esbuild 변환은 통과했으며 이는 타입 검사가 아니다. 고정 VSCodium ZIP SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 원본 Workbench 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인하고 패치했다. 패치 후 번들 SHA-256 `55f99de493bfc9bdad8feb1644c61c1e358bdb8582d472cbf677d1d5ff1e5d1b`는 staging 파일·제품 체크섬·영수증과 일치하며 `node --check`를 통과했다.

VSIX `rocketbrain-0.202.0.vsix`는 41개 파일의 내용과 ZIP CRC 검사를 통과했다. SHA-256은 `ed99ca4b7e124159e55e0bc10da1bccf36ebdbe0302e8b081362212b29b9fbf5`다. 설치 파일 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0490-source-candidate-20261203\RocketbrainDesktop-0.49.0-win32-x64-setup.exe`는 218,574,947바이트이고 SHA-256은 `eee7d26635a603d9ab99a075b6b33cdc6ace4fca0e8674374ad00212b8eb5531`이다. 실제 파일·내장 확장 매니페스트·업데이트 JSON·패키지 영수증의 버전, 크기, 해시를 독립적으로 대조했다.

Workbench, Enterprise Clone, Java 탐색 로그, UI 컨트롤의 소스 시험 4개 파일과 확장 빌드·VSIX 패키징이 통과했다. 공개 파일 감사는 추적 파일 3,927개에서 실패 0건이었다. 요구사항 검사는 기준 주제 216개, 작업 흐름 181개, 선택 P0 화면 45개, DB 공급자 연결 계약 51개를 확인했다. 실제 설치본의 같은 조건 완료 관문은 P0 화면 **0/315**, DB 공급자 **0/357**이다.

Windows 잠금 해제 알림 뒤 [원본·설치본 대조 계획](desktop-048-paired-qa-plan-20261203.md)에 따라 다음 순서로 입력한다.

1. 사용자가 등록한 0.38 설치본을 같은 프로필에서 열어 Java Ctrl+클릭 전역 실패를 재현하고 활성 파일·JDT 준비·정의 요청 로그를 기록한다.
2. 격리 프로필의 0.49 후보에서 같은 프로젝트·파일·메서드의 Ctrl+호버·클릭, Ctrl+B, 뒤로 가기를 비교한다.
3. 원본 IntelliJ와 0.49의 Java Alt+Enter·Ctrl+Q 팝업 위치, 첫 선택 미리보기, 포커스, 적용·취소 결과를 비교한다.
4. Enterprise Clone에서 서버·계정·저장소 선택부터 Open·Trust·빌드 모델·Java 탐색까지 같은 조건으로 진행한다.
5. IntelliJ의 메인 메뉴 배치 세 설정과 Rocketbrain의 Apply·Cancel·OK·재시작 결과를 비교한다.
6. 원본 DataGrip과 0.49를 같은 MySQL·MariaDB 서버에서 DB 탐색·콘솔·결과 그리드 입력까지 쌍대 검증한다.

위 입력은 아직 수행하지 않았다. 패키징 staging은 보존했다. 이 후보의 소스·패키지 통과를 UI·기능·키맵 동등성 완료로 계산하지 않는다.
