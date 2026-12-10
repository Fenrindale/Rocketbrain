# Desktop 0.172.0 원본 키 연결과 도구 창 머리글

0.172.0은 원본 키맵 기록에 있지만 Rocketbrain에서 아무 일도 하지 않던 키 가운데, Code OSS에 같은 동작이 있는 키를 그 동작에 잇는다. 0.171.0 설치본에서 찾은 도구 창 결함도 고친다.

## 기준

원본 키맵 기록(research/captures/original-keymap-20261210)과 Rocketbrain 키맵을 모드별로 맞대어 본다(research/original-observer/keymap-mode-coverage.cjs). 키 하나에 Rocketbrain 명령이 하나라도 닿으면 닿은 키로 센다.

| | 0.171.0 | 0.172.0 |
| --- | --- | --- |
| IntelliJ IDEA 키 393개 중 명령에 닿는 키 | 278 | 309 |
| DataGrip 키 390개 중 명령에 닿는 키 | 274 | 303 |

결과 표 웹뷰 안에서 처리하는 키(Ctrl+Alt+N, Ctrl+Alt+D, Shift+Space 등)는 이 수에 들어가지 않는다.

## 새로 닿는 키

| 키 | 원본 동작 | Rocketbrain |
| --- | --- | --- |
| Ctrl+NumPad * 1–5 | Expand to Level 1–5 | 캐럿이 있는 접기 영역을 모두 접은 뒤 그 단계까지 편다 |
| Ctrl+Shift+NumPad * 1–5 | Expand All to Level 1–5 | 파일 전체를 편 뒤 그 아래 단계를 접는다 |
| Alt+Shift+\ | Call Inline Completion | 인라인 제안을 부른다 |
| Alt+] / Alt+[ | Next / Previous Inline Proposal | 인라인 제안이 보일 때 다음·이전 제안 |
| Alt+Shift+] / Alt+Shift+[ | Next / Previous Emmet Edit Point | Emmet 편집 지점 이동 |
| Ctrl+J (IntelliJ) | Insert Live Template… | 스니펫 넣기. DataGrip은 전부터 같았다 |
| Ctrl+Shift+` | Branches… | Git 브랜치 선택 |
| Ctrl+Alt+E (찾기 막대) | Search In Selection | 찾기 막대에서 선택 영역 안 찾기를 켜고 끈다 |
| Ctrl+Shift+F4 (터미널) | Close Active Tab | 터미널 탭을 닫는다 |
| Alt+Shift+R (IntelliJ) | Rerun Tests | 마지막 테스트 실행을 다시 한다 |
| Ctrl+Shift+P (IntelliJ Java 편집기) | Type Info | 캐럿 위치의 형식 정보를 보인다 |
| Ctrl+Alt+] / Ctrl+Alt+[ (DataGrip) | Next / Previous Project Window | 다음·이전 DataGrip 프로젝트 창. IntelliJ 모드에서는 IntelliJ 창끼리만 오간다 |

## 그 밖에 바뀐 점

- 결과 표에서 Ctrl+Alt+Shift+M은 원본처럼 선택한 칸을 Value Editor로 연다.
- Structure, Problems, Version Control, Maven 등 도구 창 메뉴의 Speed Search가 그 도구 창에 초점을 준 뒤 트리 찾기 상자를 연다. 0.171.0까지는 Project 창에서만 동작했다.

## 0.171.0 설치본에서 찾은 결함 수정

| 자리 | 0.171.0 | 0.172.0 |
| --- | --- | --- |
| 오른쪽 도구 창 막대 | 창 오른쪽 끝 42px을 덮어, 오른쪽에 열린 도구 창의 Options 단추와 내용 끝이 가려졌다. 오른쪽 도구 창을 닫으면 편집기 끝이 가려졌다 | 막대 옆의 도구 창이나 편집기는 막대 앞까지만 그린다 |
| 오른쪽·아래쪽 도구 창 머리글 | Code OSS의 탭 줄(Database Explorer, Maven, Gradle, Outline / Problems, Output, Terminal)이 보였다 | 원본처럼 열린 도구 창 이름만 보인다. 다른 도구 창은 도구 창 막대 단추로 연다 |
| DataGrip Files 머리글 빈 곳 오른쪽 클릭 | Code OSS 메뉴(Activity Bar Position, Move Secondary Side Bar Left 등) | 원본 기록의 머리글 메뉴 |
| Window > Layouts > Default | Restore Default Layout의 Shift+F12가 보였다 | 원본처럼 키가 없다 |

## 남은 차이

- Rocketbrain에 없는 기능의 키: AI Assistant, UML·다이어그램, 이미지 편집기, Kotlin 변환, XPath, 코드 리뷰, 커버리지 등.
- 창을 먼저 만들어야 하는 키: Ctrl+Alt+F12(파일 경로 팝업), Ctrl+Alt+Shift+L(Reformat File 창), Ctrl+Shift+S(DataGrip Copy 창).
- Ctrl+Shift+O(Sync Changes): Rocketbrain의 Maven·Gradle 다시 불러오기는 빌드 설정이 실행될 수 있어 먼저 확인 창을 띄운다. 원본은 바로 다시 불러온다.
- Ctrl+NumPad * 계열의 차이: Expand All to Level은 캐럿이 들어 있는 영역을 접지 않는다(Code OSS 동작).
- 결과 표의 Clone Column, Clear Sorting, Delete Selected Columns.
- 도구 창 막대 단추: 원본 IntelliJ IDEA는 이 프로젝트에서 왼쪽 위 Project, Structure, 왼쪽 아래 Services, Terminal, Problems, Version Control, 오른쪽 Notifications, Maven을 보인다. Rocketbrain은 Build, Run, Find, Documentation, Git Log, Database Explorer, Gradle을 늘 보이고 Services, Notifications 단추가 없다.

## 설치본 결과

설치본에서 확인한 뒤 적는다.
