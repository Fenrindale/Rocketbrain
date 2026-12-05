# Desktop 0.120.0 소스 상태

2026-12-05. 내장 확장 0.271.0. DataGrip Settings의 `Database > Query Execution > Output and Results`에 **Show internal sessions in Services tool window**를 연결했다. 이 옵션을 끄면 별도 introspection 및 내부 admin 세션을 Services에서 숨기고, 공유 클라이언트의 `default` 세션은 유지한다. Apply는 트리를 새로고침하며 Cancel은 저장 값을 바꾸지 않는다. 이 기본값은 [공식 Sessions 설명](https://www.jetbrains.com/help/datagrip/managing-connection-sessions.html)의 활성화 절차에서 추론했다. 원본 설치본의 실제 기본값과 위치를 같은 조건으로 비교하지 않았다. [세션 범위](datagrip-session-control-source-120.md)

Enterprise Clone이 Gradle 모델을 부분적으로 가져왔을 때 중앙 창에서 완전한 Java 가져오기처럼 알리던 오류를 수정했다. 인계에는 `partial` 표시만 전달하고 비공개 프로젝트 경로·진단 값은 담지 않는다. 기존 권한 있는 Enterprise 작업 사본의 헤드리스 연결 시험 1/1과 Clone·Java 가져오기·화면 시험이 통과했다. 네트워크 복제부터 설치본 Java 탐색까지의 사용자 실패는 아직 재현되지 않았다. [Clone 범위](enterprise-clone-partial-import-notice-source-20261205.md)

`IDEA-003`·`IDEA-008`의 팝업·도구창 미완료 계약을 216행 기능표에 명시했다. 과거 키맵 `windowsVerified` 400건은 당시 설치 기록이며 원본·현재 설치본 같은 입력 검증이 아니다. 소스 감사의 현행 명령 경로 3건을 바로잡아 400개 선택 키의 소스 경로 감사를 통과시켰다. 이 검사는 실제 키 입력, 팝업 결과나 키 우선순위를 증명하지 않는다.

통합 Workbench·Services·세션 시험 336/336과 변경 병합 후 Clone·가져오기·Services 집중 시험 83/83, 빌드와 VSIX 41개 파일 검사가 통과했다. [Maven 로컬 저장소 선택 실험](idea-maven-import-contract-120.md)은 별도 브랜치에만 보존했다. 실제 JDT 1.63.0 통합 시도에서 초기화 이후 프로젝트 목록이 0개로 남아 저장소 사용 여부를 확인하지 못했기 때문에 이번 후보에 포함하지 않았다.

216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제한된 소스 구현 상태다. 원본·Rocketbrain 동일 입력 수락은 선택 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**, 별도 제안 팝업 **0/14**다. 사용자의 Windows 잠금 해제 완료 알림 전이므로 이번 후보에서 원본·설치본 화면 입력은 없다.
