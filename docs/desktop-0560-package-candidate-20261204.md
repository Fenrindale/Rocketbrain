# Desktop 0.56.0 설치 후보

2026-12-04. `codex/desktop-056-integration`의 통합 소스에서 Desktop `0.56.0`과 내장 확장 `0.207.0`을 패키징했다. 기반 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이다. 이 후보는 개발 채널의 서명되지 않은 설치 파일이며 GitHub Release에 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-056-integration\rocketbrain-0.207.0.vsix`, SHA-256 `d5daca3944d13effef13345a92a6dd0430963b4db6a4e84dba30671bb1a2719e`. 선언한 41개 파일의 내용과 ZIP CRC를 확인했다.
- Windows 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0560-source-candidate-20261204\RocketbrainDesktop-0.56.0-win32-x64-setup.exe`, 218,600,387바이트, SHA-256 `95ed6442456a9d192a1fd5facd6c638d51af29bf8f8d629d2d973ff45e32cadc`. 패키지 영수증과 업데이트 JSON을 실제 파일에 대조했다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0560-candidate`. 조용한 설치의 종료 코드는 0이며 설치 로그에 `Installation process succeeded`가 기록됐다. 설치된 Workbench SHA-256 `e823e742fbe279631fed643a713c93ace2a8b7c5a39edc4bc60a9f9a5ad4c704`와 내장 확장 manifest는 영수증과 일치한다. 설치된 확장 번들 SHA-256 `7bef53f9e07c57a4bc71eba70244841d549d592cbdacae37f6a0151949f7c646`는 통합 소스 빌드와 같다. 설치된 제품 메타데이터는 Desktop `0.56.0`, 확장 `0.207.0`이다.

이 후보에는 DataGrip 가상 `default`의 Alt+Backtick 안내, 사용자가 내보낸 EditorConfig의 첫 실행 선택 적용, IntelliJ Repair IDE의 제한된 Java 복구 단계가 포함된다. Maven·Gradle·Eclipse 외부 모델 선택은 독립 JDT LS 1.63.0의 실제 프로젝트에서 검증했다. 통합 집중 시험 **245/245**, 확장 빌드, 요구사항 원장과 P0 소스 감사, 공개 파일 감사 **3,979개/실패 0건**을 통과했다. P0 소스 판정은 제한 경로 13개·부분 경로 32개·경로 없음 0개다.

원본 IntelliJ/DataGrip과 같은 화면·입력 결과, 격리 설치본의 GUI 동작, 사용자 프로필 Ctrl+클릭과 Enterprise Clone→모델→JDT는 Windows 잠금 해제 알림 뒤에 검증한다. 설치 파일만 풀어 확인한 상태이며 화면 동일 조건 수락 **0/315**, 공급자 연결 수락 **0/357**을 유지한다. 현재 공개 릴리스는 별도의 Desktop `0.42.0`이다.
