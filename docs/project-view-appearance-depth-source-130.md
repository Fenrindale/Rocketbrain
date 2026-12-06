# Project 도구창 Appearance 깊이 조사

2026-12-06. 기준: [IntelliJ IDEA 2026.3 Project tool window](https://www.jetbrains.com/help/idea/project-tool-window.html)의 Options → Appearance 설명과 Rocketbrain의 `ProjectTree`·Project 헤더 하위 메뉴. 이번 변경은 공개 문서와 독립 소스 모델로 조사했으며, Windows 잠금 해제 완료 통지 전이라 설치된 IDEA/Rocketbrain GUI 입력은 수행하지 않았다.

| IDEA 항목 | 관찰한 동작·조건 | Rocketbrain 결과 |
| --- | --- | --- |
| Members | 클래스가 있는 파일을 접을 수 있는 노드로 바꾸고 클래스·필드·메서드를 표시 | 연결. Java/Kotlin 문서 심볼 제공자가 응답하면 타입이 있는 파일을 노드로 바꾸고 멤버 하위 노드를 표시한다. 멤버를 누르면 해당 파일의 선택 위치로 연다. 심볼 결과는 비동기로 채워져 트리를 막지 않으며 옵션을 끄거나 보기를 전환한 뒤 도착한 오래된 응답은 버린다. 언어 엔진이 아직 준비되지 않으면 파일은 일반 잎 노드로 남는다. |
| Visibility Icons | 클래스의 public/protected/default/private를 아이콘으로 표시 | 미지원. 심볼별 접근 제어 자료 모델이 없다. |
| Scratches and Consoles | Project 트리의 해당 노드를 표시·숨김 | 미지원. Java 스크래치와 DB 스크래치·쿼리 콘솔의 저장소가 분리돼 있고 Project 트리에서 통합한 노드/열기 경로가 없다. |
| Library Contents | Packages 보기에서 라이브러리와 그 내용 표시·숨김; Project에서는 항상 표시, 스코프에서는 표시하지 않음 | 연결. Packages 보기에서만 체크를 제공하고, 가져온 JAR/ZIP 및 클래스 디렉터리의 중첩 패키지·파일 노드를 표시한다. JAR 항목은 압축을 풀거나 실행하지 않고 메타데이터만 읽는다. Project 보기의 기존 External Libraries 노드도 실제 로컬 라이브러리 내용을 펼칠 수 있다. 라이브러리 클래스 열기는 JDT의 클래스 URI 연결이 없어 미지원이고, 현재 가져오기 모델에서 SDK를 라이브러리 항목으로 제공하지 않으므로 SDK 노드도 별도 후속 작업이다. |
| Flatten Modules | 모듈의 계층·그룹을 같은 수준으로 펼침 | 미지원. 현재 `Modules`는 작업 영역 폴더별로 소스 루트를 묶는 단일 수준 모델이라 이 옵션을 켜도 바뀔 계층이 없다. |
| Abbreviate Qualified Names | Flatten Packages가 켜진 경우 앞쪽 패키지 이름 조각을 축약 | 연결. Packages → Flatten Packages에서만 체크가 보이며 `org.example.service`를 `o.e.service`처럼 표시한다. 축약 결과가 중복되면 해당 노드는 전체 이름으로 표시하고 URI·파일 탐색은 그대로 유지한다. |
| File Nesting | 같은 이름의 서로 다른 확장자 파일을 묶는 설정 대화상자 | 미지원. 패턴 설정 대화상자와 트리 자식 관계가 아직 없다. |
| Customize Tree Views | Settings → Appearance & Behavior → Appearance → Tree Views로 이동 | 미지원. 대응하는 트리 전역 설정 화면과 저장소가 없다. |

하위 메뉴는 실제 트리 결과가 있는 세 옵션만 추가한다. `Library Contents`는 가져온 라이브러리가 없으면 켜 둔 값을 유지하고 나중에 Java 프로젝트 모델이 라이브러리를 제공할 때 나타난다. `Abbreviate Qualified Names`는 `Flatten Packages`를 끄면 항목이 숨겨지지만 저장한 값은 유지해 다시 펼쳤을 때 적용한다.

소스 검증: Project 트리·Project 창 집중 시험 29/29, 데스크톱 Project 옵션 집중 시험 6/6, 확장 빌드, 공개 감사, 변경 파일 검사. 실제 IDEA/Rocketbrain 설치본 위치·열림·취소·결과·재열기 비교는 잠금 해제 완료 통지 후 별도 수행해야 한다.
