# Desktop 0.94.0 소스 상태

2026-12-05. 내장 확장 0.245.0. DataGrip 모드 헤더 도구창 바의 우클릭 `Show Tool Window Names`와 Database Explorer Options의 `Show Toolbar`를 소스에 연결했다. 선택을 프로필에 저장하고 재시작 뒤 복원한다. 측면 바 이름 표시, Alt 두 번으로 바 임시 표시, 원본·설치본 메뉴 위치·포커스는 아직 확인하지 않았다. [도구창 기록](datagrip-tool-window-bar-source-094.md)

JetBrains 사용자 키맵의 `GotoDeclaration`을 가져올 때 일반 정의 이동 대신 Java·SQL의 선언/사용처 명령을 배정하도록 수정했다. 기본 Ctrl+B는 Java·SQL 전용 규칙이 일반 규칙보다 먼저 적용되는 배열 순서를 소스에서 확인했다. DB 탐색기의 Ctrl+B는 편집기 포커스와 분리된다. 실제 키 입력, 복수 선언 후보의 IntelliJ 팝업과 Code OSS Peek 화면은 쌍으로 검증하지 않았다. [키맵 기록](java-sql-ctrl-b-keymap-094.md) · [후보 팝업 감사](idea-declaration-candidate-popup-source-audit-094.md)

[Enterprise 복제 감사](enterprise-clone-handoff-audit-094.md)에서는 Clone→신뢰→모델 선택→Java 가져오기 소스 경로를 확인했지만 사용자의 첫 실패 단계는 아직 모른다. [DataGrip 데이터 소스 7관문 감사](datagrip-data-source-seven-gate-audit-094.md)는 51개 공급자 계열을 구분했다. 전용 중앙 연결 경로는 제한된 9개, MongoDB는 별도 경로, 나머지 41개는 전용 경로가 없다. 실제 MySQL 8.4.13·MariaDB 11.4.8 중앙 창의 Test→Apply→Cancel 초안→재열기 시험이 통과했다. 이는 설치본 화면 입력 결과가 아니다.

변경을 합친 Desktop·키보드·키맵·선언 관련 시험 묶음이 통과했고, 확장 빌드와 Desktop 번들 컴파일도 통과했다. VSIX·설치 파일과 [0.94 격리 설치본](desktop-0940-package-candidate-20261205.md)의 파일 해시는 일치한다. 공개 자료 감사에서 비밀·추적 제외 파일 유입이 없었다. 216행 기능표는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**이며 제품 전체 기능 목록이나 설치본 동등성 지표가 아니다. Windows 등록 설치는 0.59.0이다. 잠금 해제 알림 전 원본·설치본에 새 입력을 보내지 않았고, 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
