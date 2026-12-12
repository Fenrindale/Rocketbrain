# Desktop 0.224.0 Settings > Appearance 페이지

0.224.0에서는 Settings의 Appearance & Behavior > Appearance 페이지를 원본 페이지의 줄, 묶음, 두 칸 배치대로 다시 짰다. Rocketbrain에 동작이 있는 줄은 동작하고, 없는 줄은 원본에 기록된 값을 보이며 비활성이다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3과 DataGrip 2026.3에서 Settings를 열어 Appearance 페이지를 숨은 데스크톱에서 관찰했다(`orig-idea/settings-appearance-0222.png`, `orig-idea/settings-appearance-2-0222.png`, `orig-idea/tree-settings-appearance-0222.json`, `orig-dg/settings-appearance-0222.png`, `orig-dg/settings-appearance-2-0222.png`, `orig-dg/tree-settings-appearance-0222.json`). 두 원본의 페이지는 같고, Show tool window bars 값만 다르다(IntelliJ IDEA 켬, DataGrip 끔).

위에서부터:

- `Theme: [Islands Dark ▾]`, 그 옆 `☐ Sync with OS`와 비활성 톱니 단추.
- 한 칸 들여서 `Editor color scheme: [Islands Dark  Theme default ▾]`와 톱니 단추.
- 한 칸 들여서 `☐ Different tool window background`, 그 밑에 설명 두 줄.
- `☐ Use custom font: [Malgun Gothic ▾] Size: [12 ▾]`(글꼴과 크기는 비활성).
- `UI Options` 묶음, 두 칸:
  - 왼쪽: ☐ Compact mode(밑에 `UI elements take up less screen space`), ☐ Always show full path in window header, ☑ Use project colors in main toolbar(밑에 설명), ☑ Keep popups open for toggle items, `Main menu: [Hide under Hamburger Button ▾]`, `Background Image…` 단추.
  - 오른쪽: ☐ Drag-and-drop with Alt pressed only, ☑ Smooth scrolling(물음표 도움말), ☑ Enable mnemonics in controls, ☑ Enable mnemonics in menu, ☑ Display icons in menu items.
- `Tree Views` 묶음: ☐ Show indent guides | ☐ Use smaller indents.
- `Tool Windows` 묶음: ☑ Show tool window bars, ☐ Show tool window names, ☐ Side-by-side layout on the left, ☐ Side-by-side layout on the right, ☐ Widescreen tool window layout(물음표 도움말), ☐ Remember size for each tool window. 오른쪽에 배치 미리보기 그림.
- `Presentation Mode` 묶음: `Zoom: [175% ▾]`.
- `Antialiasing` 묶음: `IDE: [Subpixel ▾]` | `Editor: [Subpixel ▾]`.

관찰은 트리에서 키로만 움직였고, 바꾼 값 없이 Escape로 닫았다(Apply 비활성 확인).

## 0.223.0까지

Appearance 페이지에는 Main menu, Compact mode, Show tool window bars, Keep popups open for toggle items 네 줄만 원본과 다른 순서로 있었고, 페이지 아래에 Rocketbrain 안내문(`Theme and individual tool window sizing are not available on this page yet.`)이 있었다. 묶음 제목과 두 칸 배치가 없었다.

## 바꾼 것

| 줄 | 0.224.0 |
| --- | --- |
| Theme | Code OSS 테마(`workbench.colorTheme`)를 고른다. 목록은 Dark 2026, Light 2026, Dark Modern, Light Modern, Dark High Contrast, Light High Contrast. 다른 곳에서 고른 테마면 그 이름이 목록에 더해진다 |
| Sync with OS | Theme 옆. `window.autoDetectColorScheme` |
| Editor color scheme | 들여 쓴 줄. 편집기 색은 테마를 따르므로 `Theme default`로 비활성 |
| Different tool window background | 들여 쓴 줄과 원본 설명. 꺼짐, 비활성 |
| Use custom font, 글꼴, Size | 한 줄. 꺼짐, `Malgun Gothic`, `12`, 비활성 |
| UI Options | 두 칸. Compact mode(설명 보임), Keep popups open for toggle items, Main menu는 전처럼 동작. Smooth scrolling은 `workbench.list.smoothScrolling`이고 기본값을 원본처럼 켬으로 바꿨다. 나머지는 원본 값으로 비활성. Background Image… 단추는 비활성 |
| Tree Views | Show indent guides는 `workbench.tree.renderIndentGuides`(켬 `always`, 끔 `none`)이고 기본값을 원본처럼 끔(`none`)으로 바꿨다. Use smaller indents는 꺼짐, 비활성 |
| Tool Windows | Show tool window bars는 전처럼, Show tool window names는 도구 창 막대 단추 이름 표시(막대 단추 우클릭의 같은 항목과 같은 값). 나머지 넷은 꺼짐, 비활성 |
| Presentation Mode, Antialiasing | `175%`, `Subpixel`, `Subpixel`로 비활성 |
| 페이지 안내문 | 없앴다 |

물음표 도움말 두 개는 원본 도움말 글을 마우스를 올렸을 때 보인다.

## 시험

- `test/desktop-workbench-settings-form.test.js`:
  - 묶음 제목이 UI Options, Tree Views, Tool Windows, Presentation Mode, Antialiasing 순서다. 안내문과 Settings for 줄이 없다.
  - Theme와 Sync with OS가 한 줄, Use custom font와 글꼴, Size가 한 줄이다. Editor color scheme는 들여 쓴 줄이고 비활성이다.
  - UI Options, Tree Views, Antialiasing의 두 칸 내용이 원본과 같다. 기록 값 줄은 원본 체크 상태로 비활성이다.
  - Theme, Sync with OS, Show indent guides를 바꾸고 Apply하면 각 Code OSS 설정이 사용자 설정으로 쓰인다.
  - 다른 곳에서 고른 테마 이름이 목록에 보인다. Show tool window names를 켜고 OK하면 막대에 이름 표시가 켜지고 다시 열어도 켜져 있다.
- `test/desktop-extension-profile.test.js`: 들여쓰기 안내선 끔, 부드러운 스크롤 켬 기본값.

## 남은 차이

- Sync with OS 옆 톱니 단추, Editor color scheme 옆 톱니 단추, Tool Windows 미리보기 그림이 없다.
- Theme 목록은 Code OSS 테마다(원본은 Islands Dark 등).
- Keep popups open for toggle items의 기본값이 원본(켬)과 달리 꺼짐이다.

## 설치본 결과

빌드 48933040213(커밋 c8b8dcc3)의 설치 파일을 격리 폴더에 깔아 Java 모드로 확인했다. 설치 파일 SHA-256은 d7dbe067b9f3b84da15d866e070224f7f7daa2b1b9db1b166aea03149a8ea77a다.

- Ctrl+Alt+S로 Settings를 열고 Appearance를 누르면 Theme와 Sync with OS가 한 줄, Editor color scheme가 들여 쓴 줄, Use custom font와 글꼴, Size가 한 줄로 나온다.
- UI Options는 왼쪽에 Compact mode부터 Background Image… 단추까지, 오른쪽에 Drag-and-drop with Alt pressed only부터 Display icons in menu items까지 두 칸으로 나온다. Smooth scrolling 옆에 물음표 표시가 있다.
- 아래로 내리면 Tree Views(Show indent guides, 오른쪽 Use smaller indents), Tool Windows 여섯 줄, Presentation Mode의 Zoom 175%, Antialiasing의 IDE와 Editor 두 칸이 원본 순서대로 있다.
- 기록 값 줄(Different tool window background, Always show full path, Use project colors, 단축키 밑줄 줄 등)은 원본 체크 상태로 비활성이다. Show indent guides는 꺼진 채로, Smooth scrolling은 켜진 채로 열린다.
- Show tool window names를 누르고 Apply하면 왼쪽과 오른쪽 막대에 Project, Structure, Terminal, Problems 같은 이름이 나온다.
- Theme 목록에서 키보드로 Light 2026을 고르고 Apply하면 화면이 밝은 테마로 바뀌고 사용자 설정에 `"workbench.colorTheme": "Light 2026"`이 쓰인다. 대화상자에 "1 changes applied."가 나온다.
- Database 모드의 같은 페이지는 이 빌드에서 확인하지 않았다. 0.225.0 설치본에서 확인한다.
