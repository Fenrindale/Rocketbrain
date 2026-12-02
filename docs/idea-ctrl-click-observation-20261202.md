# IntelliJ IDEA Java Ctrl+클릭 관찰 (2026-12-02)

## 관찰 조건

- 설치된 Windows용 IntelliJ IDEA 2026.3을 격리 설정 프로필로 실행했다.
- 직접 만든 Maven 프로젝트에서 `Caller.java:5`의 `Target.compute("ready")` 호출과 `Target.java:4`의 `public static String compute(String input)` 선언을 사용했다.
- 프로젝트 JDK는 화면의 **Setup SDK**에서 감지된 Oracle OpenJDK 20을 선택했다.
- Craft Anything CLI의 `native-window-capture`와 `runtime-ui-read`로 실행 화면과 접근성 범위를 기록했다. 편집기 내부는 UI Automation에 노출되지 않아, 프로세스 경로·PID·전경 창을 확인하는 CLI 보조 스크립트로 입력과 화면을 기록했다. 원본 프로그램의 구현 코드나 자산은 조사하지 않았다.

## 확인된 동작

1. `Caller.java`에서 `compute` 식별자 위에 마우스를 놓고 Ctrl을 누르면 식별자가 밑줄이 있는 링크처럼 표시된다. 그 위에 `Target`과 `public static String compute(String input)`을 보여 주는 작은 선언 미리보기 창이 나타난다.
2. 같은 식별자를 Ctrl+클릭하면 `Target.java`가 별도 편집기 탭으로 열리고 활성화된다. 선언 행으로 이동하며 메서드 이름에 선택 영역 또는 캐럿이 놓인다. 하단 탐색 경로는 `Target > compute`를 표시한다.
3. Ctrl+Alt+Left를 누르면 `Caller.java`의 원래 호출 행으로 돌아온다. `Target.java` 탭은 열린 상태로 남는다.

## Craft 기록과 범위

- 첫 실행 Import Settings 화면: `ev_b0fe518a656c35df69e9b66bd1564b6e5bbbb3df974cca4dbf8a9984b095915e`
- 프로젝트 신뢰 화면: `ev_6a771b295422f14061062a584aa15d290a86b57c0d5ceaf09e8fc475a2170ef1`
- 실행 중 `runtime-ui-read`: `ev_12d0e8a5edded2cc6bc74733f3680d9338909d536ca6f61a9a5054cd973600ba`

Craft의 Windows UI Automation은 이 빌드에서 창과 제목 표시줄 등 8개 노드만 반환했다. 따라서 위 편집기 동작은 별도 화면 캡처에서 직접 확인한 결과이며 Craft UI 트리만으로 확인한 결과가 아니다. 화면 캡처에는 관찰 범위 밖의 알림이 포함되어 저장소에 올리지 않았다. 포인터 모양, 오버로드 선택, 외부 라이브러리, 여러 선언 후보, 다른 언어의 동작은 이번 사례에서 확인하지 않았다.
