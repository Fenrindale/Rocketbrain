# IntelliJ IDEA 프로젝트 가져오기 경로 재점검

2026년 12월 1일의 설치본 관찰과 IntelliJ IDEA 2026.3 공식 설명서를 분리해 기록한다. 이 문서는 Rocketbrain의 Java 색인·빌드 기능이 존재한다는 사실을 프로젝트 가져오기 화면의 동등성으로 간주하지 않는다.

## 직접 관찰한 범위

Craft Anything CLI 0.6.1로 IntelliJ Home의 **열기·신규·저장소 복제** 버튼과 최근 프로젝트 목록을 촬영했다(`research/captures/idea-welcome.png`, `ev_dba63ff525d4f21a68c05a146b82fcee4110f4eef22ffae2ab4c74be5edde68d`). 기존 Maven 샘플이 이미 열린 Project 창도 촬영했다(`ev_768046783137a5aa5c90de49244d2bf423dbe054b2f04f424ac3d728d3205ad3`). 그 사이의 파일 선택·가져오기·신뢰·동기화 대화상자는 직접 조작하거나 촬영하지 않았다. JetBrains Swing 내부 컨트롤을 Craft의 Windows 접근성 경로로 찾지 못한 기록은 `docs/ui-reference-observations-20261201.md`에 남아 있다.

## 개발·설치본 대조 목록

| 단계 | IntelliJ 기준과 근거 | Rocketbrain 0.26.0 상태 | 완료 판정에 필요한 설치본 검사 |
| --- | --- | --- | --- |
| 빈 화면 진입 | Home에서 Open, New Project, Clone Repository와 최근 프로젝트를 시작한다. **화면 직접 관찰** | 열린 작업 화면의 프로젝트 위젯에는 Recent Projects·Open Project만 있다. 같은 구조의 Home은 없다. | 빈 상태와 열린 프로젝트 상태에서 세 진입점을 각각 눌러 같은 흐름으로 들어간다. |
| 기존 프로젝트 선택 | 디렉터리 또는 `pom.xml`·Gradle 프로젝트를 열고 필요하면 Open as Project를 선택한다. **공식 설명서** | Open Project는 Code OSS의 폴더 열기 명령으로 연결된다. 빌드 파일을 프로젝트로 여는 선택 대화상자는 없다. | 폴더·`pom.xml`·Gradle 경로를 각각 선택하고 파일 열기와 프로젝트 열기를 구분한다. |
| 구성 후보 선택 | Eclipse와 Gradle 등 설정이 둘 이상이면 사용할 프로젝트 모델을 고른다. **공식 설명서** | 다중 후보 선택 화면을 확인하지 못했다. | 복수 모델이 있는 샘플에서 선택·취소 후 실제 로드 모델을 확인한다. |
| 기존 소스 가져오기 | Project from Existing Sources에서 외부 모델(Eclipse·Maven·Gradle) 또는 일반 소스로 새 프로젝트 구성을 선택한다. **공식 설명서** | 해당 마법사와 진입 메뉴가 없다. | 각 선택의 입력 단계, 모듈·소스 루트 결과, 취소를 확인한다. |
| 창 선택 | 다른 프로젝트를 열 때 현재 창 또는 새 창을 선택한다. **공식 설명서** | Code OSS의 폴더 열기 동작을 사용하며 IntelliJ의 선택 흐름은 없다. | 기존 편집 상태를 둔 채 두 선택과 취소를 확인한다. |
| 저장소 복제 | Home 또는 File 메뉴에서 URL·대상을 입력해 복제한 뒤 프로젝트 모델을 가져온다. **Home 버튼 직접 관찰, 뒤 단계는 공식 설명서** | 동일한 Home 진입점과 복제 후 가져오기 흐름은 없다. | URL·대상·취소·실패·성공 후 모델 선택과 첫 동기화를 확인한다. |
| 프로젝트 신뢰 | 첫 열기에서 Trust Project·Safe Mode·취소를 선택하고 빌드 실행 범위가 달라진다. **공식 설명서** | Code OSS workspace trust와 Java/DB 실행 차단은 있다. IntelliJ의 첫 가져오기 신뢰 화면·결과와 대조하지 않았다. | 미신뢰 샘플에서 세 선택 후 Maven/Gradle 실행 여부와 재개 경로를 확인한다. |
| JDK와 빌드 도구 | 프로젝트 JDK, Maven 설정·wrapper, Gradle JVM·배포판을 결정한다. **공식 설명서** | Java Setup은 전역 JDK·JDT LS 설치를 안내한다. 모듈/JDK 분석과 Maven·Gradle 모델 기능은 따로 있으나 가져오기 단계에 묶이지 않았다. | 다른 JDK를 요구하는 두 프로젝트에서 선택·다운로드·설정 저장·재열기를 확인한다. |
| 첫 동기화 | Maven·Gradle 설정을 실행하고 의존성·모듈·소스 루트를 로드한다. **공식 설명서** | JDT LS와 독립 Maven·Gradle 모델은 일부 샘플에서 검증했다. 사용자에게 같은 위치의 진행·오류·취소·재시도 흐름은 없다. | 단일·다중 모듈, 실패·오프라인 상태에서 진행 표시와 최종 프로젝트 트리를 확인한다. |
| 설정 변경 후 재가져오기 | Maven·Gradle 변경 후 동기화 및 프로젝트 모델 갱신 경로를 제공한다. **공식 설명서** | 내부 재동기화 명령과 색인 갱신은 있으나 IntelliJ 도구창·알림에서 시작하는 흐름을 대조하지 않았다. | `pom.xml`·`build.gradle(.kts)` 수정 후 UI에서 재동기화하고 새 모듈·의존성을 확인한다. |
| 새 프로젝트 | 언어·빌드 시스템·이름·위치·JDK·Git·샘플 코드 등을 선택한다. **Home 버튼 직접 관찰, 마법사는 공식 설명서** | Spring Initializr 생성 기능은 별도로 있지만 IntelliJ의 New Project 진입·마법사와 연결되지 않았다. | Java/Maven/Gradle/Spring 표본에서 입력·뒤로·취소·생성·첫 동기화를 확인한다. |
| 가져오기 완료 화면 | Project 및 Maven/Gradle 도구창, 실패 알림과 실행 구성이 가져온 모델을 반영한다. **이미 열린 Project 창만 직접 관찰** | Project 탐색·작업·실행 기능이 각각 있으나 가져오기 전후 연결 화면을 원본과 대조하지 않았다. | 같은 샘플에서 트리·도구창·실행 구성과 재시작 후 상태를 확인한다. |

## 0.27.0 소스의 다중 모듈 검토

Maven의 로컬 중첩 리액터와 단순한 정적 Gradle `include`는 가져오기 전에 모듈 경로와 각 빌드 파일을 확인한다. 검토 후 하위 빌드 파일이 바뀌면 가져오기를 중단한다. 동적 Gradle 설정, 복합 빌드와 사용자 지정 프로젝트 경로는 선언을 추정하지 않고 JDT가 보고한 프로젝트만 표시한다. 코드 없는 Maven 집계 루트에서도 JDT가 가져온 하위 컴포넌트와 소스 루트를 결과로 보여 준다.

복사한 Spring Maven 리액터에서는 설치된 JDT LS 1.63.0이 3개 컴포넌트를, Spring 애플리케이션을 포함한 Gradle 다중 프로젝트에서는 2개 컴포넌트를 보고했다. 이 검사는 격리된 임시 사본의 언어 엔진 결과다. 새 Desktop 설치본의 가져오기 버튼·진행 화면을 누르거나 IntelliJ의 다중 모듈 화면과 대조한 결과는 아니다.

## 0.28.0 설치본에서 새로 확인한 범위

2026년 12월 2일 격리 설치본에서는 Project 트리 우클릭의 Import를 눌러 Spring Maven과 Gradle 표본을 각각 가져왔다. 소유 프로세스·표본 경로·유일한 Continue 버튼을 확인한 뒤 네이티브 검토창을 승인했다. JDT는 Maven 집계 루트와 하위 모듈 3개, Gradle 하위 모듈 2개를 보고했다. 빈 Home의 Import도 네이티브 프로젝트 선택창을 열었다. 트리 명령의 `resourceUri` 누락과 JDT가 생성한 `.project` 파일 때문에 검토가 잘못 만료되던 결함은 수정했다. [설치본 검증 기록](desktop-0280-installed-verification-20261202.md)

최종 설치본에서는 Maven 가져오기 뒤 Java 파일을 열고 왼쪽 Structure 버튼을 첫 클릭해 오른쪽 OUTLINE 트리의 클래스·필드·메서드를 확인했다. 원본 IntelliJ의 후보 선택, 신뢰, JDK·빌드 도구 설정과 전체 New Project 마법사는 여전히 직접 대조하지 않았다. 위의 0.26.0 상태 표는 당시의 기준선으로 보존한다.

공식 근거: [Import projects](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html), [Maven](https://www.jetbrains.com/help/idea/maven-support.html), [Gradle](https://www.jetbrains.com/help/idea/gradle.html), [New Project](https://www.jetbrains.com/help/idea/new-project-wizard.html), [Project security](https://www.jetbrains.com/help/idea/project-security.html), [VS Code에서 이전하기](https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html).

우선순위는 **빈 화면 세 진입점 → 기존 Maven·Gradle 열기와 신뢰·모델 선택 → JDK·첫 동기화·완료 화면 → 기존 소스·새 프로젝트·복제의 전체 마법사**다. 실제 IntelliJ 대화상자를 Craft로 직접 관찰할 수 있을 때 화면별 위치·입력·취소를 추가하고, 그 전에는 공식 설명서 근거로 표시한다.
