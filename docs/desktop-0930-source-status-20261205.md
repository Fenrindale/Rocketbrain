# Desktop 0.93.0 소스 상태

2026-12-05. 내장 확장 0.244.0. [IntelliJ 가져오기 26개 흐름](idea-import-flow-census-092.md) 중 Maven의 선택형 첫 설정창과 사용자 `settings.xml`, Gradle의 배포판·JVM 검토창을 소스에 연결했다. 취소·뒤로 가기·잘못된 경로 재입력과 승인 뒤 JDT 설정 반영을 시험했다. Maven 배포판·로컬 저장소·별도 importer JDK, Gradle의 wrapper task 배포판·자동 reload, 원본 팝업과 설치본의 같은 입력 비교는 남아 있다. 두 흐름은 계속 부분 구현이다. [구현 범위](idea-build-import-settings-093.md)

DataGrip 모드에서는 SQL 파일별로 편집기 안 결과 위치를 켜고 끄는 툴바 명령을 추가했다. 파일 선택을 작업 공간에 저장하고 파일 전환 중 결과 초안을 유지한다. 소스 시험에서 다른 파일의 인라인 초안이 일반 패널에 중복 노출되지 않는 것을 확인했다. 보조 창 재배치와 독립 Database Output 창, 설치본의 실제 버튼 위치·입력은 아직 비교하지 않았다. [구현 범위](datagrip-in-editor-results-source-099.md)

IntelliJ 상단 톱니 메뉴는 관찰된 Settings와 View Mode 두 행을 표시한다. Settings는 기존 설정창으로 연결했고, 원본에서 View Mode 클릭 결과를 확인하지 못해 그 행은 비활성 상태다. [팝업 기록](idea-header-gear-popup-093.md) · [Ctrl+클릭 경로 감사](java-ctrl-click-source-audit-093.md). Ctrl+클릭의 소스·격리 설치 파일에는 제스처와 Java 정의 공급자 경로가 있으나 사용 중인 설치본의 전면 실패 원인은 확인하지 못했다.

변경을 합친 Java 가져오기·Desktop·SQL·결과 관련 8개 시험 파일이 통과했다. 별도 소스 시험은 Java 가져오기 89/89, Desktop 255/255, DataGrip 결과·호스트 47/47을 기록했다. 실제 MySQL 8.4.13과 MariaDB 11.4.8의 Services 연결·세션 시험 1/1, 보관된 비공개 대형 Gradle 사본의 헤드리스 JDT 정의 응답 시험 1/1도 통과했다. 이 두 검사는 설치본의 Ctrl+클릭이나 그리드 편집을 증명하지 않는다.

216행 기능표의 표시와 상세 원장을 대조해 15행의 과대 표시를 수정했고, 재발 시 감사가 실패하도록 했다. 현재 집계는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**다. 이 목록은 제품 전체 기능의 완전한 목록이 아니다. [0.93 격리 설치 후보](desktop-0930-package-candidate-20261205.md)를 만들고 파일 무결성을 대조했다. Windows 등록 설치는 0.59.0이며 사용자 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, DB 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
