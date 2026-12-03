# Desktop 0.63.0 설치 후보

2026-12-04. 기존 소스 가져오기의 모듈 참조와 DuckDB 중앙 탐색기·공용 읽기 전용 결과 탭을 합쳤다. Desktop 0.63.0, 내장 확장 0.214.0이다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-063-integration\rocketbrain-0.214.0.vsix`, SHA-256 `2a5ee3dbb7100efbe6a5c311235fff67dced00064bec67e1d8f955c870c2ce45`. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0630-source-candidate-20261204\RocketbrainDesktop-0.63.0-win32-x64-setup.exe`, 218,627,642바이트, SHA-256 `0d8b461e20fbf1bf95cda63708b40c3c63b9c6619c18b2203c5cef3922e62e09`.
- 격리 QA 설치: `D:\Rocketbrain-CodeOSS\qa-install-0630-candidate`. 격리 표식과 실행 파일이 있다. 설치된 Workbench SHA-256 `344b94a9f26cecb2a1fcdb0504113e4e3e377e60a1386e1ea7201eea59779653`, 확장 manifest `6b40615047077b9bf918fbdea453b036a373e66d6bcfcef28c9ca090c624623e`, 확장 번들 `910fbcd3113b7fe08813378d5a8b884f91f426d0432c0dc4a3125aad040d34f0`은 패키지 영수증·현재 소스 빌드와 일치한다.

격리 설치 전후 시작 메뉴 바로가기 SHA-256은 `0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9`로 같다. 기존 HKCU 제거 등록 `{5EAF7389-6EC3-47A1-A502-F5A857DA42CA}_is1`의 버전 `0.59.0`과 위치 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`도 그대로다.

통합 집중 시험은 270건 중 266건 통과·4건 외부 환경 미설정 건너뜀, 확장 빌드 통과다. 실제 JDK 25/JDT LS 1.63에서 worker의 `Api.answer()` 호출이 api의 `answer` 선언 위치로 이동했다. 공식 DuckDB 1.5.6 CLI를 사용한 저장 연결의 스키마·객체·열 탐색, 정확한 BIGINT·DECIMAL 결과와 파일 불변 등을 포함한 10건이 통과했고 서명 확장 설치 시험 1건은 실행하지 않았다. 요구사항 216개·181흐름·45 P0 화면, 공급자 중앙 8·별도 1·부재 42, 공개 파일 4,029개 검사를 통과했다.

GitHub PR #47의 `3e136529`에서 Windows 오프라인 작업 2개를 포함한 CI 10개가 모두 통과했다. 앞선 실행은 Maven Central의 `maven-resources-plugin` 다운로드 HTTP 429로 중단됐지만, 이 SHA의 원격 Maven·Gradle 작업은 각각 실제 빌드까지 통과했다.

원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 같은 화면·입력 비교는 Windows 잠금 해제 알림 전이라 수행하지 않았다. 선택한 화면 수락 **0/315**, 공급자 연결 수락 **0/357**이며 사용자 프로필의 Ctrl+클릭 전면 실패 원인도 미확인이다. [모듈 범위](existing-sources-module-dependencies-063-source.md) · [DuckDB 범위](datagrip-duckdb-central-explorer-063-source.md)
