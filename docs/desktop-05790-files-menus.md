# 0.579.0 Files 창의 메뉴와 Database Explorer의 머리 단추

DataGrip 2026.3의 Files 창에서는 파일과 디렉터리뿐 아니라 프로젝트 폴더, `Scratches and Consoles`, 데이터 소스의 폴더, 콘솔도 저마다 메뉴가 있고 키가 듣는다. 지금까지 Rocketbrain은 프로젝트의 파일과 디렉터리만 원본의 메뉴를 가졌고, 나머지 줄은 확장이 준 몇 줄뿐이었다. Database Explorer의 머리에는 `Options`와 `Hide`만 있었다.

## Database Explorer의 머리

`Scroll from Editor`, `Expand All`, `Collapse All`이 `Options` 앞에 늘 있다.

- `Scroll from Editor`는 앞에 있는 편집기의 줄을 트리에서 고른다. 표의 데이터는 그 표, 콘솔과 데이터 소스가 붙은 SQL 파일은 그 데이터 소스, DDL 데이터 소스의 파일은 그 소스, 정의 탭은 그 표나 뷰다. 트리에 그 표가 없으면(읽지 않았거나 필터가 숨기면) 데이터 소스를 고른다. 이 일로 데이터 소스에 연결하지는 않는다.
- `Expand All`은 모든 줄을 끝까지 연다. 아직 읽지 않은 줄은 열면서 읽는다. 오래 걸리면 `Collapse All`이 멈춘다.

## Files 창의 메뉴

프로젝트 폴더와 붙인 디렉터리, `Scratches and Consoles`, `Scratch Files`, `Database Consoles`, 데이터 소스의 폴더와 그 안의 디렉터리, 콘솔이 원본과 같은 줄을 같은 차례로 가진다. 새로 되는 것은 다음과 같다.

| 줄 | 되는 것 |
| --- | --- |
| 프로젝트 폴더, 붙인 디렉터리 | 새 파일 만들기, `Copy`와 `Paste`, `Copy Directory…`, 찾기와 바꾸기, `Reformat Code`, `Copy Path/Reference…`, `Open In`, `Local History`, `Git`, `Compare With…`. 붙인 디렉터리는 `Detach Directory from Project…` |
| `Scratch Files` | 새 파일 만들기, `Paste`, 찾기와 바꾸기, `Open In`. 그 안의 파일은 프로젝트의 파일처럼 이름을 바꾸고 옮기고 복사하고 지운다 |
| `Database Consoles` | `Delete…`, 찾기와 바꾸기, `Reformat Code`, `Open In`, `Compare With…` |
| 데이터 소스의 폴더와 그 안의 디렉터리 | 위의 것과 `SQL File`, `Directory`, `Query Console`, `Query File…` |
| 콘솔 | 위의 것과 `Copy`, `Rename…`, `Move File…`, `Copy File…`, `Safe Delete…`, `Open in Right Split` |

- 폴더가 없는 프로젝트에 붙인 디렉터리의 파일도 프로젝트의 파일처럼 바꾼다.
- `Delete…`를 콘솔의 폴더에서 누르면 그 안의 콘솔과 비게 되는 디렉터리를 지운다. 몇 개인지와 어느 데이터 소스의 것인지 먼저 묻는다. 다른 파일이 든 디렉터리는 남고, 끝나지 않은 트랜잭션이 있는 콘솔에서 멈춘다.
- `Detach Directory from Project…`는 디렉터리를 프로젝트에서 뺀다. 파일은 디스크에 남고, 그 디렉터리에 붙인 Git 설정도 함께 빠진다.
- 작업 공간 밖의 파일을 지우거나 이름을 바꿀 때는 쓰인 곳을 찾지 않는다. 그래서 `Safe Delete…`도 `Delete…`와 같은 것을 묻는다.
- 콘솔과 프로젝트 폴더는 `Copy`만 되고 잘라 내지 않는다.

## 키

| 키 | 하는 일 |
| --- | --- |
| `Ctrl+D` | `Compare With…`. 콘솔에서는 `Duplicate`였다. `Duplicate`는 콘솔 탭의 메뉴에 있다 |
| `Space` | 포커스를 트리에 둔 채 미리 연다 |
| `Alt+F1` | `Select In`: Files, File Structure, Database Explorer(콘솔), Navigation Bar, 탐색기, Terminal |
| `Ctrl+Alt+Shift+T` | `Refactor This` |
| `Alt+Insert` | 그 줄에서 되는 `New`의 목록 |
| `Ctrl+Shift+C` | 절대 경로를 복사한다 |
| `Ctrl+Alt+Shift+C` | `Copy Reference` |
| `Delete` | 콘솔, 콘솔의 폴더, Scratch 파일을 지운다 |
| `F6`, `Alt+Delete` | 콘솔을 옮기거나 지운다 |
| `Ctrl+Alt+L` | 콘솔과 폴더도 정리한다 |

탭의 메뉴에 `Shorten Tab Titles`가 있고, 처음부터 체크되어 있다. 설정 `rocketbrain.database.editorTabs.shortenNames`를 바꾼다.

## 원본과 다르거나 확인하지 못한 것

- 원본에서는 켜져 있지만 아직 꺼 둔 줄이 있다.
  - 모든 줄: `Add to Agent Context`, `Find Usages`, `Diagrams`
  - 프로젝트 폴더: `Cut`, `Rename…`, `Move Directory…`, `Exclude from Project`. 프로젝트 폴더 자신은 `Detach Directory from Project…`도 꺼져 있다
  - `Scratches and Consoles`: `SQL File`, `Copy Path/Reference…`, `Paste`
  - `Database Consoles`: `Cut`, `Copy`, `Paste`, `Rename…`, `Refactor`의 줄과 `New`의 줄(`Scratch File`은 된다)
  - 데이터 소스의 폴더: `Cut`, `Copy`, `Paste`, `Refactor`의 줄, `New`의 `File`과 `Markdown File`. 콘솔의 폴더에는 SQL 파일만 있을 수 있다
  - 콘솔: `Cut`, `Paste`, `Override File Type`, `New`의 `File`과 `Markdown File`
  - 작업 공간 밖의 줄: `Add Bookmark`와 `Show History…`. Local History는 프로젝트의 파일만 적는다
- `Extensions`는 없다.
- `Scratch Files`의 메뉴, 데이터 소스의 폴더 안에 만든 디렉터리의 메뉴, 떼기 전에 묻는 말은 원본에서 보지 못했다. 앞의 것은 디렉터리의 메뉴에서, 그다음 것은 데이터 소스 폴더의 메뉴에서 만들었다.
- 작업 공간 밖의 파일의 `Copy Reference`는 `/`로 쓴 절대 경로다. 원본이 무엇을 복사하는지는 보지 못했다.
- Files에서 `Ctrl+Q`와 `Ctrl+Alt+Enter`가 무엇을 하는지는 보지 못해 넣지 않았다.
- `Expand All` 도중에 트리가 새로 그려지면 닫힌 줄을 다시 연다. 세 번 물어도 내용이 오지 않는 줄은 그대로 둔다.

## 설치본 확인

이 버전은 0.582.0과 함께 묶어 공개한다. [Windows x64 빌드 53116202415](https://github.com/Fenrindale/Rocketbrain/actions/runs/53116202415)의 격리 설치본과 일회용 PostgreSQL 18.7에서 **28건**을 확인했다. Database Explorer 머리글의 단추 셋, Files에서 콘솔·스크래치·폴더의 메뉴와 키, 콘솔 폴더를 지울 때의 질문, 탭의 `Shorten Tab Titles`를 검사했다.
