# Desktop 0.64.0 설치 후보

2026-12-04. Desktop 0.64.0·내장 확장 0.215.0은 IntelliJ IDEA·DataGrip 사용자 지정 키맵의 제한된 선택 가져오기와 Gradle·Maven 원격 시험의 재현성 변경을 포함한다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-064-integration\rocketbrain-0.215.0.vsix`, SHA-256 `2114afe03c40213bf48814fe0824148827387b71f662269ce7beff4f5494be75`. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0640-source-candidate-r2-20261204\RocketbrainDesktop-0.64.0-win32-x64-setup.exe`, 218,631,631바이트, SHA-256 `425a41a136ae15d6adc21a00f35a33056cda4136100fa8dd19429a11538a00dd`.
- 격리 QA 설치: `D:\Rocketbrain-CodeOSS\qa-install-0640-candidate-r2`. 격리 표식·실행 파일·제품 버전이 있다. 설치된 Workbench `baa4e092c95b523dc9efb1a498d2fc0a94d7c3b9b99633b6c51baadaef038d52`, 확장 manifest `f8dd848a8959116ce39a2e233316fe5f4ce4bb60c27e8bcbf8b63568a04c3374`, 확장 번들 `061a705d8e60a0906ab536c248762c4314dbbc0b463bce7ce8422bf199ab45ed`는 패키지 영수증·현재 소스 빌드와 일치한다.

격리 설치 전후 시작 메뉴 바로가기 SHA-256은 `0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9`로 같고, 기존 HKCU 제거 등록은 0.59.0·`D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`를 유지한다. 설치본 화면은 실행하지 않았다.

키맵·설정·Workbench 시험 189/189, Gradle fixture 4/4(실제 SSH 1건 건너뜀), Maven fixture 1/1(실제 SSH 1건 건너뜀), 확장 빌드, 요구사항 원장과 P0 화면 소스 감사가 통과했다. 공개 파일 검사 4,045건에서 위반이 없었다. Gradle JUnit/Hamcrest 시험 자료 5개의 출처·SHA-256·라이선스를 확인했고, Maven CI 캐시는 성공한 격리 fixture 저장소만 재사용한다. 캐시가 없는 최초 GitHub 실행은 외부 Maven Central의 HTTP 429 가능성이 남는다. 첫 Windows CI에서 키맵 시험 2건의 Windows 경로·링크 조건이 실패해 수정했으며, 이 설치 후보는 수정 뒤 다시 만든 것이다. GitHub PR #48의 소스 커밋 `69db1144`에서 Windows 2건을 포함한 CI 10개가 모두 통과했다.

[키맵 범위](jetbrains-keymap-import.md) · [Enterprise 소스 감사](enterprise-import-headless-audit-20261204.md). 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 동일 화면·입력 수락은 **0/315**, 공급자 연결 수락은 **0/357**이다. 사용자 프로필에서 모든 Java Ctrl+클릭이 실패하는 원인과 Enterprise 가져오기 오류는 설치본에서 아직 재현하지 못했다.
