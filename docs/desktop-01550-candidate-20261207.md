# Desktop 0.155.0 격리 설치 후보

2026-12-07. IntelliJ IDEA Home의 `File` 메뉴를 프로젝트가 열린 화면과 별도로 구성했다. 관찰된 원본 순서에서 기존 명령으로 연결할 수 있는 14개 항목을 Home에 배치하고, 프로젝트·DataGrip 메뉴는 각자의 기존 경로를 유지했다. Home 상단에서는 `Navigate`를 표시하고 `VCS`를 숨긴다. `View`의 Main Menu 편집에는 `Home › File` 섹션을 추가해 Home 항목 숨김·순서 변경을 저장하도록 했다. 원본의 `최근 프로젝트` 하위 목록과 일부 `File` 항목은 아직 같은 UI·동작으로 구현되지 않았다. [원본·설치본 대조와 수락 기준](idea-home-file-menu-acceptance-20261207.md)에 남은 항목을 적었다.

빈 Java Home에서는 Java 엔진 상태와 Problems 개수를 기본 화면에서 숨긴다. 프로젝트 또는 Java 파일을 열면 Java 상태를 다시 표시한다. Home에서 `View > Appearance > Status Bar Widgets`로 Problems를 직접 켜거나 끄면 그 선택을 저장하며 프로젝트 화면의 기본 Problems 표시 설정은 바꾸지 않는다. 이 Home 표시 변경의 실제 설치본 화면 입력은 아직 검증하지 않았다.

Workbench와 Java Home 상태 시험 **401/401 통과**, 확장 빌드 통과. 0.305.0 VSIX는 41개 파일·내용·ZIP CRC 검사를 통과했고 SHA-256은 `dcfc5784523a4d741fceae44607d2cb0691eb1c981ed1c6b1fef888f62e75525`다. 0.155.0 설치 파일 SHA-256은 `89118f9bdb7e94cc8401b3b3f6d01a5c258224a5fdb6244d1d69132ec430f9b2`다. 새 격리 폴더의 표식, Desktop 0.155.0·내장 확장 0.305.0, Workbench SHA-256 `fd66eeaff34e775574aada8b86e7b13f0ac5684dbe4bb95806405718957185db`와 패키지 기록 일치, 설치본 확장 번들의 소스 빌드 일치를 확인했다. 첫 설치 시 기존 0.154.2 시험 앱이 실행 중이어서 설치기가 코드 1로 종료됐고, 해당 시험 앱을 정상 종료한 뒤 재시도는 통과했다. 일반 설치 등록은 바뀌지 않았다.

0.155.0 설치본의 1456×908 Home을 직접 캡처하자 하단 Java 상태·Problems 숫자는 보이지 않았다. 햄버거를 직접 눌렀을 때 `File` 메뉴는 열렸지만 최근 프로젝트의 실제 경로가 `Recent Projects` 항목 위에 여러 줄로 삽입됐다. Code OSS 기본 메뉴가 `workbench.action.openRecent` 앞에 최근 경로를 주입하는 경로를 확인했으며 이 설치본의 Home File 메뉴 구성은 실패로 판정한다. 비공개 입력·화면·Craft Anything CLI 기록은 `rb-01550-home-file`이다. Navigate/VCS는 펼친 메뉴줄에서 `Navigate`가 없고 `VCS`도 없었다. View 사용자 설정과 하위 명령은 누르지 않았다. 후속 0.155.1 소스는 최근 항목을 별도 Home 하위 메뉴로 옮겼다. 원본과 설치본의 동일 조건 P0 화면 관문 수락은 **0/322**이며 이 후보는 공개 릴리스가 아니다.
