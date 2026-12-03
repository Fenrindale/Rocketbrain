# 남은 작업 흐름의 화면 계열 분류

2026-12-04. [181개 작업 흐름 원장](workflow-screen-traceability-050.md)의 선택 화면·직접 소스 근거가 미정리된 **159개**를 관찰 계획 단위로 빠짐없이 분류했다. [0.52 화면 계약 후보](workflow-screen-candidates-052.md)가 먼저 18개를 다루고, 나머지 **141개**는 [IntelliJ 105개](workflow-family-census-053-idea.json)와 [DataGrip 36개](workflow-family-census-053-datagrip.json)로 나눈다. [교차 원장 검사](../test/workflow-family-census-053.test.js)는 159개 ID의 중복·누락과 관련 화면 ID를 확인한다.

| 제품 | 남은 흐름 | 새 화면 후보 계열 | 기존 선택 화면의 확장 후보 | 화면 외 계약 |
| --- | ---: | ---: | ---: | ---: |
| IntelliJ IDEA | 105 | 41계열·84흐름 | 10계열·19흐름 | 2계열·2흐름 |
| DataGrip | 36 | 9계열·32흐름 | 0 | 1계열·4흐름 |

IDEA의 명령줄 진입과 HTTP Client CLI, DataGrip의 런처·데이터 소스·검사·파일 도구 CLI는 인자·입출력·오류·재시작을 확인하는 **화면 외 계약**이 필요하다. 기존 P0 화면 ID는 관찰할 인접 화면을 가리킬 뿐, 해당 흐름이 그 화면의 일곱 관문으로 이미 검증됐다는 뜻이 아니다. 특히 IntelliJ의 Repair/Updates 화면을 DataGrip Repair/Updates 완료로 사용할 수 없다.

다음 원본 관찰은 IntelliJ의 Type Migration·멤버 리팩터링·Maven POM 추출·Flyway/Liquibase·Spring Modulith/JMS·디버거·Git 패치·Artifacts·Startup Tasks와, DataGrip의 Updates·Plugins·Quick Lists·Smart Keys·DB 개체/POJO 생성·Repair IDE를 우선한다. 각 계열은 위치·활성 조건·팝업·취소·오류·성공·재시작을 Craft Anything CLI `--clean-room`으로 원본에서 입력하고 Rocketbrain 설치본에서 같은 조건으로 비교한 뒤 정식 계약으로 나누거나 합친다.

이 분류는 **요구사항 관찰의 작업 대기열**이다. 기존 분류인 선택 화면 연결 20개, 직접 소스 근거만 있는 2개, 미정리 159개를 바꾸지 않는다. 정식 선택 화면 **45개·315관문**, 동일 조건 완료 **0/315**도 그대로다. DataGrip 공급자 연결 **51계열·357관문**은 별도 원장이다.
