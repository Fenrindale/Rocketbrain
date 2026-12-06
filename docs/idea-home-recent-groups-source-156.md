# IntelliJ Home 최근 프로젝트 그룹: 소스 경로

2026-12-06. 기준은 [IntelliJ IDEA 2026.3의 프로젝트 열기·그룹 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html)의 Home 화면 흐름이다. 문서는 프로젝트 우클릭 → **New Project Group** → 이름 입력, 다른 프로젝트의 **Move to Group**, 그룹의 **All Projects in Group**, 그룹 이동·해제·최근 목록 제거를 설명한다.

Rocketbrain Java Home은 같은 위치의 최근 프로젝트 항목 우클릭과 그룹 머리글 메뉴에서 이 경로를 제공한다. 그룹 이름과 구성원은 프로필에 저장되며 검색은 프로젝트 이름·경로·그룹 이름을 반영한다. 그룹 전체 열기는 각 프로젝트에 새 창 열기 옵션을 전달한다. 취소는 최근 목록을 바꾸지 않고, 제거는 작업공간의 최근 목록에서 해당 항목을 지운다. 이동된 로컬 프로젝트를 다시 찾은 경우에는 그룹의 저장된 경로도 성공적으로 연 뒤 바꾼다.

`test/desktop-workbench.test.js`의 Home 집중 소스 시험 5건은 기본 최근 목록, 이동된 경로 복구, 그룹 저장·검색·전체 열기, 취소·해제·제거, 최근 목록 50건 이후와 그룹 구성원 100건 이후의 복원을 검사했다. 실제 IntelliJ 원본 화면과 Rocketbrain 설치본에서 같은 위치·입력·결과를 비교한 수락 건수는 **0건**이다. 따라서 P0-SCREEN-044 전체를 완료로 판정하지 않는다.

Window 메뉴의 다음·이전 프로젝트 창 키와 선택 목록은 [별도 소스 경로](idea-window-switch-source-157.md)로 연결했다. 원본과 설치본의 같은 입력 수락은 아직 없다.

Home의 SVG 사용자 지정 프로젝트 아이콘도 [별도 소스 경로](idea-home-project-icons-source-157.md)로 연결했다.

Window 메뉴의 열린 Java 프로젝트 직접 항목도 [창 전환 소스 경로](idea-window-switch-source-157.md)에 연결했다.

재시작 때 열린 프로젝트를 복원하는 설정은 [호스트 정책 경로](idea-startup-restore-source-157.md)에 연결했다. 이 설정은 Java와 DataGrip에 공통으로 적용되며 실제 설치본 재시작 결과는 미검증이다.

남은 경로: 원본과 설치본의 실제 메뉴 배치·팝업·결과 대조, Java와 DataGrip을 구분한 복원 정책의 호스트 경계.
