# Desktop 0.74.0 격리 설치 후보

이 후보는 CI에서 확인한 화면 없는 DB 연결 문제와 공개 소스 검사 문제 때문에 **0.74.1로 대체**했다. 아래 해시 검사는 이 후보 자체에 대한 기록이며 최종 후보를 뜻하지 않는다.

2026-12-04. Project 헤더 `Group Tabs` 전환, MySQL·MariaDB·PostgreSQL의 네 비밀번호 저장 기간, Java 엔진 설정 후 자동 시작 재시도를 내장한 소스 후보를 포장했다. 전용 SQL 콘솔, 일반 연결 해제, PostgreSQL 사용자 변경, SSH·TLS 대상 변경에서 발견한 암호 수명 누락도 수정했다. 내장 확장 버전은 **0.225.0**이다. GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.225.0.vsix`; SHA-256 `5bb75c8ce7f6a2e073a070f0f8929f0f5c1e6f25f69d98f37e5bb1489472ace2`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0740-source-candidate-20261204\RocketbrainDesktop-0.74.0-win32-x64-setup.exe`; 218,681,019바이트; SHA-256 `c9d0a4d64c48be535b09ff6ef0980556bf63962995b352afe72692de06a286f4` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0740-candidate`; `.rocketbrain-isolated` 표식, 실행 파일, 설치 파일 버전 0.74.0 확인 |
| 설치 내용 | 내장 확장 0.225.0, Workbench SHA-256 `61fb3225b406210dff17c69f505bd53112a6fcc674ad1983e8b46f4928d1e2df`, 내장 manifest SHA-256 `ea7bf1a3a282e8fde2c89019ef0311e115795df98bd75a7857d1c3fb94ac583c`가 패키지 영수증과 일치. 내장 `dist/extension.js`는 이 소스의 빌드 파일과 일치 |

Data Sources, 비밀번호 수명, Project, Java 시작·탐색 관련 통합 소스 시험 **297건 모두 통과**했다. P0 소스 감사와 요구사항 원장 검사도 통과했다. 이는 소스 시험과 설치 파일 무결성 확인이다. Windows 잠금 해제 연락 전이라 Craft Anything CLI로 원본 내부 입력을 새로 관찰하거나 이 설치본에서 버튼·키·마우스를 누르지는 않았다. 원본·설치본의 같은 조건 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. 사용자가 보고한 Java `Ctrl+클릭` 전체 실패의 원인은 아직 확인되지 않았다.

별도로 격리된 비공개 GitHub Enterprise Gradle 프로젝트를 얕게 가져와 읽기 전용 사전 분석을 했다. Java 파일 5,015개와 중첩 Gradle 빌드 선언 15개가 있으나 현재 루트 가져오기 검토는 소스 루트와 모듈 그래프를 각각 0개로 표시했다. 해당 코드는 이 공개 저장소와 패키지에 포함하지 않았다. 이 차이는 다음 가져오기 작업의 재현 기준이며, Java 엔진에서 실제 프로젝트를 여는 검증은 아직 진행하지 않았다.
