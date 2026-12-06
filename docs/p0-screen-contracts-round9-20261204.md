# P0 화면 계약 9: Java 선언 이동

2026-12-04. `IDEA-WF-DECLARATION-NAVIGATION-001`을 독립 선택 화면 계약으로 연결한다. [IntelliJ IDEA 2026.3 소스 탐색](https://www.jetbrains.com/help/idea/2026.3/navigating-through-the-source-code.html)은 사용처에서 `Ctrl+B`로 선언에 이동하고 `Ctrl+Alt+Left`로 돌아가는 경로를 설명한다. [공식 Windows 참고 카드](https://resources.jetbrains.com/storage/products/intellij-idea/docs/IntelliJIDEA_ReferenceCard.pdf)는 `Ctrl+Click`을 Go to Declaration 입력으로 제시한다. 기존 [원본 단일 메서드 관찰](idea-ctrl-click-observation-20261202.md)에서는 Ctrl+호버 링크와 작은 선언 미리보기, Ctrl+클릭 이동, 뒤로 가기만 확인했다. 여러 대상·라이브러리·실패 상태와 원본의 모든 화면 분기는 관찰하지 않았다. 사용자가 신고한 등록 Rocketbrain 설치본의 전면 실패도 미해결이다. 아래 일곱 관문은 동일 조건 대조를 위한 요구사항이며 원본·Rocketbrain 설치본의 관문별 수락은 **0/7**이다.

## 1. IntelliJ IDEA Java 선언 이동 링크와 후보 팝업

`IDEA-015`·`IDEA-071`과 관련된 Java 편집기 흐름이다. [공식 소스 탐색](https://www.jetbrains.com/help/idea/2026.3/navigating-through-the-source-code.html)과 [Windows 키맵](https://www.jetbrains.com/help/idea/2026.3/mastering-keyboard-shortcuts.html)은 Ctrl+B·뒤로 가기의 기준이다. 이 계약은 [원본 제한 관찰](idea-ctrl-click-observation-20261202.md), [등록 설치본 소스 조사](java-ctrl-click-source-audit-20261204.md), `src/java/startup.js`, `desktop/patch-workbench.cjs`를 각각 다른 증거 수준으로 둔다. 실제 사용자 프로필의 실패 원인은 같은 프로젝트·프로필에서 입력과 정의 공급자 결과를 함께 볼 때까지 확정하지 않는다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 같은 Java 호출·필드·타입 사용처에서 Ctrl+호버→클릭, Ctrl+B, Navigate > Declaration or Usages를 각각 실행해 편집기 위치·키 입력·포인터 대상이 같은 기호인지 기록한다. SQL 편집기와 Project 트리의 Ctrl+B는 별도 문맥으로 구분한다. |
| 활성 조건 | 작업공간 신뢰, Java/Database 모드, 프로젝트 JDK·Java 엔진 시작 전/분석 중/준비 후, 현재 파일·다른 모듈·라이브러리 소스, 단일/복수/해결 불가 대상을 나눠 링크·명령 활성과 정의 응답을 기록한다. `editor.multiCursorModifier` 유효값도 같은 프로필에서 읽는다. |
| 화면/팝업 | Ctrl+호버 밑줄·포인터·선언 미리보기의 기준 좌표, 단일 선언의 편집기 탭·캐럿, 복수 대상의 목록/선택기 유무·위치·순서·초점, 대상 소스가 없을 때 표시를 원본과 설치본에서 각각 캡처한다. 복수 대상 목록의 원본 형태는 아직 미관찰이다. |
| 입력·취소 | Ctrl 유지·해제·클릭과 Ctrl+B를 같은 기호에서 반복한다. 복수 대상이 있으면 방향키·Enter·Escape와 바깥 클릭을 시험해 원래 탭·커서 보존을 확인한다. 이동 뒤 Ctrl+Alt+Left로 호출 위치에 돌아오고 열린 선언 탭의 유지 여부를 기록한다. |
| 오류 | Java 엔진 미준비·프로젝트 모델 실패·해결 불가 기호·삭제된 선언에서 대기·진단·재시도·무반응의 실제 표시와 입력 후 경과시간을 측정한다. 실패 시 원래 파일·편집 내용·커서가 손상되지 않았는지 확인한다. |
| 성공 | 소유 시험 프로젝트의 정확한 호출 오버로드에서 선언의 파일·줄·기호, 프로젝트 모듈·JDK 소스의 대상, Ctrl+B와 Ctrl+클릭 결과 및 뒤로 가기를 별도 검증한다. 한 호출 성공을 전체 Java 참조의 성공으로 세지 않는다. |
| 재시작 | 같은 프로젝트·프로필 재시작 뒤 첫 Ctrl+호버/클릭, 엔진 준비 뒤 재입력, 파일 수정·재분석 뒤 대상 갱신과 탐색 기록의 복원 범위를 비교한다. 등록 사용자 설치본과 새 격리 후보를 혼동하지 않는다. |

원본과 Rocketbrain의 실제 창 입력은 Windows 잠금 해제 통보 뒤 Craft Anything CLI의 클린룸 관찰로 재개한다. 화면 계약 채택은 구현 완료나 설치본 동등성 판정이 아니다.
