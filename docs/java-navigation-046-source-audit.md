# Java 탐색 입력 소스 감사 · 0.46 후보

기준은 Desktop 0.45.0 설치 후보 소스 `0d90f69a`와 [IntelliJ IDEA 2026.3 Source code navigation](https://www.jetbrains.com/help/idea/navigating-through-the-source-code.html), [Windows 기본 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)이다. JetBrains 내부 코드와 자산은 조사하지 않았다. 이번 검사는 원본 제품이나 Rocketbrain 설치본에 새 입력을 보내지 않은 **소스 감사**다.

| 입력 | 현재 경로 | 이번 판정 |
| --- | --- | --- |
| Ctrl+클릭 | Code OSS `ClickLinkGesture` → `DefinitionAction` → JDT 정의 공급자 | 클릭은 호버 완료 전에도 정의를 다시 요청한다. 결과가 0개일 때 `muteMessage: true` 때문에 화면에 아무 메시지도 나오지 않았다. Java에 한해 내장 실패 메시지를 표시하도록 코어 패치를 추가했다. |
| Ctrl+B | `rocketbrain.goToDeclarationOrUsages` → 정의·참조 공급자 → 위치 열기/Peek | 선언과 사용처 전환의 소스 경로가 있다. 다중 후보는 Code OSS Peek이므로 원본 팝업과 위치·배치가 다르다. |
| Ctrl+Shift+B, Ctrl+Alt+B | Code OSS 타입 선언·구현 명령 → JDT 공급자 | 소스 경로가 있다. JDT headless 시험은 타입 선언과 정확한 오버로드의 두 구현을 확인했다. 설치본 키 입력과 후보 팝업 비교는 없다. |
| Ctrl+U | `rocketbrain.java.goToSuperMethod` → JDT `java/findLinks` → 선택/열기 | 소스 경로가 있다. JDT headless 시험은 가장 가까운 상위 메서드와 대상 없음 응답을 확인했다. |

Java 엔진 상태 줄은 Starting/Importing/Indexing/Ready와 설정 오류를 구분하고 정의 요청의 시작·전달·빈 결과·오류 횟수를 `Rocketbrain Java` 출력에 기록한다. 첫 대형 프로젝트 요청은 과거 격리 설치본에서 142초 걸린 적이 있다. Code OSS 입력 경로상 새 안내는 Ctrl+클릭을 놓은 뒤 정의가 0개일 때만 클릭 위치의 단일 메시지 위젯으로 나타난다. 호버에는 표시하지 않으며, 다시 클릭하면 기존 위젯을 지우고 교체한다. **빈 결과를 눈에 보이게 할 뿐** 분석 지연이나 사용자가 보고한 모든 클릭 실패의 원인을 해결했다고 뜻하지 않는다.

`IDEA-015`와 J10~J12의 원본/설치본 동일 조건 관문은 그대로 0이다. 잠금 해제 후 사용자 프로필과 격리 프로필에서 같은 Java 토큰의 Ctrl+호버, Ctrl+클릭, Ctrl+B/Shift+B/Alt+B/U, 복수 후보 선택·Esc, 정의 결과와 뒤로 가기를 원본 IntelliJ와 함께 눌러야 한다. 실패 시 활성화·언어·프로젝트 모델·JDT 단계·마우스 입력 중 끊기는 곳을 따로 기록한다.

검사: Workbench 초점 시험 127/127, Java 시작·기호 탐색·Ctrl+B 시험 23 통과/2 환경 건너뜀, 관리형 JDT LS 1.63의 실제 선언·타입 선언·오버로드 구현 두 곳·상위 메서드 시험 2 통과/1 Kotlin 환경 건너뜀. 확장 빌드와 고정 Code OSS 소스·기존 컴파일 번들에서 패치 위치 각 1개를 확인했다. 원본 VSCodium ZIP과 Workbench SHA-256을 확인한 뒤 전체 컴파일 패치를 다시 적용했고 결과 SHA-256은 `2f42e03194016b04743174ea94dbbe7e93238df1020b2f62e77bcc078e30759c`, ESM 구문 분석은 통과했다. 새 코어 패치를 포함한 설치 파일은 아직 만들지 않았다.
