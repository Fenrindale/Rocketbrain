# Desktop 0.50.0 설치 후보

2026-12-04. 0.50 통합 소스 `889e20eca480158ee3566071d3f4415248f048ce`에서 Desktop `0.50.0`과 내장 확장 `0.203.0`을 패키징했다. 개발 채널 후보이며 설치하거나 GitHub Release에 게시하지 않았다. 설치 파일은 `unsigned-development`로 표시된다.

고정 Code OSS 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`의 별도 원본 사본에 Workbench 소스 패치를 적용했다. Java Ctrl+H와 Ctrl+Alt+H의 계층 명령이 패치된 키 바인딩 소스와 고정 VSCodium 번들 사본에 있는지 확인했다. 고정 배포 ZIP SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 원본 Workbench 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인한 뒤 패치했다. 패치 후 번들 SHA-256 `b14c46a4513959adec9c03b0872a1ac013a911cd356a83db00bbe62db1e975f1`는 staging 파일·제품 체크섬·영수증과 일치하며 `node --check`를 통과했다.

VSIX `rocketbrain-0.203.0.vsix`는 41개 파일의 내용과 ZIP CRC 검사를 통과했다. SHA-256은 `f3272d2b735db1bc70db098c706af4cd17bfa9f382d658af2d1a39d011151269`다. VSIX 안의 `extension/dist/extension.js`에서 Oracle 서버 읽기 전용 트랜잭션을 시작하는 JDBC 작업자와 실패 시 차단하는 경로를 확인했다. 내장 확장 복사본에서도 같은 작업자를 확인했다. 이는 실제 Oracle 서버 연결 성공 판정이 아니다.

설치 파일 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0500-source-candidate-20261203\RocketbrainDesktop-0.50.0-win32-x64-setup.exe`는 218,577,265바이트이며 SHA-256은 `79e278a7baa2fd8a0aaaedadc2e2ac8e6bb0f9591dbe8e27f0bd8a5c2750fd1e`다. 내장 확장 매니페스트 SHA-256은 `c043dafe1d1b9a4e3a1a2abfd61ce0c355ed6cbc3d56cf7959aa70b7c4f62913`이다. 실제 파일·제품 매니페스트·업데이트 JSON·패키지 영수증의 버전, 크기, 해시를 독립적으로 대조했다.

Workbench·키맵·Oracle JDBC·P0 화면 추적성의 소스 시험 7개 파일과 확장 빌드·VSIX 패키징이 통과했다. 공개 파일 감사는 실패 0건이었다. 0.50 통합 PR의 최신 소스 커밋에서 CI 10/10이 통과했다. 요구사항 검사는 기준 주제 216개, 작업 흐름 181개, 선택 P0 화면 45개, DB 공급자 연결 계약 51개를 확인했다. 45개 화면의 소스 경로는 13개 제한적 존재, 31개 부분, 1개 없음이며 설치본 동등성 판정은 아니다.

Windows 잠금 해제 알림 뒤 [원본·설치본 대조 계획](desktop-048-paired-qa-plan-20261203.md)에 따라 사용자의 기존 0.38 프로필에서 Java Ctrl+클릭 실패를 재현하고, 격리한 0.50 후보에서 같은 프로젝트·파일·메서드의 Ctrl+클릭과 Ctrl+B를 비교한다. 이어 Java Alt+Enter·Ctrl+Q, Ctrl+H·Ctrl+Alt+H 팝업, Enterprise Clone→Open→Trust, IDEA 메뉴 배치, MySQL·MariaDB 탐색·결과 그리드, Oracle 실제 서버의 읽기 전용 조회를 원본과 같은 조건으로 입력한다. 이 작업은 아직 수행하지 않았다. 완료 관문은 P0 화면 **0/315**, DB 공급자 **0/357**이며 staging은 보존했다. 소스·패키지 통과를 UI·기능·키맵 동등성으로 계산하지 않는다.
