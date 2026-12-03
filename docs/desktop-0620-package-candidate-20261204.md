# Desktop 0.62.0 설치 후보

2026-12-04. JetBrains 설정 프로필·ZIP의 제한된 들여쓰기 가져오기와 DuckDB 중앙 연결·저장 쿼리 경로를 합쳤다. Desktop 0.62.0, 내장 확장 0.213.0이다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-062-integration\rocketbrain-0.213.0.vsix`, SHA-256 `358f62721f208771af85231b0115022c16e1e52bfeb6ec5a41008fafdd161dd7`. 선언한 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0620-source-candidate-20261204\RocketbrainDesktop-0.62.0-win32-x64-setup.exe`, 218,624,345바이트, SHA-256 `3d3d1639eaffc8effaea71b41dd263c0c01795ec24620a5708d7e7dcbff73a5d`.
- 격리 QA 설치: `D:\Rocketbrain-CodeOSS\qa-install-0620-candidate`. 격리 표식과 실행 파일이 있다. 설치된 Workbench SHA-256 `fc967ee02c07c392cff3c41be4084fb7e56772b116feec90f85429cc62b74e28`, 확장 manifest `4b755a31d8338ee71883326bd9cbf614af6146385320c4048babbf7037e927ea`, 확장 번들 `2d09da410aa3d1b3efe842a75e2ab89adaf78ad7211df79e96548cdc59413a49`는 패키지 영수증·현재 소스 빌드와 일치한다.

격리 설치 전후 시작 메뉴 바로가기 SHA-256은 `0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9`로 같다. 기존 HKCU 제거 등록 `{5EAF7389-6EC3-47A1-A502-F5A857DA42CA}_is1`의 버전 `0.59.0`과 위치 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`도 그대로다. 이는 격리 설치의 비간섭 확인이며, 0.59 설치 상태의 최초 원인은 입증하지 않는다.

설정 11건, Workbench 170건, 중앙 DB 대화상자 25건, P0 최신 원장 시험 4건, Gradle fixture 재시도 3건, 확장 빌드가 통과했다. 공식 DuckDB 1.5.6 CLI의 해시를 확인한 뒤 실제 파일의 중앙 Test→Apply→SELECT와 별도 읽기 시험을 포함한 6건이 통과했고 서명 확장 설치 시험 1건은 실행하지 않았다. 요구사항 216개·181흐름·45 P0 화면, 공급자 중앙 8·별도 1·부재 42 검사를 통과했다. GitHub의 Windows 오프라인 작업 2개는 통과했다. 로컬 전체 오프라인 회귀는 중복 검증을 중단했으므로 완료로 세지 않는다.

현재 PR의 원격 Gradle·Maven fixture 작업은 Maven Central HTTP 429로 중단됐다. Gradle 제한 재시도는 한 실행에서 통과했지만 이후 실행에서는 5회 모두 429였고, Maven도 시험 의존성 다운로드가 막혔다. 원격 빌드 작업의 성공으로 계산하지 않는다.

원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 같은 화면·입력 비교는 Windows 잠금 해제 알림 전이라 수행하지 않았다. 선택한 화면 수락 **0/315**, 공급자 연결 수락 **0/357**이며, 사용자 프로필의 Ctrl+클릭 전면 실패 원인도 미확인이다. [설정 범위](first-run-jetbrains-settings-062-source.md) · [공급자 범위](datagrip-provider-source-matrix-062.md)
