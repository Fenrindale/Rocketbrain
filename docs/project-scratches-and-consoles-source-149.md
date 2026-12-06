# Project → Scratches and Consoles (0.149 source candidate)

2026-12-06. 기준: [IntelliJ IDEA Project tool window](https://www.jetbrains.com/help/idea/project-tool-window.html)의 Options → Appearance → Scratches and Consoles. 기존 원본 입력 기록 `idea-trust-cli-input-observation-20261203.md`에는 Project 루트 아래 이 노드가 보인다. 이번 작업에서 새 원본 GUI 입력은 하지 않았다.

| 동작 | Rocketbrain 소스 결과 |
| --- | --- |
| Project Options → Appearance | `Scratches and Consoles` 체크가 Project 보기에서만 나타난다. 체크 변경은 기존 Project 상태 저장소에 기록되고 다시 열 때 복원된다. 초기값은 원본 Project 루트 기록에 맞춰 표시다. |
| Project 트리 | 작업 영역 루트 뒤에 `Scratches and Consoles`가 나타난다. 그 아래 `Scratch Files`와 `Database Consoles`를 분리한다. Packages 등 다른 보기에는 넣지 않는다. |
| Scratch Files | 기존 전역 `scratches` 저장소의 Java·SQL 등 파일과 Java Utilities의 작업공간 `java-scratch/*.jsh` 파일을 함께 나열한다. 파일 선택은 해당 URI를 편집기로 연다. Java 목록은 실제 일반 파일과 유효한 이름만 읽는다. |
| Database Consoles | 기존 DataGrip Files 공급자의 데이터 소스별 관리형 콘솔 파일을 재사용한다. 콘솔 선택은 기존 전용 콘솔 열기 명령으로 이어진다. |
| 갱신 | 각 공급자의 변경 이벤트를 Project 트리에 전파한다. Java Utilities에서 스크래치를 열거나 만들 때와 전역 스크래치 생성 때 갱신한다. 외부에서 파일을 지운 뒤에는 Project 새로고침으로 저장소를 다시 읽는다. |

소스 시험: Project 트리·Project 창·DataGrip Files·Java Utilities·데스크톱 스크래치 생성 집중 시험 **68 통과, 1 환경 미구성으로 건너뜀**, 확장 빌드 통과. 메뉴 저장·재열기, Java/전역 스크래치와 DB 콘솔 노드, 각 파일 열기 경로, 콘솔 삭제 및 새로고침 후 목록을 확인했다. 실제 IntelliJ/Rocketbrain 설치본에서 같은 입력과 결과를 짝지어 확인한 건 **0건**이다. 잠금 해제 완료 통지 전이라 GUI 입력을 수행하지 않았다.

제한: Java Utilities의 `.jsh` 저장소는 작업공간별이고 전역 스크래치 저장소와 별개다. 기존 파일의 자동 외부 삭제 감지는 보장하지 않는다. Project 트리의 Java 스크래치·콘솔 새 항목 만들기와 원본과 같은 컨텍스트 메뉴·팝업 흐름은 설치본 대조 후 별도로 확인해야 한다.
