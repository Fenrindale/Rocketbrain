# Desktop 0.58.0 설치 후보

2026-12-04. `codex/desktop-058-integration`의 통합 소스에서 Desktop `0.58.0`과 내장 확장 `0.209.0`을 패키징했다. 기반 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이다. 개발 채널의 서명되지 않은 설치 후보이며 GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-058-integration\rocketbrain-0.209.0.vsix`, SHA-256 `44a0026ef52c362fac3a83823beb199badce518be8c63ba9a292b75375e93534`. 선언한 41개 파일의 내용과 ZIP CRC를 확인했다.
- Windows 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0580-source-candidate-20261204\RocketbrainDesktop-0.58.0-win32-x64-setup.exe`, 218,612,606바이트, SHA-256 `83c2c3e3b0b83fd5d1c22fddbffafd1c9199ffdc5d9a833b125086eb924e03e9`. 패키지 영수증 및 업데이트 JSON의 파일 해시를 확인했다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0580-candidate`. 조용한 설치 종료 코드 0, 로그의 `Installation process succeeded`를 확인했다. 설치된 Workbench SHA-256 `602ba1d8e51de71eef16a9ae3ac4e2cb26cda0b254ec8d6c73ebaa7172a5e47d`와 확장 manifest는 영수증과 일치했다. 내장 확장 번들 SHA-256 `785dcb4dc8ff6d0845b0618ed973bb1c80e7e6e894589db171800f5051df239b`는 통합 소스 빌드와 일치했다. 설치된 제품 메타데이터는 Desktop `0.58.0`, 확장 `0.209.0`이다.

DataGrip `default`와 일반 로컬 프로젝트의 중앙 데이터 소스 기록을 별도 저장소로 읽고 쓴다. 기존 작업공간 연결의 암호는 새 프로젝트에 복사하지 않고 다시 입력하게 한다. 동시 프로젝트 생성, 오래된 창의 쓰기, 비밀 필드가 들어간 기존 기록을 거부하는 경로를 소스에서 시험했다. 관련 통합 집중 시험 **115건**, 전체 오프라인 시험 **3,343건 중 통과 3,030건·건너뜀 313건·실패 0건**과 빌드·요구사항 원장·P0 소스 감사가 통과했다. PR #38의 최신 분리 소스는 Windows 오프라인·VSIX 두 작업과 MySQL/MariaDB 소켓 두 작업이 통과했다. 이 통합 브랜치의 CI는 별도로 확인한다.

[IntelliJ 가져오기 재점검](idea-import-gap-review-058.md)은 Enterprise Clone→Open, 일반 소스 마법사, 모델·JDK·신뢰·첫 설정 가져오기의 남은 범위를 기록한다. 원본 IntelliJ/DataGrip과 같은 화면·입력 결과, 이 격리 설치본의 GUI 동작, 사용자 프로필 Ctrl+클릭 및 대형 Enterprise 프로젝트 여정은 Windows 잠금 해제 알림 뒤에 검증한다. 현재 화면 동일 조건 수락 **0/315**, 공급자 연결 수락 **0/357**이다. 0.58의 Java 모드 조기 이전과 실행 중 첫 프로젝트 루트 교체는 [범위 문서](datagrip-project-sources-058-source.md)에 남겼다. 현재 공개 릴리스는 별도의 Desktop `0.42.0`이다.
