# IntelliJ IDEA 프로젝트 열기·가져오기 전수 대조

2026-12-05, 기준 소스 `aa0104ae`. [행별 원장](idea-import-flow-census-092.json)에 26개 분기의 진입, 전환, 팝업, 취소, 성공, 오류, 재열기 계약과 현재 소스 경로를 기록했다. 공식 IntelliJ IDEA 2026.3 도움말, 이전 Craft Anything CLI 클린룸 관찰, 현재 Rocketbrain 소스를 서로 다른 증거로 취급한다. 이번 작업에서는 원본과 설치본에 입력하지 않았다.

| 판정 | 분기 |
| --- | ---: |
| 소스 경로 확인 | 4 |
| 소스 부분 구현 | 22 |
| 원본·Rocketbrain 설치본 동일 조건 실행 | 0 |

## 이번 소스 수정

- Home `Open`에서 일반 파일을 선택하면 Java 프로젝트 가져오기 오류로 보내지 않고 파일로 연다. `pom.xml`·Gradle·Eclipse 설명자는 기존 검토 경로로 간다. [일반 파일에 대한 공식 설명](https://www.jetbrains.com/help/idea/2026.3/files-without-project.html)을 참조했다. 첫 파일의 전용 신뢰 팝업과 재시작 동작은 아직 비교하지 않았다.
- Java `Settings > Appearance & Behavior > System Settings`의 `Open project in` 선택을 `Ask / New window / Current window`로 연결했다. 일반 폴더, Maven·Gradle 가져오기, Eclipse 작업공간과 Safe Mode 열기에서 같은 설정을 사용한다. [창 정책에 대한 공식 설명](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html)을 참조했다.

## 아직 높은 우선순위인 흐름

1. **빌드 파일 `Open as Project`**: 공식 [Maven 열기](https://www.jetbrains.com/help/idea/2026.3/maven-support.html)는 `pom.xml` 선택 뒤 별도 선택을 명시한다. 후속 [소스 구현](idea-pom-open-as-project-source-092.md)은 프로젝트·파일·취소 세 갈래를 연결했다. 원본 팝업의 배치·키보드·포커스와 설치본 결과, Gradle 설명자의 동일 경로는 아직 대조하지 않았다(`IMP-004`).
2. **첫 가져오기 설정**: 공식 [Maven 설정](https://www.jetbrains.com/help/idea/2026.3/maven-support.html)의 선택적 첫 가져오기 창은 사용자 설정 파일과 로컬 저장소를 다룬다. Maven home·wrapper는 별도 Maven 설정 화면, importer JDK는 [Maven > Importing](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html)에 있다. [화면별 근거와 현재 구현 범위](idea-maven-import-contract-120.md)에 `IMP-025`의 하위 계약을 구분했다. [Gradle 설정](https://www.jetbrains.com/help/idea/2026.3/gradle-settings.html)의 JVM·배포판은 `IMP-026`에 남는다.
3. **Enterprise 복제부터 Java 편집까지**: 중앙 Clone, 계정·SSH·Git 자격 증명, 신뢰, 모델 선택, 창 전환과 재개 소스가 있지만 한 번의 설치본 실행으로 끝까지 확인된 기록은 없다(`IMP-017`~`IMP-024`). 사용자에게 발생한 Enterprise 가져오기 오류 위치도 특정하지 못했다.

## 잠금 해제 뒤 관찰 순서

Craft Anything CLI의 클린룸 캡처를 원본 IntelliJ IDEA 2026.3과 Rocketbrain 설치본에 각각 적용한다. 대상 실행 파일·PID·전경 창을 먼저 확인하고, 합성 프로젝트에서 `Home Open → 파일 또는 모델 선택 → 신뢰 → 창 선택 → 첫 동기화 → 재열기`를 실행한다. 각 분기는 원장의 일곱 관문을 별도 결과로 기록한다. Enterprise 사본에서는 원격 주소·토큰·회사 소스와 원시 로그를 공개 원장에 넣지 않고 `Clone → Open → 모델 동기화 → Java 선언 Ctrl+클릭`의 성공 또는 첫 실패 지점만 기록한다.

원본에서 이미 직접 확인한 증거는 [Home Open의 파일 선택창](idea-import-home-open-direct-observation-20261203.md), [복수 모델 선택창의 초기 상태](idea-import-model-choice-observation-20261203.md), [신뢰창](idea-import-trust-dialog-observation-20261203.md)과 [Clone 일부](idea-functional-inventory-20261202.md)다. 이 증거들은 전체 여정의 성공을 의미하지 않는다.

## 2026-12-05 소스 재점검

[빌드 파일 수정 뒤 Reload 조사](idea-import-reload-after-build-edit-115.md)는 `IMP-010`, `IMP-011`, `IMP-022`, `IMP-024`를 현재 소스에 다시 대조했다. Maven·Gradle 도구창에서 빌드 파일 수정 뒤 Reload가 이전 파일 지문 때문에 막히던 흐름을 수정하고, 확인창에서 승인한 현재 지문을 JDT 재동기화에 전달한다. 원장의 26개 분기 소스 판정은 **구현 4·부분 구현 22**, 원본과 Rocketbrain 설치본의 동일 조건 완료는 **0**으로 유지한다.

## 2026-12-06 Enterprise 로그인 연결

[빈 토큰의 기존 GitHub CLI 인증 경로](enterprise-clone-cli-login-124.md)를 Clone 화면의 Log In에 연결했다. 이 컴퓨터에서 Enterprise 인증·저장소 조회와 기존 사본의 Java 가져오기 연속성을 헤드리스로 확인했다. `IMP-017`~`IMP-024`의 실제 설치본 전체 여정 수락은 여전히 **0**이다.

## 2026-12-06 Enterprise 세부 관찰 계약 제안

[공식 문서에 근거한 9개 하위 계약](idea-enterprise-clone-contracts-152.md)을 `IMP-017`~`IMP-024`에 연결했다. 새 독립 분기나 구현 완료로 계산하지 않는다. 특히 공식 본문은 서브모듈 자동 복제·루트 등록을 설명하지만 기존 `IMP-021`은 별도 토글을 가정한다. 원본 설치본의 실제 Clone 화면을 확인하기 전에는 이 차이를 확정하지 않는다. Enterprise 사용자 오류의 첫 실패 단계와 등록 설치본 버전도 여전히 미확정이다.
