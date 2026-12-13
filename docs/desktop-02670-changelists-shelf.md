# Desktop 0.267.0 Version Control › Changelists, Shelf

두 모드 설정 창에 원본의 Version Control › Changelists와 Shelf 페이지를 넣었다. Shelf의 첫 상자는 Rocketbrain Git Shelf가 복원을 마친 선반을 목록에서 지울지 정한다. 나머지 줄은 기록된 표시로 비활성이다.

## 원본 기록

- Changelists
  - IntelliJ IDEA: `orig-idea/settings-vcs-changelists-0267.png`, `.json`. 빈 변경 목록 줄의 목록(Show options, Do nothing, Remove silently): `-inactive-list-0267.png`.
  - DataGrip: `orig-dg/settings-vcs-changelists-0267.png`, `.json`. 줄이 같다.
  - 위에서부터 자동 변경 목록 상자와 한 파일의 변경을 나눠 넣는 상자, Inactive Changelist 묶음(상자 둘과 빈 변경 목록 목록), Conflicts 묶음(충돌 강조 상자, 무시한 충돌 파일 목록, 그 아래 오른쪽 끝의 Clear)이 있다.
  - 자리(제목 띠 아래 기준): 첫 상자 55.5, 둘째 84.5, Inactive Changelist 133.5, 상자 162.5·191.5, 목록 226.5, Conflicts 280.5, 충돌 상자 309.5, 목록 이름 346.5, 목록 361–545, Clear 571(목록 오른쪽 끝보다 3px 바깥).
- Shelf
  - IntelliJ IDEA: `orig-idea/settings-vcs-shelf-0267.png`, `.json`. DataGrip: `orig-dg/settings-vcs-shelf-0267.png`, `.json`. 줄이 같다.
  - 적용한 파일을 선반에서 지우는 상자(꺼짐), 분산 버전 관리의 기준 내용을 함께 넣는 상자(켜짐)와 그 아래 주석, Change Shelves Location… 단추와 그 오른쪽의 현재 위치 글이 있다.
  - 자리: 첫 상자 55.5, 둘째 84.5, 단추 142, 위치 글 143.5.
- 페이지를 연 뒤 Escape로 닫았다. 목록은 눌러 열고 Escape로 닫았다.

## 바꾼 것

- 트리에서 두 모드 모두 Changelists는 Version Control 맨 앞, Shelf는 Directory Mappings 뒤 Git 앞에 있다.
- 새 설정 `rocketbrain.vcs.shelf.removeApplied`(기본 꺼짐). Shelf의 첫 상자가 이 값이다. 켜 두면 Git Shelf의 Review Restore Here가 선반 전체를 복원한 뒤 그 선반을 목록에서 지운다. 확인 창과 끝난 뒤 알림도 그렇게 말한다. 꺼 두면 전처럼 선반이 남는다.
- Rocketbrain의 선반은 폴더가 아니라 프로젝트 작업 공간 상태에 있다. 그래서 Change Shelves Location…은 비활성이고, 그 옆 글이 선반이 있는 곳을 Rocketbrain 문장으로 말한다.
- Changelists의 줄은 모두 비활성이다. Rocketbrain 변경 목록은 파일 단위이고 비활성 변경 목록이 없다.
- 설정 행에 `end`를 더했다. 단추를 줄 오른쪽 끝에 둔다.
- 주석은 Rocketbrain 문장이다.

## 시험

- `test/git-shelf-remove-applied.test.js`: 실제 Git 저장소에서 main의 두 덩어리를 선반에 넣고 release 작업 트리에서 Git Shelf 명령으로 복원한다. 설정이 꺼져 있으면 선반이 남고, 켜져 있으면 목록에서 사라진다. 확인 창 글과 알림도 본다.
- `test/desktop-workbench-vcs-shelf-changelists.test.js`: 두 모드의 Changelists 줄, 목록, Clear가 기록된 값으로 비활성이다. Shelf의 첫 상자는 Apply 전에는 쓰지 않고 Apply하면 `rocketbrain.vcs.shelf.removeApplied`에 쓴다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 두 페이지의 모든 줄, 목록 위아래 끝, Clear의 자리와 오른쪽 끝이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 두 페이지가 있다.
- 오프라인 시험 전체: 5,012개 중 4,670개 통과, 338개 건너뜀, 4개 실패. 둘은 전부터 있던 Project Space 관찰 시험이다. 나머지 둘은 `test/project-templates.test.js`의 템플릿 저장과 생성 취소 시험으로, 설치본 검사를 함께 돌리던 중에 실패했고 따로 다시 돌리자 9개 모두 통과했다.

## 설치본 결과

- CI 실행 49097111319, 산출물 16668884239. 설치 파일 SHA-256은 `b11a3a1fa630adce06a0bc9ef8974f6e0a97fa139fdb5facd8708d218ff40983`이다. 제품 0.267.0, 확장 0.305.126으로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s118. 5번째와 60번째 줄을 바꾼 80줄 파일이 있는 Git 저장소를 열었다.
- Ctrl+Alt+S로 설정을 열고 Version Control을 펼쳐 Changelists를 눌렀다.
  - 트리에서 Changelists가 Version Control 맨 앞, Shelf가 Directory Mappings 뒤 Git 앞에 있다.
  - 모든 줄이 원본 자리에서 1.5px 안이다(Inactive Changelist 133.5, Conflicts 281.1, 목록 이름 345.7). 무시한 충돌 파일 목록은 361.8–545.8, Clear는 570.3이고 목록 오른쪽 끝보다 3px 바깥에서 끝난다. 줄과 Clear는 비활성이다.
- Shelf 페이지: 첫 상자 55.5, 둘째 84.5, Change Shelves Location… 141.5, 위치 글 142.8. 둘째 상자와 단추는 비활성이다.
  - 첫 상자를 켜자 "1 pending changes"가 보였다. Apply하자 settings.json에 `rocketbrain.vcs.shelf.removeApplied: true`가 들어갔다.
- Search Everywhere의 Actions에서 Shelve Git Worktree Hunks를 실행했다. 저장소를 고르고 두 덩어리를 골라 이름을 "QA shelf"로 하고 Shelve Selected Hunks를 눌렀다. "Saved Git shelf QA shelf." 알림이 나왔고 작업 트리가 깨끗해졌다.
- Manage Git Shelf에서 QA shelf를 고르고 Review Restore Here를 눌렀다. 확인 창에 "The saved shelf is removed once Git has restored it."이 보였다. Restore Shelf를 누르자 "Restored QA shelf and removed it from Git Shelf." 알림이 나왔고 두 줄의 변경이 돌아왔다.
- Manage Git Shelf를 다시 열자 목록이 비어 있고 "No shelves saved for this Git repository"가 보였다.
- DataGrip 모드: 두 페이지가 같은 자리이고, 켜 둔 첫 상자가 켜진 채 보인다.

## 남은 차이

- 변경 목록 자동 생성, 한 파일 나눠 넣기, 비활성 변경 목록, 충돌 강조, 선반 기준 내용, 선반 위치 바꾸기는 동작이 없다.
- 복원이 일부만 되는 경우에는 선반을 지우지 않는다. 원본은 적용된 파일만 지운다.
- Version Control의 Commit, File Status Colors, Issue Navigation 페이지는 아직 없다.
