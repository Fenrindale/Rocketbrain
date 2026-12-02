# IntelliJ IDEA UI Reference 본문 감사 (2026-12-02)

공식 2026.3 UI Reference 283개 본문을 확인했다. 이전 캐시 8개, 이번 다운로드 275개이며 실패 0개다. 제목마다 독립 기능을 만들지 않고 설정·도구창·대화창의 실제 작업 흐름과 기존 요구를 연결했다. 원본 설치본 조작과 Rocketbrain 동등성 검증은 이 배치에서 모두 0건이다. 페이지별 공식 URL, 본문 해시, 판정은 [JSON 원장](idea-ui-reference-body-review-20261202.json)에 있다.

## 분류

| 판정 | 문서 수 |
| --- | ---: |
| existing-gap-detail | 50 |
| existing-workflow-detail | 202 |
| product-or-plugin-condition | 16 |
| reference-index-or-obsolete | 9 |
| new-independent-proposal | 6 |

## 신규 독립 작업 후보

### IDEA-UIREF-PROPOSAL-01 · 클래스·파일·패키지·디렉터리 Copy 리팩터링

우선순위 P1; 기존 IDEA-014, IDEA-028와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/copy-dialog.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- Project/Editor의 Refactor | Copy 진입과 취소
- 새 이름, 대상 디렉터리·패키지·소스 루트 선택 및 경로 생성
- Open in editor와 대상 충돌·생성 결과 확인

### IDEA-UIREF-PROPOSAL-02 · 열린 파일의 외부 변경과 미저장 편집 충돌 해결

우선순위 P0; 기존 IDEA-013, IDEA-OFFICIAL-GAP-109와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/file-cache-conflict.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- 미저장 편집 중 외부 프로세스로 같은 파일 변경 시 충돌 대화창 표시
- Load FS Changes와 Keep Memory Changes의 서로 다른 파일·편집기 결과
- Show Difference에서 좌우 버전 비교·병합·취소 뒤 저장 결과 확인

### IDEA-UIREF-PROPOSAL-03 · IDE HTTP/SOCKS 프록시 설정과 연결 검사

우선순위 P1; 기존 IDEA-112, IDEA-GAP-GHE-IMPORT-001와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/settings-http-proxy.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- Settings | HTTP Proxy에서 No proxy/Auto-detect/PAC/Manual HTTP·SOCKS 전환
- 인증·예외 호스트·Remember와 Clear Passwords 상태 확인
- Check Connection 성공·실패·취소 확인; Git CLI 경로에 동일 설정이 적용된다고 가정하지 않음

### IDEA-UIREF-PROPOSAL-04 · Swing GUI Designer 폼 설정과 생성 산출물

우선순위 P2; 기존 IDEA-014, IDEA-120와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/gui-designer.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- Swing GUI form 생성·열기와 레이아웃 매니저 선택
- 바이너리 클래스/Java 소스 생성 방식 전환 및 빌드 결과 확인
- Gradle 위임 시 Java 소스 생성 제한과 재열기 결과 확인

### IDEA-UIREF-PROPOSAL-05 · 버전 관리·DB 인증 정보 저장 방식 선택

우선순위 P1; 기존 IDEA-090, IDEA-105, IDEA-112와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/reference-ide-settings-password-safe.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- Settings | Passwords에서 Windows에서 사용 가능한 KeePass/저장 안 함 선택
- 재시작 후 보호 리소스 재접속 시 기억·재입력 결과
- 자격 증명 갱신은 선택한 외부 저장소에서 수행되는 범위 표시; 비밀값 노출 없음

### IDEA-UIREF-PROPOSAL-06 · 프로젝트 열기 때 Run/Debug 구성 자동 시작

우선순위 P1; 기존 IDEA-073, IDEA-074와 관련된다. [공식 본문](https://www.jetbrains.com/help/idea/2026.3/settings-tools-startup-tasks.html.md)을 근거로 제안하며 원본 UI 클릭은 미관찰이다.

- Settings | Tools | Startup Tasks에서 기존 구성 추가·편집·제거
- 프로젝트 재열기 때 해당 실행 구성이 자동 시작되는지 확인
- Shared 선택과 공유 가능 구성 제한·저장 범위 확인

## 기존 요구와 제품 조건

- [Server Certificates](https://www.jetbrains.com/help/idea/2026.3/settings-tools-server-certificates.html.md)(#989)는 기존 후보 `IDEA-OFFICIAL-GAP-121`의 설정 화면 근거다. 공식 본문은 IDE/JDK 신뢰 저장소와 Git CLI 인증서 구성을 구분하므로 GitHub Enterprise Clone 오류를 이 화면으로 설명하지 않는다.
- [External Tools](https://www.jetbrains.com/help/idea/2026.3/settings-tools-external-tools.html.md), [TODO](https://www.jetbrains.com/help/idea/2026.3/todo-tool-window.html.md), [Quick Lists](https://www.jetbrains.com/help/idea/2026.3/settings-quick-lists.html.md), [Documentation](https://www.jetbrains.com/help/idea/2026.3/documentation-tool-window.html.md), [File Watchers](https://www.jetbrains.com/help/idea/2026.3/settings-tools-file-watchers.html.md)는 이미 별도 gap/candidate에 있는 작업이다. 이 배치는 설정·결과 UI만 보강한다.
- CDI(#770), Java Enterprise(#886), Web(#1030) 도구창 문서는 현재 다른 도구창으로 교체된 내용을 설명한다. Settings Repository(#992)는 deprecated이며 기본 번들에 없다. PSI Viewer(#939)는 플러그인 모듈 또는 내부 모드 조건이다. PHP Move Namespace(#923), Java Applet(#964), Jetty(#972), WebLogic(#982), WebSphere(#983), XPath Viewer(#1033)는 각각 플러그인 조건을 검증해야 한다.
- Database/SQL 설정 문서는 IDEA-105와 연결하되 DataGrip 기능표의 개별 DBMS·쿼리·그리드 검증을 대신하지 않는다. Data Sharing(#811)은 JetBrains 제품·구독·EAP 조건이 있는 설정이다.

다음 검증은 각 신규 후보의 메뉴 진입, 상태별 대화창, 취소·오류·성공 결과와 재시작 보존을 원본 설치본과 Rocketbrain 설치본에서 별도로 눌러 비교하는 것이다.
