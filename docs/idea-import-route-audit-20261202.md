# Java 프로젝트 가져오기·GitHub Enterprise 복제 경로 정적 대조

> 이 문서는 초기 소스 상태를 기록한다. 이후 Import 대기 상태 자동 재개와 중앙 Clone 창이 추가됐고, Java `Open`도 모델 검토로 연결됐다. 현재 소스 범위는 [Java 프로젝트 열기](java-open-project-source-round-20261202.md)와 [복제·가져오기](clone-import-source-round-20261202.md)를 참조한다.

2026-12-02의 Rocketbrain 소스와 기존 설치본 관찰을 분리해 기록한다. 사용자가 보고한 GitHub Enterprise 프로젝트 가져오기 실패는 이 정적 대조에서 재현하지 않았다. 원본 IntelliJ 기준은 [2026.3 기능 후보](idea-official-gap-triage-20261202.json)의 `IDEA-OFFICIAL-GAP-024`~`033`, [Enterprise 흐름](idea-functional-inventory-20261202.json)의 `IDEA-GAP-GHE-IMPORT-001`에 둔다. 현재 Rocketbrain 설치본의 앞부분만 확인한 내용은 [기존 비교](desktop-ui-parity-baseline-20261202.md)와 [잠금 화면 재현 조사](ghe-clone-installed-repro-20261202.md)에 있다.

## 현재 소스의 진입·연결

| 시작 위치 | 현재 연결과 화면 | 원본 요구 대비 정적 판정 |
| --- | --- | --- |
| 빈 Java Home `Open` | [Home 코드](../desktop/workbench/rocketbrainTitlebar.ts)의 `workbench.action.files.openFolder` 호출. | 폴더 열기 경로다. `pom.xml`·Gradle 파일을 골라 모델을 결정하는 단계는 이 버튼에 없다. |
| 빈 Java Home `New` | 같은 파일의 `openHomeNew()`가 Quick Pick에서 `Spring Project`와 `Blank File`만 제시한다. Spring 선택 시 [Spring Initializr 명령](../src/spring/project-vscode.js)이 여러 Quick Pick/Input Box와 검토 문서를 연다. | 일반 Java·Kotlin/Maven·Gradle/IDE 빌더 신규 프로젝트 마법사와 다른 흐름이다. |
| 빈 Java Home `Clone` | [Home 코드](../desktop/workbench/rocketbrainTitlebar.ts)의 `git.clone` 직접 호출. | 기존 0.28.1 설치본에서 첫 화면은 상단 Quick Pick이었다. 원본에서 본 중앙 대화창의 네 분기, URL·대상·shallow clone, GitHub Enterprise 서버·토큰 탭은 첫 화면에 없다. 이후 내장 Git·인증 동작은 미검증이다. |
| 빈 Java Home `Import` 및 열린 프로젝트의 Project/File 메뉴 | `rocketbrain.java.importProject`로 연결된다. 열린 상태의 프로젝트 위젯도 `Open Project…`와 `Import Project…`를 Quick Pick으로 구분한다. [Home·Project 메뉴](../desktop/workbench/rocketbrainTitlebar.ts), [가져오기 구현](../src/java/project-import-vscode.js). | 로컬 Java 프로젝트 검토용 별도 명령이다. Clone의 뒤 단계와 연결되어 있지 않다. |

`desktop`과 `src`의 JavaScript·TypeScript 소스에서는 `GitHub Enterprise` 전용 화면이나 명령을 찾지 못했다. 이것은 **Rocketbrain 자체 UI의 정적 검색 결과**다. 내장 Git 확장이나 자격 증명 도우미가 실제 Enterprise URL을 처리할 가능성까지 부정하지 않는다.

## 로컬 Import가 중단되는 경계

1. [선택·모델 검토](../src/java/project-import-vscode.js)는 로컬 폴더·`pom.xml`·Gradle·Eclipse 파일 또는 Java 소스 폴더를 받아, 여러 모델이면 Quick Pick을 띄운다. [선택 판정](../src/java/project-import.js)은 프로젝트 루트의 빌드 설명자와 소스 후보를 검사한다. Git URL이나 Enterprise 계정은 이 경로의 입력 형식이 아니다.
2. 검토 확인은 `Review Java project import` 모달의 `Continue`/`Open Java Setup`으로 처리한다. 설정을 열면 가져오기는 `setup-needed`로 끝난다.
3. 선택한 폴더가 현재 작업공간 밖이면 현재/새 창 Quick Pick 후 `vscode.openFolder`를 호출하고 **`{status:'opened', requiresContinuation:true}`를 반환한다**. [명령 호출부](../desktop/workbench/rocketbrainTitlebar.ts)는 이 반환값을 사용하지 않으며, 소스에서 `requiresContinuation`을 소비하는 다른 경로는 발견되지 않았다. 따라서 이 명령 자체는 창 전환 후 모델 동기화를 자동으로 이어가지 않는다. 사용자가 다시 Import를 실행하면 안쪽 경로로 진행할 수 있는지는 별도 설치본 흐름으로 확인해야 한다.
4. 폴더가 이미 작업공간 안에 있고 신뢰되지 않았다면 Code OSS의 `Manage Trust`로 보내며 `trust-needed`로 끝난다. [현재 분기](../src/java/project-import-vscode.js)에는 원본 기준의 Trust/Preview in Safe Mode/Don't Open 선택을 가져오기 화면 하나에서 제공하는 상태 전환이 없다.
5. 신뢰된 작업공간에서는 엔진을 시작하거나 Java Setup으로 안내하고, `java.project.changeImportedProjects`와 JDT의 모델·모듈·소스 루트 관찰을 [Java workbench](../src/java/workbench.js)에서 수행한다. 진행 표시와 취소는 있지만, 가져오기 전후의 원본 창·신뢰·JDK·빌드 도구 선택을 한 화면 흐름으로 묶지는 않는다. [엔진 자동 시작](../src/java/startup.js)은 신뢰된 작업공간·Java 파일/빌드 파일 등 조건에 따로 반응한다.

이 경계는 **소스에서 확인한 작업 흐름의 단절**이다. 사용자의 GitHub Enterprise 오류가 이 지점에서 발생했는지는 아직 알 수 없다. 기존 [격리 설치본 기록](desktop-0280-installed-verification-20261202.md)은 이미 열린 Maven·Gradle 시험 프로젝트의 Import 성공을 보여 주지만, 새 창으로 이동한 뒤 자동 재개나 Enterprise Clone부터 완료까지는 보여 주지 않는다.

## 구현·검증 순서

| 우선 | 필요한 연결 | 완료 증거 |
| --- | --- | --- |
| 1 | Home의 `Open`·`New`·`Clone`과 열린 프로젝트의 같은 명령이 원본과 같은 위치·분기·팝업으로 이어지게 한다. | 원본 설치본과 Rocketbrain 설치본에서 각각 입력·취소·오류·성공 화면을 기록한다. |
| 2 | Clone에 일반 URL·GitHub·GitHub Enterprise·GitLab 분기, 대상 디렉터리와 shallow clone, 계정·서버 선택을 연결한다. | 비밀값 없이 로그인 취소·인증 실패·복제 성공을 서로 구분한다. |
| 3 | Clone/Open/Import 후 창 선택→신뢰→모델 선택→JDK/Gradle JVM→JDT 준비 상태를 하나의 재개 가능한 작업으로 연결한다. | 창 전환·재시작 뒤에도 사용자 입력이 소실되지 않고 프로젝트 트리·소스 루트·Ctrl+클릭·실행까지 확인한다. |
| 4 | GitHub Enterprise의 권한 있는 대형 시험 사본에서 실제 흐름을 재생한다. | 원격 주소·토큰·회사 소스·원시 로그를 공개하지 않고 실패 위치와 복구 결과를 기록한다. |

정적 검사로 [로컬 Import 테스트](../src/java/project-import.test.js) 28개는 모두 통과했다(`node --test src/java/project-import.test.js`). 이 테스트에는 작업공간 밖 선택 시 `opened` 반환이 포함되지만, Clone·Enterprise 인증·창 전환 후 자동 이어가기·원본 제품 UI 동등성의 설치본 시험은 포함되지 않는다. 이번 회차에 새 원본 또는 Rocketbrain UI 입력은 0건이다.
