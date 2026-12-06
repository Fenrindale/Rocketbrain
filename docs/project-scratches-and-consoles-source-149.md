# Project → Scratches and Consoles (0.149 source candidate)

2026-12-06. 기준: [IntelliJ IDEA Project tool window](https://www.jetbrains.com/help/idea/project-tool-window.html)의 Options → Appearance → Scratches and Consoles. 기존 원본 입력 기록 `idea-trust-cli-input-observation-20261203.md`에는 Project 루트 아래 이 노드가 보인다. 이번 작업에서 새 원본 GUI 입력은 하지 않았다.

| 동작 | Rocketbrain 소스 결과 |
| --- | --- |
| Project Options → Appearance | `Scratches and Consoles` 체크가 Project 보기에서만 나타난다. 체크 변경은 기존 Project 상태 저장소에 기록되고 다시 열 때 복원된다. 초기값은 원본 Project 루트 기록에 맞춰 표시다. |
| Project 트리 | 작업 영역 루트 뒤에 `Scratches and Consoles`가 나타난다. 그 아래 `Scratch Files`와 `Database Consoles`를 분리한다. Packages 등 다른 보기에는 넣지 않는다. 옵션을 끄거나 보기를 전환한 뒤 끝난 비동기 자식 조회는 버린다. |
| Scratch Files | 기존 전역 `scratches` 저장소의 SQL 등 파일과 Java Utilities의 전역 `java-scratch/*.jsh` 파일을 함께 나열한다. 현재 작업공간의 기존 Java 파일은 원본을 보존하며 전역 저장소로 복사한 뒤 표시한다. 첫 클릭은 Project의 단일 클릭 설정에 따라 선택만 하고, 더블클릭·Enter로 연다. Java 목록은 실제 일반 파일과 유효한 이름만 읽는다. |
| Database Consoles | 기존 DataGrip Files 공급자의 데이터 소스별 관리형 콘솔 파일을 재사용한다. Project 트리에는 현재 프로젝트의 데이터 소스만 보인다. 제거된 소스의 파일은 삭제하지 않고 DataGrip Files 복구 목록에 남긴다. |
| 메뉴·키 | Project 안의 Scratch Files와 Database Consoles에서 `New...`와 Alt+Insert를 제공한다. 파일/콘솔의 열기·임시 미리보기·오른쪽 분할, 콘솔의 이름 변경·복제·이동·삭제를 항목 메뉴에 연결했다. 특수 파일의 Enter·Space·Shift+Enter와 콘솔의 Shift+F6·Delete는 Project 선택을 사용한다. Space는 저장된 텍스트를 읽어 임시 팝업에 표시하며 콘솔 연결을 시작하지 않는다. 연결 실패 후에도 SQL 파일을 편집기로 연다. 일반 프로젝트 항목의 가져오기·액션·비교 메뉴는 저장소 파일에 잘못 표시되지 않는다. |
| 저장 실패 | Options QuickPick에서 설정 저장이 실패하면 변경한 체크 상태를 이전 상태로 복원한다. |
| 갱신 | 각 공급자의 변경 이벤트를 Project 트리에 전파한다. Java Utilities에서 스크래치를 열거나 만들 때와 전역 스크래치 생성 때 갱신한다. 외부에서 파일을 지운 뒤에는 Project 새로고침으로 저장소를 다시 읽는다. |

소스 시험: Project 트리·Project 창·DataGrip Files·연결 자격 증명 집중 시험을 통과했고 확장 빌드도 통과했다. 옵션 저장·재열기/실패 복원, 프로젝트 간 콘솔 범위, 메뉴·키 계약, 클릭·Space·오른쪽 분할·연결 실패 후 파일 열기 및 오래된 자식 조회 방지를 확인했다. 실제 IntelliJ/Rocketbrain 설치본에서 같은 입력과 결과를 짝지어 확인한 건 **0건**이다. 잠금 해제 완료 통지 전이라 GUI 입력을 수행하지 않았다.

제한: 다른 작업공간의 기존 Java 파일은 해당 작업공간을 한 번 열어야 전역 저장소로 복사된다. 기존 파일의 자동 외부 삭제 감지는 보장하지 않는다. 메뉴·키의 원본과 같은 팝업 흐름 및 설치본 입력은 대조 후 수락해야 한다. 제거된 데이터 소스의 콘솔은 소유 프로젝트를 증명할 메타데이터가 없어 IntelliJ Project 목록에서 숨겨진다.
