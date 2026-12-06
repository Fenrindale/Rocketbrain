# IntelliJ 가져오기 동일 입력용 공개 표본

2026-12-06. 이 파일은 [기존 가져오기 분기의 세부 계약 24건](idea-import-granular-acceptance-138.json)에 사용할 시작 파일을 고정한다. 원본 IntelliJ와 Rocketbrain 설치본에서 화면을 조작하거나 결과를 수락한 기록은 아니다. 기업 저장소, 계정, 서버 주소, 자격 증명은 표본에 없다.

## 생성과 확인

작업트리 루트에서 다음을 실행한다. 기본 출력은 이 작업트리의 `research/captures/paired/public-import-fixtures-139`이며 Git 게시 대상에서 제외된다. 새 관찰 회차는 짧은 새 이름으로 만든다. 생성기는 기존 폴더를 덮어쓰거나 삭제하지 않는다.

```powershell
node scripts/create-public-import-fixtures.js --create public-import-fixtures-139
node scripts/create-public-import-fixtures.js --verify public-import-fixtures-139
```

한 세트는 **5개 시나리오, 각 제품에 54개 파일, 총 109개 파일(매니페스트 포함)**이다. `reference`와 `rocketbrain`의 상대 경로별 바이트와 SHA-256이 같다. 생성 후 검증 결과의 `manifestSha256`과 [캡처 절차](clean-room-cli-paired-observation.md)의 제품·버전·fixture ID·화면 크기·입력 전 상태를 함께 기록한다. `--verify`는 읽기 전용이며 파일이 바뀌거나 추가되면 실패한다. 가져오기 작업이 파일을 생성하는 관문은 **작업 전**에만 `--verify`를 실행하고, 작업 후에는 변경된 경로·해시를 별도 기록한다. 반복 관문에는 새 run 이름을 사용한다.

| 시나리오 | 원본과 Rocketbrain 각각 열 시작 경로 | 준비된 차이와 적용 계약 |
| --- | --- | --- |
| `existing-source-collision` | `<run>/existing-source-collision/<side>/project` | `.idea/misc.xml`, `modules.xml`, `legacy.iml`과 별도 Java 소스. 메타데이터 충돌의 No/Yes/Cancel (`IMPX-138-001`). |
| `existing-source-plain` | `<run>/existing-source-plain/<side>/project` | 동일한 소스에 기존 IDE 메타데이터만 없음. JAR 2개, 폴더 모듈 3개, Spring XML을 포함해 Libraries/Modules/Frameworks 선택 (`002`–`006`), JDK가 없는 새 프로필 (`021`)에 사용. 실제 마법사가 탐지해 표시한 항목만 수락 대상으로 삼는다. |
| `eclipse-workspace` | `<run>/eclipse-workspace/<side>/workspace` | `EclipseCore`와 `EclipseApp`의 `.project/.classpath`, 프로젝트 참조, `testCustom` 속성, 로컬 JAR, `.settings` formatter 표본 (`007`–`012`). 메타데이터 저장 위치는 두 번의 새 세트에서 나눠 고른다. |
| `maven-reactor` | `<run>/maven-reactor/<side>/reactor/pom.xml` | 루트 POM과 5개 로컬 모듈, compile/runtime/provided/test 범위, `target/generated-sources` (`013`–`015`). importer JDK/VM 옵션은 프로젝트·Runner JDK와 따로 선택하고 화면과 모델 결과를 기록한다. |
| `gradle-linked-roots` | `<run>/gradle-linked-roots/<side>/primary`를 먼저 열고 `<side>/secondary`를 링크 | primary의 core/app, main/test/integrationTest source set, Java 17/21, app→core 의존성; 별도 secondary Gradle 루트 (`016`–`020`, `022`, `024`). 링크·해제·재링크마다 새 세트를 사용한다. |

`<side>`는 `reference` 또는 `rocketbrain`이다. `IMPX-138-023` Trusted Locations는 같은 side의 `gradle-linked-roots`를 선택 상위 폴더, `existing-source-plain` 프로젝트를 그 밖의 폴더로 사용한다. 선택 상위 폴더와 제품별 경로는 서로 다르므로 제품 각각에서 독립적인 설정 프로필을 써야 한다.

## 관찰 순서와 해석

1. 같은 run 이름의 두 side를 `--verify`하고 매니페스트 해시와 화면 크기, 언어, 확대율을 기록한다. 공개 파일만 열고 원본 IntelliJ를 먼저 관찰한다.
2. 각 계약의 진입 위치, 다음/뒤로, 선택 상태, 확인·취소·오류·재열기 화면을 분리해 기록한다. 선택을 바꾸면 다른 새 run을 사용한다. 두 제품의 시작 파일 바이트가 같다는 사실은 화면 결과의 동등성을 뜻하지 않는다.
3. 원본에서 실제로 나타난 제어와 모델 결과를 기준으로 Rocketbrain의 같은 입력을 비교한다. 원본에 나타나지 않은 후보는 가정으로 구현하거나 수락하지 않는다. 파일 변화와 JDT/빌드 모델 결과는 화면과 별도로 확인한다.
4. `IMPX-138-015`에는 프로젝트 JDK와 다른 **실제 설치된 전체 JDK**가 추가로 필요하다. 새 프로필의 JDK 없음 상태 (`021`)도 별도 프로필을 준비해야 한다. 생성기가 프로필이나 JDK를 변경하지 않는다.

Gradle 표본의 `gradle-wrapper.properties`는 8.9, `wrapper` task 선언은 8.10.2를 가리키지만 wrapper JAR·실행 스크립트는 생성하지 않는다. 따라서 `IMPX-138-020`의 wrapper task 실행은 이 표본만으로 검사할 수 없다. 그 관문은 별도로 검증한 로컬 Gradle/공식 wrapper를 준비한 뒤 실행한다. Maven/Gradle 표본은 외부 의존성을 사용하지 않는다. 생성 직후의 소스·메타데이터는 테스트용 입력이며 IntelliJ가 선택을 거친 후 실제로 생성하는 `.idea`, `.iml`, IDE 모델 결과의 모범 답안은 아직 정하지 않았다.
