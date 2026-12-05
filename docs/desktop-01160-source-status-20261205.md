# Desktop 0.116.0 소스 상태

2026-12-05. 내장 확장 0.267.0. 이번 범위는 원본 제품의 기존 메뉴·가져오기 경로에서 소스로 재현한 세 연결 결함이다. Windows 잠금 해제 완료 통지가 없어 Craft Anything CLI의 원본·Rocketbrain 화면 입력은 하지 않았다.

- [Navigation Bar의 Show Members](idea-navigation-bar-members-source-116.md)는 View > Appearance > Navigation Bar의 체크 항목으로 필드·메서드 세그먼트 표시를 바꾸고 선택을 프로필에 저장한다. 프로젝트·폴더·파일·클래스 경로는 유지한다. 원본 기본 체크값과 팝업 배치는 설치본 비교 전 미확정이다.
- [Basic 공급자의 Create Data Source](datagrip-basic-custom-jdbc-entry-116.md)는 Data Sources and Drivers의 같은 공급자 상세 위치에서 사용자 JAR·Class 설정으로 이동한다. 필요한 범용 JDBC 어댑터가 없으면 비활성화한다. 저장된 사용자 드라이버의 다음 버튼도 `Create Data Source`로 표시한다. 이 경로는 범용 JDBC의 제한된 읽기 연결이며 Basic 22종의 전용 구현으로 세지 않는다.
- [Clone Safe Mode 뒤 Java 가져오기](idea-clone-safe-preview-continuation-116.md)는 검토한 Maven·Gradle 모델을 신뢰 전 대기 기록에 남긴다. 폴더 미리보기는 빌드 동기화를 실행하지 않으며, 신뢰 승인 뒤 모델·설정·지문을 다시 확인해 동기화한다. 취소 시 대기 기록을 되돌린다.

통합 Workbench 소스 시험 **313/313**, 기존 Enterprise 작업 사본을 포함한 가져오기·Clone·빌드 집중 시험 **74/74**, 중앙 Data Sources·사용자 JDBC 세션 시험 **32/32**, 확장 빌드가 통과했다. Windows 설치 파일과 격리 설치본의 해시 검사는 [패키지 기록](desktop-01160-package-candidate-20261205.md)에 있다. 실제 원본 UI, Rocketbrain 설치본 버튼 입력, DB 서버 Basic 공급자 연결, 엔진의 전체 Enterprise 모델 동기화는 이 검사의 결과가 아니다.

216행 기존 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**, 공식 후보 **175개**는 그대로다. [51개 공급자 소스 대조](datagrip-provider-source-audit-115.md)의 중앙 제한 11·별도 MongoDB 1·전용 경로 없음 39도 그대로이며, 전용 지원 수나 제품 동등성이 아니다. 원본·설치본 같은 조건 수락은 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**다. [가져오기 26분기](idea-import-flow-census-092.md)는 소스 확인 4·부분 22, 설치본 완료 0을 유지한다.
