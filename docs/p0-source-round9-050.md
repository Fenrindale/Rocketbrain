# 새 P0 화면 15개의 소스 진입점 감사

2026-12-04 후속 감사에서 [Java 선언 이동 화면](p0-screen-contracts-round9-20261204.md)을 `P0-SCREEN-046`으로 추가하고 부분 경로로 판정했다. [기계 원장](p0-source-gap-audit-20261202.json)의 현재 합계는 46개 화면 중 제한적 경로 13개·부분 경로 33개·미평가 0개이며, 동일 조건 설치본 수락은 0/322다. 아래 15개 화면과 0/315 수치는 당시 라운드의 기록이다.

2026-12-03. [첫 일곱 화면 계약](p0-screen-contracts-round7-20261203.md)과 [다음 여덟 화면 계약](p0-screen-contracts-round8-20261203.md)의 Rocketbrain **0.49 고정 소스**를 대조했다. 이후 0.51 소스에서 034번의 잘못된 Home 버튼 요구를 원본 관찰과 [공식 Git 설정 문서](https://www.jetbrains.com/help/datagrip/set-up-a-git-repository.html)에 맞춰 정정하고, [분리된 Clone 후속 경로](datagrip-clone-attach-051-source.md)와 [제한된 Create Test](create-test-source-051.md)를 추가했다. 0.56 소스에서 [Repair IDE의 제한된 경로](idea-repair-ide-source-056.md)를 더했다. 이번 라운드에는 IntelliJ·DataGrip 원본이나 Rocketbrain 설치본에 입력하지 않았다. [기계 원장](p0-source-gap-audit-20261202.json)의 `sourceGateAudit`는 각 화면의 진입·조건·표시·취소·오류·성공·재시작을 소스에서 따로 판정한다. `host`는 고정 Code OSS의 기본 동작이며 JetBrains와 같은 화면이란 뜻이 아니다.

| 화면 | 소스 판정 | 빠진 주 화면·결과 |
| --- | --- | --- |
| 031 IDEA 첫 실행 | 부분 | JetBrains 설정 선택은 미구현 안내만 표시하고 실제 설정을 가져오지 않는다. |
| 032 DataGrip 첫 실행 | 부분 | 0.55 소스 후보에서 Java·DataGrip의 첫 실행 완료를 분리하고 빈 창을 `default` 가상 문맥과 Welcome 화면으로 표시한다. 이전 DataGrip 설정 가져오기와 파일 기반 기본 프로젝트는 없다. |
| 033 DataGrip 프로젝트 | 부분 | New/Open/Attach는 Quick Pick과 폴더 열기이며 원본 프로젝트 창·그룹 결과가 없다. |
| 034 DataGrip Clone | 부분 | 원본 Database Home에는 Clone 버튼이 없다. Git/VCS·File 메뉴에서 시작해 새 DataGrip 프로젝트 열기 또는 Don’t Open 후 Files Attach와 Settings Directory Mappings의 별도 경로를 소스에 연결했다. 매핑 편집·제거·재시작 결과와 설치본 동일 조건은 남아 있다. |
| 035 IDEA Run Anything | 부분 | 두 번 Ctrl은 Quick Pick을 열고 Java 구성·Maven/Gradle 작업만 표시한다. 원본 팝업과 기록·문맥 선택은 없다. |
| 036 IDEA Find/Replace | 부분 | 메뉴와 키는 Code OSS Search 패널로 이어진다. 원본 파일 찾기/바꾸기 대화창은 없다. |
| 037 DataGrip Find/Replace | 부분 | 같은 Search 패널을 쓰며 SQL Files·첨부 폴더 범위의 원본 대화창은 없다. |
| 038 IDEA Create Test | 부분 | Ctrl+Shift+T의 새 테스트 제안과 Alt+Enter Quick Fix에서 제한된 JUnit 5 대화창으로 연결한다. Maven의 기존 JUnit 5 테스트 의존성과 테스트 루트가 있을 때 선택한 메서드의 새 파일을 만든다. 라이브러리 Fix, Gradle/TestNG, 상속 메서드와 설치본 화면 비교는 남아 있다. |
| 039 IDEA Diff | 부분 | Explorer Ctrl+D의 두 파일 비교는 있다. Project Compare With·폴더 비교·클립보드 메뉴·세 화면 비교는 빠져 있다. |
| 040 IDEA Repair IDE | 부분 | 프로젝트 갱신·검토된 Java 인덱스 재구축·선택 빌드 모델 재동기화가 단계별 알림에 연결됐다. 파일별 복구·공유/전체 캐시 삭제와 원본 설치본 비교는 없다. |
| 041 Services | 부분 | Java Webview와 DB TreeView가 분리되어 있다. 공통 Add Service·그룹·탭 흐름은 없다. |
| 042 업데이트 | 부분 | 상단/Help 검사와 다운로드 알림은 있다. Settings > Updates와 원본 대화창·연기/채널 설정 화면은 없다. |
| 043 IDEA VCS 매핑 | 부분 | Java 모드에 Git 전용 Enable·Directory Mappings·Git/Commit 반영과 Alt+Backtick VCS Operations 팝업 소스 경로를 연결했다. 원본 위치, 다른 VCS, 설정 파일 공유 알림, 미등록 루트 선제 알림과 설치본 비교는 남아 있다. DataGrip은 별도 후보로 추적한다. |
| 044 최근 프로젝트 | 부분 | Home 검색·열기는 있다. 그룹, Window 전환, Ask/New/Current 열기 설정은 없다. |
| 045 파일 충돌 | 부분 | 고정 Code OSS의 저장 충돌 Overwrite/Revert가 있다. File Cache Conflict 선택·Diff 화면은 없다. |

45개 선택 화면의 소스 판정은 제한적 진입·표시·결과 13개, 부분 32개, 해당 화면 없음 0개, 미평가 0개다. `P0-SCREEN-030`의 오래된 “중앙 DB 어댑터 3계열” 문구도 [공급자 소스 원장](datagrip-provider-source-matrix-049.md)의 **제한된 6계열**로 바로잡았다. 이 6계열 역시 전체 기능 완료가 아니다. 원본·Rocketbrain 설치본의 같은 조건 완료는 **0/315 화면 관문**, **0/357 DB 연결 관문** 그대로다.

다음 구현 순서는 (1) 첫 실행 실제 설정/기본 프로젝트, DataGrip Clone 후 Attach·매핑의 나머지 동작, Create Test의 라이브러리·빌드·상속 분기, Repair IDE의 안전한 나머지 캐시 범위와 파일 충돌 선택 화면, (2) 프로젝트·찾기·Diff·Services·업데이트의 대화창과 결과, (3) Run Anything 기록과 최근 프로젝트 그룹이다. 각 화면의 위치·팝업·키 입력은 잠금 해제 후 Craft Anything CLI `--clean-room` 원본 관찰과 설치본 직접 입력으로 확정한다.

```powershell
node scripts/p0-source-round9-050.mjs --check
node scripts/check-p0-source-gap-audit.mjs
node --test test/p0-source-round9-050.test.js
```
