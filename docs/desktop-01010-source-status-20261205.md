# Desktop 0.101.0 소스 상태

2026-12-05. 내장 확장 0.252.0 후보. 이 문서는 소스와 격리 fixture의 결과를 기록하며 원본 제품과 설치본의 UI 동등성을 판정하지 않는다.

- IntelliJ `View > Appearance > Navigation Bar`의 **Top / In Status Bar / Don't show**를 별도 상태로 연결했다. 기본값은 상태줄이다. `Alt+Home`은 경로에 포커스를 옮기고 프로젝트·폴더·파일·심볼 세그먼트는 Project 트리나 편집기로 이동한다. 편집기 breadcrumbs와 별개다. [범위](idea-navigation-bar-source-101.md)
- Clone 이후 NetBeans Ant 프로젝트의 기존 소스 가져오기 검토가 막히던 분기를 수정했다. 소유한 두 루트 Gradle fixture에서 JDT가 두 소스 루트를 등록하고, import한 클래스의 인스턴스 메서드 호출이 다른 루트의 선언으로 이동했다. 비공개 Enterprise 사본은 소스 루트 16개를 등록했으나 교차 루트 호출 표본은 0건이어서 그 사본에서의 이동은 입증되지 않았다.
- DataGrip Apache Derby **기존 Embedded 파일 DB**를 중앙 데이터 소스 창의 추가·시험·적용, 저장 프로필, 탐색기, 읽기 전용 SQL 콘솔·결과로 연결했다. 자체 임시 Derby 10.17.1.0 DB에서 쿼리 오류 후 회복, 쓰기 거부, 연결 종료 후 재열기를 확인했다. In-Memory, URL only, Remote는 미지원이다. [범위](datagrip-derby-provider-101.md)
- 이전 IDEA 설정 버튼 관찰 기록의 원시 화면 파일이 현재 보존 경로에 없음을 확인하고 재관찰 대상으로 표시했다. 보존된 Craft Anything `.cany`의 다른 시작 화면 기록으로 해당 클릭 결과를 추정하지 않았다. [기록](idea-view-settings-cli-followup-20261203.md)

소스 빌드, 전체 오프라인 시험 **3,772개 중 3,455개 통과·317개 건너뜀·실패 0개**, 최종 UI·대화상자 집중 시험 **323/323**, Derby Embedded 실DB 통합 시험 **2/2**가 통과했다. [VSIX·Windows 설치 파일·격리 설치본](desktop-01010-package-candidate-20261205.md)의 파일 해시도 일치했다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400** 그대로다. 216행 기능표의 집계는 구현 **182**, 부분 **16**, 미구현 **6**, 호스트 제공 **12**이며 제품 완성률이 아니다. Windows 등록 설치는 0.59.0이다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다.
