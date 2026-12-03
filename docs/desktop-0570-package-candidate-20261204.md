# Desktop 0.57.0 설치 후보

2026-12-04. `codex/desktop-057-integration`에서 Desktop `0.57.0`과 내장 확장 `0.208.0`을 패키징했다. 기반 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이다. 개발 채널의 서명되지 않은 설치 후보이며 GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-057-integration\rocketbrain-0.208.0.vsix`, SHA-256 `b90b303638b4e93dcc5e4cb3f133c9fa7ce8ed8f1af7e310496e728742a245b1`. 선언한 41개 파일의 내용과 ZIP CRC를 확인했다.
- Windows 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0570-source-candidate-20261204-r2\RocketbrainDesktop-0.57.0-win32-x64-setup.exe`, 218,609,527바이트, SHA-256 `4c50451e6468f8767dc6055094d97ee17b2820e70adcf4b5df783448413ad4f1`. 패키지 영수증 및 업데이트 JSON의 파일 해시를 확인했다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0570-candidate`. 조용한 설치 종료 코드 0, 로그의 `Installation process succeeded`를 확인했다. 설치된 Workbench SHA-256 `602ba1d8e51de71eef16a9ae3ac4e2cb26cda0b254ec8d6c73ebaa7172a5e47d`와 확장 manifest는 영수증과 일치했다. 내장 확장 번들 SHA-256 `d8301e6cf82b1dbff3d9e7655a25791cdc849497ba3b065fc90f2db7aa55168b`는 통합 소스 빌드와 일치했다. 설치된 제품 메타데이터는 Desktop `0.57.0`과 확장 `0.208.0`이다.

기본 `default` 프로젝트의 파일 기반 첨부 목록과 H2 중앙 데이터 소스의 제한된 경로를 통합했다. Windows 짧은 경로 별칭은 실제 링크와 분리해 검사한다. 통합 집중 시험 57건이 통과했고 실제 H2 2.2.224의 Embedded, loopback Remote, URL-only 파일 경로 3건도 통과했다. H2 파일은 조회 전후 SHA-256이 같았다. 통합 전체 오프라인 시험은 **3,329건 중 3,016 통과·313 건너뜀·실패 0**이다. PR #37의 코드 커밋 `de1eaec9`에서 Windows 오프라인·VSIX 두 작업을 포함한 CI 10개가 통과했다. 공개 파일 감사는 추적 파일 3,993개에서 실패 0건이다.

원본 IntelliJ/DataGrip과 같은 화면·입력 결과, 격리 설치본 GUI 동작, 사용자 프로필 Ctrl+클릭과 Enterprise Clone→모델→JDT는 Windows 잠금 해제 알림 뒤에 검증한다. 현재 화면 동일 조건 수락 **0/315**, 공급자 연결 수락 **0/357**이다. H2 Embedded는 명시적 신뢰 승인을 받지만 DB 파일의 Java alias 및 파일 교체 경쟁 조건에 대한 완전 격리는 아니다. 현재 공개 릴리스는 별도의 Desktop `0.42.0`이다.
