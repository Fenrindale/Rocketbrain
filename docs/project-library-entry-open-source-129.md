# Project External Libraries 클래스 열기 소스 범위

2026-12-06. IntelliJ IDEA Project 도구창의 `External Libraries`와 `Packages > Libraries`에서 가져온 JAR의 `.class` 노드를 클릭·Enter·Shift+Enter·`Open in Right Split`으로 여는 제한된 경로를 연결했다. Rocketbrain의 실제 가져오기 모델에 있는 JAR만 대상으로 하며, JDT가 `workspace/symbol`에서 반환한 `jdt://contents/` URI와 `java.project.resolveSourceAttachment`의 바이너리 경로를 선택한 JAR과 대조한다. 같은 패키지·클래스가 여러 JAR에 있으면 선택한 JAR과 일치하는 URI가 반환된 경우에만 연다. 소스 아카이브가 없으면 JDT의 읽기 전용 디컴파일 문서를 사용한다.

클래스 디렉터리의 `.java` 노드는 실제 파일을 열고, `.class` 옆에 같은 이름의 `.java`가 있으면 그 파일을 연다. 소스가 없는 클래스 디렉터리 `.class`, JDT가 반환하지 않은 JAR 클래스, `package-info`·`module-info`, JAR이 아닌 ZIP의 바이너리 항목은 아직 열지 않는다. 선택 뒤 JAR의 파일 식별값·크기·수정 시각 등이 달라지면 오래된 노드를 거부한다. 다른 JAR의 같은 클래스가 검색되더라도 대신 열지 않는다. `_Helper`와 `_internal`처럼 밑줄로 시작하는 Java 이름은 허용한다. `Open in Right Split` 상황 메뉴는 현재 선택된 다른 파일보다 우클릭한 라이브러리 항목을 우선해 오른쪽 분할 영역에 연다.

Project 창·트리·JDT 경로 집중 시험은 수정 후 **34 통과·1 건너뜀**, 실제 로컬 Eclipse JDT LS 1.63.0/JDK 25 통합 시험은 **2/2** 통과했다. 실제 IntelliJ IDEA 또는 Rocketbrain 설치본의 노드 위치·클릭·키 입력·탭 결과는 Windows 잠금 해제 완료 통지 후 동일 조건으로 비교한다. 원본·설치본 쌍 관문은 이번 소스 작업으로 증가하지 않는다. [다음 동일 입력 계획](ui-paired-next-input-plan-129.md).
