# Desktop 0.92.0 소스 상태

2026-12-05. 내장 확장 0.243.0. [IntelliJ 가져오기 원장](idea-import-flow-census-092.md)은 Home Open, 프로젝트 설명자, 기존 소스, Eclipse, 신뢰, 창 선택, Enterprise 복제를 26개 흐름으로 나눠 기록한다. 소스 경로 확인 4개, 부분 구현 22개이며 원본·설치본 동일 조건 확인은 0개다. 일반 파일 Open 오분기, `pom.xml`의 Open as Project/Open as File/취소, Java 프로젝트 창 열기 정책을 연결했다.

[View·팝업 감사](view-popup-route-census-092.md)에서 Main Menu의 Hamburger/Merge/Above 세 배치를 모두 선택할 수 있게 하고, View > Appearance에 전체 화면·집중·프레젠테이션·Zen·Compact 다섯 표시 모드를 활성 상태 라벨과 함께 연결했다. [DataGrip 편집기 결과](datagrip-in-editor-results-source-099.md)는 SQL 문장별 독립 결과 영역과 웹뷰를 사용하며 결과별 초안·메시지·닫기 경로를 분리한다.

통합 관련 소스 시험 **399/399**가 통과했다. 별도 실행한 실서버 시험은 MariaDB 11.4.8과 MySQL 8.4.13에서 편집기·기본·메타데이터·테이블 세션 분리와 연결 ID 일치를 확인해 **1/1** 통과했다. 시험 호스트에는 현재 중앙 테이블 편집 패널을 추가했다. 이 검사는 결과 화면의 실제 배치나 셀 편집 입력을 확인하지 않는다. 보관 중인 비공개 Enterprise 대형 Gradle 사본으로 실행한 [헤드리스 JDT 시험](../test/enterprise-gradle-shadow-jdt.integration.test.js)도 **1/1** 통과했다. 실제 소스 루트와 메서드 정의 응답을 확인했고 원본 체크아웃의 Git 상태는 변하지 않았다. 이 결과를 설치본 Ctrl+클릭 성공으로 계산하지 않는다. 216행 기능표는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**다. 기존 216행은 제품 전체 기능의 완전한 목록이 아니며, 가져오기 26개 흐름과 View·팝업 관문은 별도 원장으로 관리한다. 설치 후보 포장 결과는 별도 기록한다.

[0.92 격리 설치 후보](desktop-0920-package-candidate-20261205.md)의 VSIX·설치 파일·설치본 파일 해시는 포장 영수증과 현재 소스 빌드에 일치한다. Windows 등록 설치는 0.59.0 그대로다. 잠금 해제 알림 전 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 새 입력을 보내지 않았다. 현재 같은 조건 수락은 화면 **0/322**, DB 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 사용자 Enterprise 가져오기와 Java Ctrl+클릭 전면 실패의 원인도 아직 확정되지 않았다.
