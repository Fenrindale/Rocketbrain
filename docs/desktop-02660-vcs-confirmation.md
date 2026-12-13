# Desktop 0.266.0 Version Control › Confirmation

두 모드 설정 창에 원본의 Version Control › Confirmation 페이지를 넣었다. Gutter 묶음의 위 두 상자가 편집기의 변경 줄 표시(`scm.diffDecorations`)에 들어간다. 나머지 줄은 기록된 표시로 비활성이다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-vcs-confirmation-0266.png`, `.json`.
- DataGrip: `orig-dg/settings-vcs-confirmation-0266.png`, `.json`. 줄은 같고 첫 상자 이름만 `Apply to files created outside DataGrip`이다.
- 세 목록: `orig-dg/settings-vcs-confirmation-created-list-0266.png`(Ask, Do not add, Add silently), `-deleted-list-0266.png`(Ask, Do not remove, Remove silently), `-patch-list-0266.png`(Ask, Do nothing, Show in Explorer). 목록을 눌러 열고 Escape로 닫았다.
- 위에서부터 묶음 셋과 그 사이 줄이 있다.
  - Confirmation: 파일을 만들 때와 지울 때의 목록, 만들 때 목록 옆의 IDE 밖 파일 상자, Show options before와 Update 상자, 커밋 버리기 확인 상자와 그 아래 주석.
  - Changes: 서버와 충돌 확인 상자와 60분 칸, 최근 바뀐 파일 강조 상자와 31일 칸과 두 줄 주석, 바뀐 파일이 든 폴더 강조 상자.
  - 묶음 밖: When patch is created 목록, 브랜치를 바꿀 때 작업 공간 되살리기 상자와 두 줄 주석, Limit history to 상자와 1000 칸.
  - Gutter: 바뀐 줄을 거터에 표시하는 상자, 그 아래 들여 쓴 스크롤 막대 표시 상자와 공백만 바뀐 줄 색 상자.
- 자리(제목 띠 아래 기준): Confirmation 55.5, 만들 때 90.5, 지울 때 130.5, Show options before 164.5, 커밋 버리기 193.5, Changes 265.5, 충돌 확인 299.5, 최근 바뀐 파일 339.5, 주석 375, 폴더 강조 412.5, When patch is created 467.5, 작업 공간 501.5, Limit history to 573.5, Gutter 628.5, 거터 657.5, 스크롤 막대 686.5, 공백 715.5.

## 바꾼 것

- 트리에서 두 모드 모두 Version Control 아래 Directory Mappings 앞에 있다.
- Gutter의 두 상자가 `scm.diffDecorations` 한 값을 나누어 쓴다. 둘 다 켜면 `all`, 거터만 켜면 `gutter`, 거터를 끄면 `none`이다. 스크롤 막대 상자는 거터 상자가 켜져 있을 때만 쓸 수 있고, 거터 상자가 꺼진 동안에는 켜면 되돌아갈 값을 보여 준다.
- 설정 행에 `pairValues`를 더했다. `toggleValues`가 있는 상자 뒤에 같은 설정의 두 번째 상자를 두는 값이다.
- 줄 아래 주석에 `width`를 주면 그 폭에서 줄을 바꾼다. 따로 선 주석도 `lift`로 올릴 수 있다.
- 나머지 줄은 Rocketbrain 동작이 없어 기록된 값으로 비활성이다. 주석은 Rocketbrain 문장이다.

## 시험

- `test/desktop-workbench-vcs-confirmation.test.js`
  - 두 모드의 묶음 이름, 세 목록, 비활성 줄의 기록된 값, 켜진 두 상자를 본다.
  - 스크롤 막대 상자를 끄고 Apply하면 `gutter`, 거터 상자를 끄면 `none`을 쓴다. Apply 전에는 쓰지 않는다.
  - 저장된 `none`과 `gutter`로 열면 상자가 그 값대로 보이고, 다시 켜면 `all`을 쓴다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 묶음 제목과 모든 줄의 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 오프라인 시험 전체: 5,006개 중 4,666개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 설치본 결과

- CI 실행 49093569017, 산출물 16667683735. 설치 파일 SHA-256은 `d583d4b2d07c62b0608ce012c23dadc3e80cdab275ad46aa75a9ee99bd130628`이다. 제품 0.266.0, 확장 0.305.125로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s117. 10번째와 90번째 줄을 바꾼 120줄 파일이 있는 Git 저장소를 열고 그 파일을 열었다. 거터에 바뀐 줄 표시가 있고, 스크롤 막대에 #6ab890 표시 두 개(12줄)가 있다.
- Ctrl+Alt+S로 설정을 열고 Version Control을 펼쳐 Confirmation을 눌렀다.
  - 묶음 제목과 모든 줄이 원본 자리에서 1.5px 안이다(Confirmation 55.5, Changes 265.5, Gutter 629.3, 거터 상자 658.3, 스크롤 막대 상자 687.3).
  - 스크롤 막대 상자를 끄자 "1 pending changes"가 보였다. Apply하자 settings.json에 `scm.diffDecorations: "gutter"`가 들어갔다. 편집기의 거터 표시는 남고 스크롤 막대의 #6ab890 표시는 없어졌다.
  - 다시 열어 거터 상자를 끄자 스크롤 막대 상자가 꺼진 채 비활성이 됐다. Apply하자 `"none"`이 들어가고 거터와 스크롤 막대 표시가 모두 없어졌다.
  - 거터 상자를 다시 켜자 두 상자가 모두 켜졌다. Apply하자 `"all"`이 들어가고 두 표시가 돌아왔다.
- DataGrip 모드: 같은 자리이고 첫 묶음의 상자는 "Apply to files created outside DataGrip"이다.

## 남은 차이

- 파일을 만들거나 지울 때 Git에 더하기, Update 옵션, 커밋 버리기 확인, 서버 충돌 확인, 최근 바뀐 파일과 폴더 강조, 패치 만들기, 작업 공간 되살리기, 기록 줄 수, 공백만 바뀐 줄 색은 동작이 없다.
- Version Control의 Changelists, Commit, File Status Colors, Issue Navigation, Shelf 페이지는 아직 없다.
