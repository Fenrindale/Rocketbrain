# 최근 프로젝트 경로 복구 소스 범위

2026-12-05. IntelliJ IDEA 2026.3의 [공식 프로젝트 열기 설명](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html)은 Home과 `File > Recent Projects`를 진입점으로 제시하고, 프로젝트를 새 창·현재 창·매번 묻기로 여는 설정을 설명한다. 경로가 사라진 최근 항목의 실제 대화창과 기록 변경 결과는 이번 조사에서 원본 앱으로 관찰하지 않았다.

Rocketbrain Java Home의 **로컬 폴더** 최근 항목을 누르면 기존 Java 열기·신뢰·가져오기 경로로 들어간다. 선택한 폴더 자체가 없으면 다른 열기 오류와 구분한 뒤 `Locate Recent Project` 폴더 선택창을 연다. 취소·열기 실패·가져오기 검토 대기는 기존 최근 기록을 보존한다. 새 폴더가 실제로 열리거나 가져오기가 끝나면 같은 표시 이름으로 최근 기록에 추가하고 오래된 경로를 제거한다. 원격 프로젝트와 `.code-workspace` 최근 항목은 기존 경로를 사용한다. 임의 명령을 실행하는 경로는 없다.

`src/java/project-import.test.js` **91/91**, `test/desktop-workbench.test.js` **284/284**가 통과했다. 원본 IntelliJ·Rocketbrain 설치본의 같은 입력 수락은 **0건**이다. `P0-SCREEN-044`의 프로젝트 그룹, Window 전환, Ask/New/Current 선택, 재시작 정책과 원본의 경로 누락 화면은 남아 있다.
