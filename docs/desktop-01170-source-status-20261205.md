# Desktop 0.117.0 소스 상태

2026-12-05. 내장 확장 0.268.0. 이번 범위는 체크 메뉴 팝업 동작, SQLite 콘솔의 실행 대상, 31개 이상 Maven·Gradle 모듈의 편집 진입이다. Windows 잠금 해제 완료 통지가 없어 Craft Anything CLI로 원본과 설치본에 입력을 보내지 않았다.

- [Keep popups open for toggle items](idea-popup-toggle-source-117.md)는 Appearance 설정의 Apply/Cancel/저장과 Project·Database 커스텀 체크 메뉴를 연결한다. 고정 Code OSS의 상단 네이티브 체크 메뉴도 토글 뒤 열린 상태를 유지하고 중첩 항목의 체크를 다시 계산한다. 기본값은 기존 닫힘으로 유지한다. 다른 컨텍스트·확장 메뉴와 Main Menu 위치 이동 중 팝업 유지 결과는 미확인이다.
- [SQLite 콘솔 실행 대상](datagrip-sqlite-console-binding-117.md)은 생성 당시 파일 스냅샷에 묶인다. 실제 소유 임시 파일 A의 콘솔이 B 선택 뒤 B의 행을 반환하던 결함을 수정 전 재현했고, 이제 다른 파일·재연결·닫힌 문서에서 실행을 사전에 거부한다. 중앙 연결·Explorer·SQL 결과 및 원본 파일 해시 보존을 소스 시험으로 확인했다.
- [대형 Maven·Gradle 가져오기](idea-large-maven-gradle-project-ceiling-117.md)는 공유 Java 프로젝트 상한을 30에서 64로 맞춘다. 합성 Gradle 31모듈과 Maven 31구성원의 마지막 Java 파일을 트리에서 열었고 65개 모델은 명시적으로 거부한다. Eclipse workspace 별도 30개 제한, 소스 파일 8,192개·32 MiB 제한과 실제 JDT의 31모듈 결과는 남아 있다.

통합 Workbench·네이티브 메뉴 소스 시험 **317/317**, SQLite·가져오기 등 집중 시험 **190건 통과·환경 조건 1건 건너뜀·실패 0건**, 확장 빌드가 통과했다. 0.117 Windows 설치 파일과 격리 설치본의 해시 및 상단 메뉴 패치 포함 여부는 [패키지 기록](desktop-01170-package-candidate-20261205.md)에 남겼다. 실제 설치본에서 메뉴를 누른 결과, 실제 JDT 31모듈 가져오기, 원본 DataGrip SQLite 콘솔과의 같은 입력 비교는 이 결과에 포함되지 않는다.

216행 기존 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**, 공식 후보 **175개**는 그대로다. 원본·설치본 같은 조건 수락은 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**다. [51개 공급자 소스 대조](datagrip-provider-source-audit-115.md)의 중앙 제한 11·별도 MongoDB 1·전용 경로 없음 39를 완료 공급자 수로 해석하지 않는다.
