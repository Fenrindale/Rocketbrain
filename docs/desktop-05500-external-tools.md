# 0.550.0 External Tools

**Settings ▸ Tools ▸ External Tools**에서 자기 프로그램을 등록해 메뉴, 단축키, 실행 구성에서 부른다. 화면과 메뉴 위치는 IntelliJ IDEA와 DataGrip 2026.3에서 확인했다. 실행 동작은 IntelliJ IDEA에서 확인했다.

## 도구 목록

- 그룹 아래에 도구가 있는 트리다. 도구 모음은 **Add, Remove, Edit, Up, Down, Copy** 순서다. `Alt+Insert`, `Delete`, `Alt+↑`, `Alt+↓`로도 된다.
- 상자를 끄면 그 도구가 메뉴에서 빠진다. 그룹의 상자는 그룹 전체를 켜고 끄며, 일부만 켜져 있으면 중간 상태로 보인다.
- 도구를 두 번 누르면 **Edit Tool**이 열린다. **Copy**는 값을 채운 **Copy Tool**을 연다.
- 지우기 전에 묻는다. 그룹을 지우면 안의 도구도 함께 지워진다.

## Create Tool

| 칸 | 내용 |
|---|---|
| Name, Group, Description | 그룹은 목록에서 고르거나 새 이름을 쓴다. 처음 값은 `External Tools`다. |
| Program, Arguments, Working directory | `+`를 누르면 **Macros** 창이 열리고, 고른 매크로가 커서 자리에 들어간다. |
| Synchronize files after execution | 끝난 뒤 프로젝트 파일을 다시 읽는다. |
| Open console for tool output | Run 창에 출력을 보인다. 끄면 Run 창 없이 실행된다. [0.590.0](desktop-05900-external-diff-tools.md)부터 창을 여는 Windows 프로그램은 어느 쪽이든 창이 보인다. |
| Make console active on message in stdout / stderr | 프로그램이 글을 쓰면 그 콘솔을 앞으로 가져온다. |
| Output filters | 한 줄에 정규식 하나. `$FILE_PATH$`, `$LINE$`, `$COLUMN$` 자리로 출력에 링크를 만든다. |

매크로를 먼저 넣고 나서 글을 빈칸으로 나눈다. 빈칸이 있을 수 있는 경로는 `"$FilePath$"`처럼 따옴표로 감싼다. 값이 없는 매크로는 빈 글이 된다.

## 어디서 부르나

- 그룹마다 하위 메뉴가 하나 생긴다. 편집기와 편집기 탭의 메뉴, Project 창(DataGrip 모드는 Files 창)의 파일·폴더 메뉴에 있다. IntelliJ IDEA 모드에서는 주 메뉴 **Tools**의 **XML Actions** 아래에도 있다.
- 도구가 전부 꺼진 그룹은 비활성으로 남는다.
- Find Action에서 도구 이름으로 찾고, **Keymap ▸ External Tools**에서 단축키를 정한다.
- 실행 구성의 **Before launch ▸ Run External tool**로 실행 전에 돌린다. 종료 코드가 0이 아니면 구성은 시작하지 않는다. 프로젝트 파일에는 IntelliJ IDEA와 같은 `ToolBeforeRunTask`로 적힌다.

## 실행

- 도구 이름의 탭에 명령줄, 출력, 종료 코드가 차례로 나온다. Rerun은 같은 명령줄을 다시 돌린다.
- `$Prompt$`는 실행할 때 묻는다. 취소하면 아무것도 실행하지 않는다.
- 이름만 쓴 프로그램은 `PATH`에서만 찾는다. 프로젝트 폴더에 같은 이름의 파일이 있어도 실행하지 않는다.
- 신뢰하지 않은 작업 폴더에서는 실행하지 않는다.

## 저장

도구는 사용자 설정 `rocketbrain.externalTools`에 저장한다. 작업 폴더의 설정은 읽지 않는다. 받아 온 프로젝트가 실행할 프로그램을 정하지 못하게 하기 위해서다.

## 원본과 다르거나 확인하지 못한 것

- IntelliJ IDEA의 도구 파일(`tools/*.xml`)은 가져오지 않는다.
- Keymap에서는 도구가 그룹 단계 없이 **External Tools** 바로 아래에 나온다.
- 다음은 원본 동작을 확인하지 못해 이렇게 정했다.
  - 실행하기 전에 열린 파일을 모두 저장한다.
  - 작업 폴더를 비우면 프로젝트 폴더에서 실행한다.
  - 폴더 메뉴에서 부르면 `$FileDir$`는 그 폴더다.
  - Before launch의 도구가 꺼져 있거나 없으면 알리고 구성을 시작하지 않는다.
  - 콘솔 없이 실행한 프로그램은 입력을 받지 못한다.
  - 콘솔을 앞으로 가져오는 두 상자는 글이 올 때마다 동작한다. 이미 앞에 있으면 아무 일도 하지 않는다.
- `$Password$`, `$FilePrompt$`와 필터가 여러 개일 때의 원본 동작도 확인하지 못했다.
- 원격(SSH)이나 WSL 경로의 프로그램은 다루지 않는다.

## 설치본 확인

이 버전은 0.552.0과 함께 묶어 공개한다. [Windows x64 빌드 52786924832](https://github.com/Fenrindale/Rocketbrain/actions/runs/52786924832)의 격리 설치본에서 IntelliJ IDEA 모드 23건, DataGrip 모드 18건, 모두 **41건**을 확인했다. 도구 만들기와 저장, 편집기·탭·파일의 메뉴, 실행 창의 출력과 종료 코드, 실행 구성보다 먼저 실행하는 것, **Find Action**과 **Keymap**의 도구를 검사했다.
