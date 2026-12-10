# Desktop 0.170.0 메뉴 단축키와 도구 창 행

0.170.0은 메뉴에 보이는 단축키를 원본 기록에 맞추고, 0.169.0에서 비활성으로 남겨 둔 도구 창 메뉴 행 일부에 동작을 붙인다.

## 바뀐 점

| 자리 | 0.169.0 | 0.170.0 |
| --- | --- | --- |
| 메인 메뉴와 오른쪽 클릭 메뉴의 단축키 | Code OSS가 고른 키. 접기 행은 Ctrl+=, Paste from History…는 Ctrl+Shift+Insert처럼 보였다 | 원본이 보여 주는 키. 비활성 행도 원본의 키를 보여 준다 |
| 접기의 Collapse와 Fold Code Block | 같은 동작이라 같은 키가 보였다 | 각각 원본의 키(Ctrl+NumPad -, Ctrl+Shift+Period)를 보여 준다 |
| 도구 창 머리글과 Options | 단축키가 없었다 | Select Next Tab Alt+Right, Speed Search Ctrl+F, Hide Shift+Escape 등 원본의 키 |
| Project 창 Select Next Tab, Select Previous Tab, Show List of Views | 비활성 | Project 창의 다음 보기, 이전 보기, 보기 목록을 연다 |
| 도구 창 단추 Show Tool Window Names | 비활성 | 도구 창 막대에 이름을 보이거나 숨긴다. 체크 상태를 보여 준다 |
| Resize > Maximize Tool Window | 비활성 | 아래쪽과 오른쪽 도구 창은 최대화한다. 왼쪽은 Code OSS에 동작이 없어 비활성이다 |
| Project 창 Behavior, Appearance, Sort By | Rocketbrain 행만 있었다 | 원본의 행 순서와 구분선. 없는 행은 비활성으로 보인다 |
| 거터 메뉴 | Database 모드에서 Code OSS의 중단점 추가 행 네 개가 위에 붙었다 | 두 원본처럼 중단점 추가 행이 없다. 거터를 누르면 중단점은 그대로 생긴다 |

단축키는 보이는 글자만 바꾼다. 키를 누르면 일어나는 일은 키맵이 정하고, 이 버전에서 키맵은 바뀌지 않았다. 원본의 키가 Rocketbrain 키맵에서 다른 동작에 묶인 행은 [남은 차이](#남은-차이)에 적었다.

Behavior, Appearance, Sort By의 원본 기록은 Project 보기에서 한 것이다. Packages 같은 다른 보기에서 Rocketbrain이 더 보여 주는 행은 앞 행 뒤에 그대로 남긴다.

원본에 있고 Rocketbrain에 동작이 없어 비활성인 Project 창 행:

- Behavior: Open Directories with Single Click
- Appearance: Visibility Icons, Flatten Modules, Customize Tree Views…
- Sort By: 없음

## 남은 차이

- 실행 행 이름. 원본은 Run 'observe.sql'처럼 파일 이름을 넣는다.
- Database Explorer 머리글과 Options의 Speed Search, Remove from Sidebar, Help, Autoscroll from Editor, Show Query Console Toolbar는 아직 비활성이다.
- 다른 도구 창의 머리글과 Options 메뉴는 아직 기록하지 않았다.
- 메뉴에 원본의 키가 보여도 Rocketbrain 키맵에서 그 키가 다른 동작에 묶인 행이 있다. 예: Database 모드 데이터 소스 Properties(Ctrl+Alt+Shift+S), New > Query Console(Ctrl+Shift+Q).

## 설치본 결과

CI run 48546998987(커밋 4a1a84aa)의 설치 파일을 격리 폴더에 설치해 확인했다. 제품 0.170.0, 확장 0.305.29, CLI 1.143.1. 설치 파일 SHA-256은 6b1093ad8d2f101dfa8461495acee7de68e81d7209ee0c13a51012939b1aa2e5.

원본 기록과 같은 대상을 숨은 데스크톱에서 오른쪽 클릭해 읽었다. 메뉴 행은 열기만 하고 누르지 않았다.

| 비교 | 0.169.0 | 0.170.0 |
| --- | --- | --- |
| 도구 창·거터 메뉴, Java (원본 IntelliJ IDEA) | 메뉴 13/19, 행 101/123 | 메뉴 19/19, 행 123/123 |
| 도구 창·거터 메뉴, Database (원본 DataGrip) | 메뉴 10/11, 행 53/59 | 메뉴 11/11, 행 59/59 |
| 도구 창 메뉴 단축키, Java | 2/18 | 16/18 |
| 오른쪽 클릭 메뉴 단축키, Java | 31/110 | 88/108 |
| 오른쪽 클릭 메뉴 단축키, Database | 25/95 | 73/95 |
| 메인 메뉴 단축키, Java 편집기 | 111/201 (0.168.0) | 161/201 |

- Database 모드 거터 메뉴에 중단점 추가 행이 없다. 두 원본과 같다.
- Project 머리글 메뉴의 Select Next Tab을 누르면 Project 보기가 Packages로 바뀌고, Select Previous Tab을 누르면 Project로 돌아온다.
- Project 도구 창 단추의 Show Tool Window Names를 누르면 이름이 켜지고 체크 표시가 생긴다. 다시 누르면 꺼진다.
- Show List of Views는 Group Tabs가 켜져 있으면 아무 일도 하지 않는다. 원본에서 확인한 뒤 다음 버전에서 고친다.
- Java 오른쪽 클릭 메뉴의 행 순서는 287/289로 읽혔다. 남은 2행은 Delete… 행인데, 기록 도구가 단축키 글자 "Del"을 이름 앞에서 잘라 "ete…"로 읽은 것이다. 기록 도구를 고친 뒤 읽은 Database 메뉴에서는 Delete…가 바르게 읽혔다.

단축키가 다른 행은 대부분 표기만 다르다. Rocketbrain은 Code OSS 표기(Ctrl+Shift+Alt 순서, Del, NumPad_Add, LeftArrow, Ctrl+Shift+')를 쓰고 원본은 Ctrl+Alt+Shift 순서와 Delete, NumPad +, Left, Ctrl+Shift+Quote로 쓴다. 키는 같다. 메인 메뉴에서는 원본에 단축키가 없는 행 4개(Copy Path/Reference…, Rebuild Project, Layouts > Default, Hide Bottom Tool Windows)에 Rocketbrain이 키를 보여 준다.
