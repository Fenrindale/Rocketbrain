# 두 화면의 셸 배치 차이와 동일 조건 검사

2026-12-06. 사용자가 제공한 IntelliJ IDEA 화면 A와 Rocketbrain 화면 B를 구조·위치 기준으로 읽고, Rocketbrain 소스 `305e9b3e`와 대조했다. 두 이미지의 제품 버전과 촬영 시점은 화면에서 확정할 수 없다. **A는 Gradle 프로젝트가 열린 상태에서 별도 AI 화면을 띄웠고, B는 프로젝트 없이 Java Setup과 오른쪽 Outline을 연 상태**다. 따라서 같은 시작 상태의 설치본 쌍 관문을 통과했다고 해석하지 않는다.

원본 PNG에는 프로젝트 이름, 로컬 사용자 경로와 Java 엔진 경로가 보인다. 두 이미지는 이 저장소에 복사하거나 공개하지 않는다. 아래에는 좌표나 개인 식별 문자열 없이 구조만 남긴다. 색상·아이콘 모양은 판정 대상이 아니다.

| 우선 | 화면 A에서 보이는 위치·구성 | 화면 B에서 보이는 위치·구성 | 현재 소스 `305e9b3e`의 대응과 남은 검사 |
| --- | --- | --- | --- |
| P0 | 프로젝트 선택, 브랜치, 실행 구성이 한 상단 줄에 있고 검색·설정은 오른쪽에 있다. | 기본 메뉴가 위 줄, Java/Database와 Build·Run·Debug·Test·Java Setup이 그 아래 줄에 있다. | `desktop/workbench/rocketbrainTitlebar.ts`는 프로젝트·브랜치·실행 구성·모드·작업 버튼을 제목줄에 생성한다. `desktop/workbench/rocketbrainWorkbench.css`는 기본 `merge` 메뉴를 42px 제목줄과 결합하며 `above`도 허용한다. **B의 두 줄 차이가 현재 0.126 설치본에서도 남는지는 미확인**이다. 같은 프로젝트에서 각 위젯의 위치, 드롭다운, Run·Debug·Stop 활성 조건과 View 설정 변경 뒤 재배치를 비교한다. |
| P0 | 왼쪽의 좁은 도구창 버튼 줄 다음에 Project 창 하나가 열리고, 그 창의 헤더 바로 아래에 트리가 이어진다. | 화면 왼쪽 전체가 하나의 사이드바이며 Project 아래에 여러 분석·Java·인프라 패널이 세로로 쌓여 있다. | 현재 소스는 `.rb-workbench-tool-rail`을 Activity Bar에 넣고 `package.json`에서 Project, Java Tools, Maven, Gradle, Infrastructure를 별도 컨테이너로 선언한다. **소스 분리와 실제 기본 배치·클릭 결과는 별도 증거**다. Project 버튼 클릭→해당 창만 열림→닫힘→재열기와 패널 순서·스크롤을 검사한다. 기존 `P0-SCREEN-001`과 `IDEA-001`에 연결한다. |
| P0 | 오른쪽 가장자리에 도구창 버튼 줄이 있으며 Database 버튼이 보인다. 큰 Outline 창은 열려 있지 않다. | 오른쪽에 넓은 Outline 창이 열려 있고 바깥쪽 별도 버튼 줄은 보이지 않는다. | 현재 소스의 Java 오른쪽 버튼 줄에는 Maven·Gradle만 추가된다. `package.json`의 Database Explorer 뷰는 `rocketbrain.workspaceMode != intellij` 조건이라 **Java 모드에서 A의 Database 버튼·창 경로는 소스상 대응을 찾지 못했다**. Outline 열림은 시작 상태 차이일 수 있으므로 기본 상태, 오른쪽 버튼 클릭, 창 폭·복원, 모드 전환을 각각 검사한다. |
| P0 | Project 트리에 열린 프로젝트의 모듈·폴더·파일과 외부 라이브러리가 보인다. | Project 영역은 비어 있고 중앙은 Java Setup이다. | B에는 같은 프로젝트가 열려 있지 않다. 현재 소스의 첫 실행 Import Settings와 Java Setup 명령은 별도 흐름이며 이 이미지로 가져오기·엔진 시작 성공을 판정할 수 없다. 동일 공개 Gradle 프로젝트를 열고 동기화·JDT 준비 뒤 같은 Java 파일을 연 화면에서 트리, 편집기, Ctrl+클릭을 비교한다. `P0-SCREEN-001`, `P0-SCREEN-002`와 가져오기 원장에 연결한다. |
| P1 | 아래에는 얇은 상태 표시줄이 있고 프로젝트 가져오기 진행 상태가 표시된다. | 아래 상태 표시줄에 Project·Run·Debug·Problems·Terminal·Structure 진입점과 오프라인 DB 상태가 보인다. | 현재 소스는 도구창 버튼을 측면 레일에, 상태 위젯은 Status Bar 설정에 분리한다. B의 하단 진입점이 현재 설치본에서도 남아 있는지는 미확인이다. 같은 가져오기 단계와 모드에서 각 버튼의 위치, 클릭 대상, 상태 문구와 재열기 결과를 검사한다. |
| P1 | 중앙은 별도 AI 화면이다. | 중앙은 Java Setup이며 확장 알림과 OS 캡처 알림이 겹쳐 있다. | 두 중앙 내용과 알림은 제품 기본 셸의 동일 상태가 아니다. 비교할 때 플러그인 화면과 OS 알림을 닫고 같은 Java 파일을 열되, 첫 실행/엔진 설정·오류 알림은 별도 입력 흐름으로 기록한다. |

## 설치본 수락 순서

Windows 잠금 해제 **완료 통지 후**, 공개 `java-navigation-sample-001`의 두 사본을 원본 IntelliJ와 Rocketbrain 격리 후보에 각각 열고, 창 크기·확대율·언어·프로젝트 가져오기 완료 상태를 기록한다. 먼저 각 제품의 **기본 배치**를 남기고, 그다음 Project, 오른쪽 Database/Structure, 실행 구성과 View > Appearance를 같은 순서로 클릭한다. 기본 배치를 임의로 맞춘 결과와 사용자 조정 뒤 결과를 구분한다. 각 동작의 메뉴 진입·활성 상태·팝업 위치·취소·실행 결과·재시작 복원을 [Craft Anything CLI 동일 입력 절차](clean-room-cli-paired-observation.md)로 제품별 기록에 남긴다. 버전·PID·HWND를 고정하고 기업 프로젝트 화면은 캡처하지 않는다.

이 문서는 사용자가 준 **서로 다른 상태의 두 정지 화면**과 현재 소스의 차이를 정리한 것이다. 0.126 설치본의 실제 배치나 클릭 성공을 수락하지 않았다. 원본·설치본 동일 입력 수락은 여전히 **0건**이다.
