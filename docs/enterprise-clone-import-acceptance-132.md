# GitHub Enterprise 가져오기 수락 기준

2026-12-06, `ead8fab1` 소스 기준. [26개 흐름 원장](idea-import-flow-census-092.md)의 `IMP-017`~`IMP-024`, `IDEA-WF-VCS-CLONE-001`, `P0-SCREEN-029`를 [기계 판독 가능한 단계별 계약](enterprise-clone-import-acceptance-132.json)으로 연결했다. 원본 IntelliJ와 Rocketbrain 설치본의 같은 입력 완주 증거는 아직 없다. 사용자에게 발생한 실패의 첫 단계도 확인되지 않았다.

## 원본 동작의 기준

IntelliJ의 GitHub 프로젝트 복제는 Version Control 진입, 계정/저장소와 대상 선택, Clone, 복제 후 프로젝트 열기까지 이어진다. Enterprise 계정은 Settings > Version Control > GitHub에서 서버와 토큰을 입력한다. Maven/Gradle 프로젝트는 폴더를 여는 것으로 끝나지 않고 신뢰, 빌드 모델, JDK, 모듈과 소스 루트 동기화를 거친다. 근거: [GitHub 프로젝트 관리](https://www.jetbrains.com/help/idea/2026.3/manage-projects-hosted-on-github.html), [GitHub 계정 설정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html), [빌드 도구 가져오기](https://www.jetbrains.com/help/idea/2026.3/importing-process.html), [Gradle 프로젝트](https://www.jetbrains.com/help/idea/2026.3/gradle.html).

## 현재 소스와 남은 판정

| 단계 | 0.131 소스 연결 | 아직 필요한 설치본 결과 |
| --- | --- | --- |
| Home/File/Git/VCS 진입 | 중앙 Clone 창 명령과 메뉴가 연결됨 | 원본과 같은 각 진입점·취소·재열기 |
| Enterprise 계정·저장소 | Settings 계정 추가, Clone 탭, 저장 계정/CLI, 검색·페이지, 직접 HTTPS/SSH가 연결됨 | 실제 서버 유형별 인증·목록·실패·취소·재시작 |
| Clone | 목적지·깊이·하위 모듈·진행·취소가 백엔드로 전달됨 | 설치본에서 원격/HEAD/대상 상태와 오류 분류 |
| 열기·신뢰 | Open 확인·신뢰·창 선택 뒤 Java Open으로 전달됨 | 창 전환 뒤 같은 Clone 흐름의 결과 유지 |
| Java 가져오기 | 모델 후보·계속 진행·JDT 관찰·Reload의 소스 경로가 있음 | 실제 모듈/소스 루트/의존성, Ctrl+클릭, 재시작 후 동일 결과 |

`opening`, `source-indexed`, `review-required`는 완료 판정이 아니다. 특히 Clone 창은 Java Open이 계속 진행 중임을 알린 뒤 닫힐 수 있으므로, 열린 창의 Java Projects에서 최종 상태를 확인해야 한다. 기존 합성 시험은 각 경로의 분기와 반환값을 확인하지만 사용자의 Enterprise 실패나 설치본 완주를 재현하지 않는다.

2026-12-08 확인한 [대형 시험 사본의 Gradle 구성 한계](enterprise-gradle-fixture-limit-162.md)는 이 사본의 의존성 오류를 해석할 때 적용한다. 누락된 구성은 복제된 커밋의 Git 트리에도 없다. 이 한계가 해결되기 전까지 해당 사본의 오류 수를 Rocketbrain 가져오기 결함이나 원본 대비 동등성 판정으로 사용하지 않는다.

## 다음 설치본 검사

잠금 해제 통지 후 실행 중인 앱 경로·버전·프로필을 먼저 기록한다. 공개 또는 일회용 로컬 Java 다중 모듈 저장소로 원본과 Rocketbrain의 화면 크기·커밋·입력 조건을 맞추고, 계약의 `entry` → `enterprise-account` → `repository-selection` → `clone` → `open-and-trust` → `java-import` → `navigation-and-recovery` 순서로 결과를 기록한다. 계정 토큰, 비공개 서버 주소, 저장소명, 원시 Git 로그, 비공개 소스는 기록하지 않는다. 첫 실패 단계를 얻으면 그 입력과 정제된 오류 코드로 소스 결함을 좁힌다.
