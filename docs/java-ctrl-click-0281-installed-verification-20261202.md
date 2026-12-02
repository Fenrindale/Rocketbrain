# Java Ctrl+클릭 설치본 검증 (2026-12-02)

## 원본에서 확인한 흐름

설치된 IntelliJ IDEA 2026.3에서 직접 만든 Maven 예제의 메서드 호출을 확인했다. Ctrl을 누른 채 식별자에 마우스를 올리면 링크 표시와 선언 미리보기가 나타나고, Ctrl+클릭하면 선언을 새 활성 탭으로 연다. Ctrl+Alt+Left는 호출 위치로 돌아간다. [화면 관찰과 입력 범위](idea-ctrl-click-observation-20261202.md)에 Craft Anything CLI 기록과 편집기 화면 확인 방법을 남겼다.

## Rocketbrain에서 재현한 실패

기존 Desktop 0.26.0 및 0.28.0의 격리 실행에서, 새로 연 Gradle 8.4 프로젝트의 Java 메서드에 Ctrl+마우스를 올려도 링크가 나타나지 않고 클릭해도 이동하지 않았다. JDT LS 실행용 Java 25가 Gradle 가져오기에도 사용됐다. Gradle 8.4는 Java 25에서 실행할 수 없어 가져오기에 실패하고 정의 공급자가 빈 결과를 돌려줬다. 독립 Gradle 캐시로 재시험해 이전 캐시에 따른 성공 판정을 제외했다. [Gradle의 Java 실행 호환표](https://docs.gradle.org/current/userguide/compatibility.html)는 Gradle 8.4에 Java 20, Java 25에 Gradle 9.1 이상을 명시한다.

또 Java 파일을 Database 모드에서 열면 Java 엔진 시작 조건이 그 파일을 받지 않았다. 대규모 프로젝트의 첫 정의 요청은 고정 30초 대기 이후 종료돼, 인덱싱이 끝나도 첫 클릭을 다시 처리하지 못했다.

## 0.28.1 격리 설치본에서 확인한 범위

수정본은 JDT LS 실행 JDK와 Gradle 가져오기 JDK를 구분한다. 테스트 컴퓨터의 Gradle 8.4 래퍼에서는 감지된 Java 20을 Gradle에 선택하고, JDT LS는 관리형 Java 25로 실행했다. Java 문서를 열면 Database 모드에서도 엔진을 시작한다. 첫 클릭은 프로젝트 준비 신호를 최대 180초 기다리며, 취소·중단·시간 초과 시 요청을 종료한다.

최종 0.28.1 설치 파일의 격리 설치본에서 직접 만든 **17모듈 Gradle 8.4 / Java 17** 프로젝트를 열었다. 독립 Gradle 캐시와 `settings.gradle`의 40초 지연을 사용했다. 엔진 상태가 `Starting`이고 링크가 아직 나타나지 않을 때 메서드를 **Ctrl+클릭 한 번만** 했다. 추가 입력 없이 **82.2초 후** `CoreService.java`의 선언이 활성 탭으로 열렸다. 준비된 뒤에는 같은 호출에서 Ctrl+호버 링크와 포인터, **`CoreService` 및 `public static int answer()`을 담은 단일 선언 미리보기**, Ctrl+클릭으로 모듈 간 이동, Ctrl+Alt+Left로 복귀, Ctrl+B로 선언 이동, JDK `Map.of`의 `Map.java` 정의 열기를 확인했다. 원본에서 본 메서드 선언 미리보기의 정보 구조와 일치했고, 중복된 단어·Source 행은 보이지 않았다.

별도 격리 설치본에서 **Database 모드로 연 Spring Maven 멀티모듈 시험 프로젝트**도 확인했다. Java 호출 `MoveProbe.value()` 위에서 Ctrl+호버 링크·포인터와 `MoveProbe` / `public static int value()` 한 줄 미리보기가 나타났고, Ctrl+클릭 뒤 `MoveProbe.java`가 활성 탭으로 열렸다. 원시 영수증과 화면은 저장소 밖 `D:\Workspace\Rocketbrain-CtrlClick-0280\run-6qwCDv\report.json`, `database-mode-hover.png`, `database-mode-after.png`에 있다.

| 패키지 | SHA-256 | 설치 검증 |
| --- | --- | --- |
| `D:\Workspace\Rocketbrain-Desktop-0281-final2\RocketbrainDesktop-0.28.1-win32-x64-setup.exe` | `f1d5ad1afea8aae15c20dd35a5e6d2684dc1bfc5560a116f7c49b0f03917456f` | 첫 클릭 후 76.5초에 이동. 팝업의 메서드 표시는 JDT 정규화 서명이었다. 공개 대상에서 제외했다. |
| `D:\Workspace\Rocketbrain-Desktop-0281-final3\RocketbrainDesktop-0.28.1-win32-x64-setup.exe` | `cbfcb77f2e57f281f553169d5fe21ac0431db5d2a806b80352be995b09a5e4b2` | 최종 설치 검증: 첫 클릭 후 82.2초에 이동하고, 준비 후 링크·메서드 소스 선언 팝업·뒤로 가기·JDK 정의 열기·Database 모드의 Java 선언 이동 통과. |

최종 패키지의 내장 확장은 0.182.1(SHA-256 `09e5291242d97af4402127be4b7711fee37cc826d9a24e60d12039eb21c63923`), workbench SHA-256은 `856fcd300bf76c409043549a3fdd7d8cf47b920d2b2ebf82da92f224d0bd40ea`이다. 설치본 원시 영수증과 화면은 저장소 밖 `D:\Workspace\Rocketbrain-CtrlClick-0280\run-Ev78qQ\report.json`, `primary-hover.png`, `post-ready.png`, `primary-after.png`, `after-back.png`, `jdk-after.png`에 있다. 이전 패키지의 영수증은 `D:\Workspace\Rocketbrain-CtrlClick-0280\run-wfLZmd\report.json`이다. 설치 검증 스크립트는 [저장소의 수동 재현 경로](../test/java-ctrl-click-installed.cjs)이다.

## 판정 범위

첫 클릭 지연 이동과 준비 후 탐색, 이 사례의 팝업 정보 구조, Database 모드의 Java 탐색은 위 격리 프로젝트에서 성공했다. 인덱싱이 180초를 넘는 프로젝트의 첫 클릭, 전체 IntelliJ 팝업 동등성, 오버로드·다중 후보, 실제 사용자 프로젝트의 모든 메서드 및 다른 언어의 Ctrl+클릭은 검증하지 않았다. 현재 사용 중인 이전 설치본에는 이 수정이 들어 있지 않다.
