# Desktop 0.173.0 상태 표시줄과 Notifications 도구 창

0.173.0은 상태 표시줄의 위젯 목록, 오른쪽 클릭 메뉴, 위젯 순서를 IntelliJ IDEA·DataGrip 2026.3 기록에 맞춘다. IntelliJ IDEA 모드에 Notifications 도구 창을 두고, 0.172.0 설치본에서 찾은 오른쪽 도구 창 머리글 결함을 고친다.

## 원본 기록

원본 두 제품을 격리 프로필로 숨은 데스크톱에 띄우고, 상태 표시줄을 찍은 뒤 빈 곳을 오른쪽 클릭해 메뉴를 읽었다(research/captures/original-status-bar-20261210). View > Appearance > Status Bar Widgets는 메인 메뉴 기록에서 읽었다.

| | IntelliJ IDEA | DataGrip |
| --- | --- | --- |
| 왼쪽 | 내비게이션 막대(프로젝트 › src › … › 클래스 › 메서드) | 내비게이션 막대(프로젝트 › 파일) |
| 오른쪽, 왼쪽부터 | 줄:열, 줄 구분자, 인코딩, 들여쓰기, MCP Server, 읽기 전용 자물쇠 | 줄:열(선택 글자 수), 줄 구분자, 인코딩, 들여쓰기, MCP Server, 읽기 전용 자물쇠, 알림 |
| 오른쪽 클릭 메뉴 | Status Text, Navigation Bar ▸, 위젯 목록 | IntelliJ IDEA 목록에 Encoding, Notifications |

IntelliJ IDEA는 알림을 상태 표시줄이 아니라 오른쪽 도구 창 막대에 둔다. Claude Usage는 따로 설치한 플러그인의 위젯이라 옮기지 않았다.

## 바뀐 점

| 자리 | 0.172.0 | 0.173.0 |
| --- | --- | --- |
| View > Appearance > Status Bar Widgets | 지금 상태 표시줄에 있는 Code OSS 항목 이름(Problems, Editor Language, Rocketbrain 등) | 원본 목록. Line:Column Number, Line Separator, File Encoding, Indentation, Read-Only Attribute, Notifications(DataGrip), Status Text가 해당 위젯을 켜고 끈다. Rocketbrain에 없는 위젯 행은 비활성 |
| 상태 표시줄 오른쪽 클릭 | Code OSS 메뉴(Hide Status Bar, Remote Host, Problems, Editor Language 등) | 원본 메뉴: Status Text, Navigation Bar(Top, In Status Bar, Don't Show, Show Members), 위젯 목록 |
| 오른쪽 위젯 순서 | 줄:열, 들여쓰기, 인코딩, 줄 구분자, 언어, 알림 | 원본처럼 줄:열, 줄 구분자, 인코딩, 들여쓰기, 읽기 전용 자물쇠, 알림(DataGrip) |
| 읽기 전용 자물쇠 | 없음 | 파일 편집기에서 열린 자물쇠(쓰기 가능) 또는 닫힌 자물쇠(읽기 전용). 누르면 파일의 읽기 전용 속성을 바꾸고 편집기도 따라간다 |
| Problems 개수, 언어 이름 | 상태 표시줄에 보였다 | 원본에 없어 보이지 않는다 |
| IntelliJ IDEA 모드 알림 | 상태 표시줄 오른쪽 끝 종 | 원본처럼 오른쪽 도구 창 막대 맨 위 Notifications 단추. 누르면 오른쪽에 Notifications 도구 창이 열린다. DataGrip 모드에서 쓰던 알림 도구 창과 같은 창이다 |

Status Text는 Rocketbrain의 상태 메시지(Java 설정 상태 등)를 켜고 끈다.

## 0.172.0 설치본에서 찾은 결함 수정

| 자리 | 0.172.0 | 0.173.0 |
| --- | --- | --- |
| 오른쪽에 열린 도구 창 머리글 | 내용은 막대 앞까지 줄었지만 머리글은 막대 밑까지 뻗어 Options 단추(x=1372)가 막대에 가렸다. 그 자리를 오른쪽 클릭하면 막대 메뉴가 열렸다 | 막대에 닿는 도구 창과 편집기는 머리글까지 막대 앞에서 끝난다 |

## 남은 차이

- 비활성 위젯: File System Sync, Aggregator, Grid Position, Language Services, Power Save Mode, Editor Selection Mode, MCP Server, JSON Schema, Encoding(DataGrip), Memory Indicator.
- 글자: 줄:열은 Ln 5, Col 41, 들여쓰기는 Spaces: 4로 Code OSS 글자를 쓴다. 원본은 5:41, 4 spaces로 쓴다.
- 원본은 Status Text가 꺼져 있다. Rocketbrain은 Java 설정 상태를 알리려고 켠 채로 둔다.
- IntelliJ IDEA 내비게이션 막대는 클래스와 메서드까지 보인다. Rocketbrain은 파일까지 보인다. DataGrip 모드에는 상태 표시줄 내비게이션 막대가 없다.

## 설치본 결과

CI 실행 48584252203(커밋 062612af)의 설치 파일을 격리 폴더에 설치했다. 제품 0.173.0, 확장 0.305.32, Code OSS 1.143.1. 숨은 데스크톱에서 Java 표본과 Database 표본을 따로 열고 CDP 마우스 입력으로 눌렀다.

| 확인 | Java | Database |
| --- | --- | --- |
| 오른쪽 위젯, 왼쪽부터 | Ln 1, Col 1 · LF · UTF-8 · Spaces: 4 · 자물쇠 | 같은 순서 뒤에 알림 |
| Problems 개수, 언어 이름 | 보이지 않는다 | 보이지 않는다 |
| 상태 표시줄 빈 곳 오른쪽 클릭 | Status Text, Navigation Bar ▸, 구분선, 위젯 10행. 원본 화면 기록과 같은 순서이고 Claude Usage만 없다 | 위젯 12행(Encoding, Notifications 포함). 원본과 같은 순서이고 Claude Usage만 없다 |
| Navigation Bar 하위 메뉴 | Top, In Status Bar(선택), Don't Show, 구분선, Show Members | 같다 |
| 메뉴에서 Line Separator 끄고 켜기 | LF가 사라졌다가 같은 자리에 돌아왔다 | 같다 |
| 메인 메뉴 View > Appearance > Status Bar Widgets | 원본 17행 가운데 Claude Usage를 뺀 16행이 같은 순서 | — |

자물쇠는 lock-probe.txt를 열고 눌렀다. 한 번 누르면 툴팁이 Make file writable로 바뀌고 Windows 파일 속성이 읽기 전용이 됐다. 편집기에 글자를 치면 바뀌지 않고 "Editor is read-only because the file was set read-only in this session" 안내가 떴다. 다시 누르면 속성이 풀리고 글자가 들어갔다.

IntelliJ IDEA 모드 오른쪽 도구 창 막대 맨 위 Notifications 단추를 누르면 오른쪽에 Notifications 도구 창이 열렸다. 머리글 Options 단추는 x=1330으로 막대(x=1358부터) 앞에 있고 원본 Options 메뉴가 열린다.

도구 창 메뉴(Project, Structure, Problems, Terminal, Version Control, Notifications, Maven)는 여백을 따로 넣지 않은 설치본에서 62/62 메뉴, 395/395 행이 원본 순서와 같았다. 단축키 99개 중 91개가 같고 나머지 8개는 Speed Search 표기(원본 화면은 "Ctrl+F or any symbol", 기록 도구는 Ctrl+F만 읽음)다. 0.172.0에서 막대에 가렸던 Structure·Maven 머리글과 Options 메뉴가 이번에는 열렸다.

메인 메뉴 단축키는 196/196이 같다.

남은 차이로 확인한 것: Project 밖 도구 창의 View Mode와 Terminal의 Terminal Engine은 하위 메뉴가 비활성이다. Services 단추는 아직 도구 창 막대에 없다.

기록: research/captures/rocketbrain-main-menu-0173, rocketbrain-context-menus-unit3-0173.
