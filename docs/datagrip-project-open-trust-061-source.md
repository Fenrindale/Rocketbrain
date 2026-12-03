# DataGrip 프로젝트 열기와 신뢰: 0.61 소스 후보

2026-12-04. [DataGrip 프로젝트 안내](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html)는 New/Open/Recent 뒤 Attach·New Window·This Window을 선택하고, Settings > Appearance & Behavior > System Settings의 Open project in에서 Ask·New window·Current window 기본 동작을 지정한다. [프로젝트 보안 안내](https://www.jetbrains.com/help/datagrip/project-security.html)는 처음 여는 출처의 Trust Project·Preview in Safe Mode·Don't Open 선택과 신뢰 위치를 설명한다.

이 후보는 일반 New/Open/Recent의 별도 프로젝트 열기 전에 데스크톱 신뢰 대화창을 호출한다. Don't Open은 창 전환과 최근 프로젝트 기록을 취소한다. Safe Mode는 신뢰하지 않는 경로로 연다. Attach는 기존 프로젝트에 폴더를 붙이는 별도 명령으로 유지한다. Clone 화면에서 이미 선택·적용한 신뢰 상태는 새 대화창을 띄우지 않고 다시 읽어 확인한다. 실제 신뢰 상태가 요청과 다르면 열지 않고 Clone 기록을 되돌린다. 설정 창의 Appearance & Behavior > System Settings에 Open project in을 두고, 두 번째 이후 프로젝트에서 Ask·New window·Current window 정책을 적용한다.

소스 테스트는 일반 열기·최근 항목·취소·Safe Mode·설정의 창 선택·명시적 Attach·Clone 신뢰 재확인과 실제 Workbench 설정 화면 연결을 검사한다. 원본과 Rocketbrain 설치본에서 같은 입력·결과를 비교한 검사는 아직 없다. 선택 화면 전체의 동일 조건 수락은 **0/315**다.

남은 범위는 설치본의 정확한 대화창 위치·문구·키 입력, 신뢰 위치 관리 화면, Reopen projects on startup, Default project directory, DataGrip 프로젝트의 `.idea` 생성·설정 복원, 현재 프로젝트에 첨부할 때의 신뢰 동작이다. Source 후보는 DataGrip 프로젝트 열기 동등성 완료를 뜻하지 않는다.
