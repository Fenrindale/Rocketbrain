# Desktop 0.74.1 격리 설치 후보

2026-12-04. 0.74.0 CI에서 확인한 화면 없는 MySQL·MariaDB 연결과 가상 경로 공개 소스 검사 문제를 고친 후보이다. 내장 확장은 **0.225.1**이다. GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.225.1.vsix`; SHA-256 `289be6e9c19337f6abb6efdbf9f1e94cbb1fd36189cc43bc11073b262f13650e`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0741-source-candidate-20261204\RocketbrainDesktop-0.74.1-win32-x64-setup.exe`; 218,681,027바이트; SHA-256 `a21147b0164b171299d59744707ca4703f565a5bc37369d18631a5015a744ee7` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0741-candidate`; `.rocketbrain-isolated` 표식, 실행 파일, 설치 파일 버전 0.74.1 확인 |
| 설치 내용 | 내장 확장 0.225.1, Workbench SHA-256 `61fb3225b406210dff17c69f505bd53112a6fcc674ad1983e8b46f4928d1e2df`, 내장 manifest SHA-256 `fff4b565edbbc9c943b5e71f22d009341f27a78747cacf20b59d071215184eed`가 패키지 영수증과 일치. 내장 `dist/extension.js`는 이 소스의 빌드 파일과 일치 |

관련 통합 소스 시험 **298건 모두 통과**했다. 공개 추적 파일 검사, P0 소스 감사, 요구사항 원장 검사도 통과했다. 공개 CI에서는 MySQL·MariaDB를 포함한 8개 작업이 통과했고 Windows 오프라인 시험 2개가 실패했다. 실패 원인은 비밀번호 정책 변경 후 테스트 조건 두 곳이 이전 상태 저장 규칙을 가정한 것이며, 후속 소스에서 수정했다. 따라서 이 후보는 릴리즈하지 않는다. Windows 잠금 해제 연락 전이라 Craft Anything CLI로 원본 내부 입력을 새로 관찰하거나 이 설치본에서 버튼·키·마우스를 누르지는 않았다. 원본·설치본의 같은 조건 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. 사용자가 보고한 Java `Ctrl+클릭` 전체 실패의 원인은 아직 확인되지 않았다.

비공개 Enterprise Gradle 대형 프로젝트는 공개 저장소 밖의 격리 경로에 있으며 읽기 전용 사전 분석에서 중첩 빌드 15개에 비해 루트 가져오기 검토가 소스 루트와 모듈을 0개로 표시했다. 실제 Java 엔진 가져오기 검증은 남아 있다.
