# Java 정의 탐색: 저장 소스 인덱스가 무효한 경우

2026-12-06. 사용자는 Java 메서드의 Ctrl+호버·Ctrl+클릭이 전부 반응하지 않는다고 보고했다. Windows 잠금 해제 완료 통지가 아직 없어 원본 IntelliJ와 Rocketbrain 설치본에는 입력을 보내지 않았다. 이 문서는 재현한 소스 결함과 아직 확인하지 못한 설치본 경로를 구분한다.

## 입력부터 선언까지의 경로

| 단계 | 현재 소스에서 확인한 계약 | 설치본에서 필요한 확인 |
| --- | --- | --- |
| Ctrl+호버·클릭 | `desktop/patch-workbench.cjs`는 Windows Java 편집기의 Code OSS 링크 제스처를 Ctrl로 고정한다. 설정 또는 편집기 언어가 바뀔 때 옵션을 다시 계산한다. | 실행 중인 Desktop 번들에 패치가 포함됐는지, 실제 Java 텍스트에 링크 장식과 클릭 실행이 발생하는지 |
| 제공자 | `src/java/index.js`는 보조 Java 도구보다 먼저 `registerJavaDefinitionStartup`을 등록한다. JDT 제공자가 있으면 그쪽으로 넘기고, 없으면 Java 엔진을 시작해 첫 요청을 전달한다. | 확장 활성화, Java 언어 ID, 작업 공간 신뢰, Java 모드, 제공자 등록 |
| JDT 준비·가져오기 | `src/java/startup.js`와 `src/java/index.js`는 `ServiceReady`까지 기다린 뒤 JDT의 정의 결과를 반환한다. Maven·Gradle 가져오기 설정은 JDT 시작 인자로 전달된다. | `ServiceReady`, 프로젝트 가져오기와 소스 루트, 해당 요청의 `definition` 단계 로그 |
| Ctrl+B | `desktop/keyboard-defaults.cjs`는 신뢰된 Java 편집기의 Ctrl+B를 `rocketbrain.goToDeclarationOrUsages`에 연결한다. 이 명령은 같은 `vscode.executeDefinitionProvider`에 의존한다. | Ctrl+B 입력 명령 실행과 정의 제공자 결과, 편집기 이동 |

따라서 링크 제스처, 제공자, JDT 시작, 프로젝트 가져오기, 결과 열기는 각각 독립 실패 지점이다. 이 중 어느 지점이 사용자의 현재 창에서 실패하는지는 아직 확인하지 못했다.

## 재현한 소스 결함과 수정

별도 소스 인덱스의 저장 기록은 남아 있지만 캐시의 `.classpath`가 사라진 상황을 만들었다. 또 캐시는 온전하지만 검토 후 `build.gradle`이 바뀐 상황을 만들었다. 원래 구현은 두 경우 모두 인덱스를 복원할 수 없으면서, 기록이 존재한다는 이유만으로 주 JDT의 Maven·Gradle 자동 가져오기를 모두 `false`로 보냈다. 일반 프로젝트 모델이 들어오지 않는 이 상태는 프로젝트 전체의 정의 탐색에 영향을 줄 수 있다.

주 JDT가 저장 인덱스를 실제로 사용할 수 있을 때만 일반 가져오기를 끄도록 바꿨다. 캐시 구조와 현재 Gradle 검토 결과를 함께 확인한다. 무효한 기록은 검토·분리할 수 있도록 유지하되 Maven·Gradle 가져오기는 켠다. 상태 툴팁과 출력 문구도 실제 정책에 맞췄다. 유효한 소스 인덱스의 별도 JDT가 복원 도중 실패하면 인덱스를 분리하고 주 JDT를 일반 가져오기 설정으로 재시작한다.

회귀 시험의 수정 전 결과는 `gradle:false, maven:false`였고, 수정 후에는 무효한 저장 인덱스에서 `gradle:true, maven:true`다. 유효한 인덱스를 선택한 세션은 둘 다 `false`이며, 별도 JDT 시작 또는 복원 실패로 복구한 세션은 둘 다 `true`임을 확인했다.

## 검증과 남은 수락 관문

- Java 정의 제스처·준비·등록·피드백, Ctrl+B, 작업 공간 모드, 소스 인덱스 복구 시험 **30개 통과**. 세 가지 복구 원인은 캐시 파일 누락, Gradle 검토 변경, 별도 Java 엔진 복원 실패다.
- 관리된 JDT LS 1.63.0과 JDK 25를 사용한 headless Java 선언·타입·구현·상위 메서드 탐색 시험 **1개 통과**. 임시 공개 fixture의 서버 계약 확인이며 Desktop 입력 시험은 아니다.
- 확장 빌드, `node --check` 두 파일과 `git diff --check` 통과. 이 작업트리에는 의존성 설치가 없어 기존 `D:\Workspace\Rocketbrain\node_modules`를 읽는 연결을 임시 사용했다.
- 설치본 입력은 **미검증**. 잠금 해제 완료 통지 후 원본 IntelliJ와 같은 호출에서 Ctrl+호버 링크, Ctrl+클릭 대상, Ctrl+B 대상과 뒤로 가기를 차례로 확인해야 한다. 후보 실행 파일과 내장 확장 버전, 실제 편집기 언어와 신뢰 상태를 먼저 기록한다.
- 이 변경만으로 사용자가 보고한 모든 클릭 실패의 실제 원인을 확정하거나 기능 동등성을 수락하지 않는다.
