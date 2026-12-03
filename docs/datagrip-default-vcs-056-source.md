# DataGrip 가상 default의 VCS Operations: 0.56 소스 후보

DataGrip 2026.3의 [첫 실행](https://www.jetbrains.com/help/datagrip/run-for-the-first-time.html), [프로젝트 관리](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html), [빠른 시작](https://www.jetbrains.com/help/datagrip/quick-start-guide.html) 문서는 첫 실행 뒤 `default`와 Database Explorer를 보여주고 File > New Project 또는 Open으로 실제 프로젝트를 만들거나 열 수 있다고 설명한다. [버전 관리 설정](https://www.jetbrains.com/help/datagrip/enabling-version-control.html)은 Alt+Backtick의 VCS Operations와 프로젝트 폴더 매핑을 안내한다. 문서만으로 `default`의 실제 디스크 폴더 수명은 확인할 수 없다.

Rocketbrain 0.55의 `default`는 폴더 없는 가상 상태다. 이 상태에서 DataGrip Alt+Backtick을 누르면 VCS Operations 팝업에 실제 프로젝트 폴더가 없다고 표시하고 **New Project…**와 **Open Project…**로 이동한다. **Enable Version Control Integration…**은 비활성화한다. Git 초기화, Commit, Directory Mappings는 이 상태에서 실행하지 않는다. 이미 폴더가 열린 DataGrip/Java의 VCS 팝업 경로는 그대로다. Java의 폴더 없는 창에서는 키와 팝업을 열지 않는다. 프로젝트 생성·열기는 각각 기존 확인 절차를 가진 명령을 호출하며, 팝업 자체는 경로에 파일을 쓰지 않는다.

소스 검증: Workbench·키맵 합성 검사 **174건 통과**와 확장 빌드 통과. 새 회귀는 DataGrip 첫 실행 미완료, 가상 `default`의 폴더 부재 안내, 비활성 Enable, 잘못된 Git 저장소 컨텍스트의 무시, New/Open 연결, Java 빈 창 차단, 팝업을 연 뒤 프로젝트 폴더가 닫힌 경우의 VCS 활성화 차단을 검사한다. 원본 DataGrip 실제 `default` 폴더·팝업 동작과 Rocketbrain 설치본 키 입력은 Windows 잠금 해제 알림 뒤 대조해야 한다. 따라서 원본 동등성이나 파일 기반 기본 프로젝트의 완료로 표시하지 않으며 선택 화면 45개·315관문의 설치본 완료는 **0/315** 그대로다.
