# 0.552.0 Keymap

**Settings ▸ Keymap**을 IntelliJ IDEA 2026.3에서 본 모습과 순서로 다시 만들었다. 바꾼 것은 모두 **Apply**나 **OK**를 눌러야 저장된다.

## 키맵

- 맨 위 목록에서 키맵을 고른다. 처음에는 **Windows** 하나다. 직접 만든 키맵은 그 아래에 나오고, 옆에 `Based on Windows keymap`이라고 쓴다.
- 톱니바퀴에 **Duplicate…**, **Rename…**, **Restore Defaults**, **Delete…**가 있다. **Windows**에는 **Duplicate…**만 있다. 이름을 쓰는 동안 `Enter`는 저장, `Escape`는 취소다.
- **Windows**에서 단축키를 바꾸면 `Windows copy`가 저절로 생기고 그것이 바뀐다.
- 키맵을 바꾸면 단축키와 마우스 단축키가 함께 바뀐다. 쓰는 중인 키맵의 단축키는 `keybindings.json`에 있고, 주석과 서식은 그대로 남는다. 전에 이 파일에 직접 쓴 단축키가 있으면 `Windows copy`로 보인다.
- 다른 JetBrains IDE의 키맵은 톱니바퀴의 **Import JetBrains Keymap…**으로 가져온다. 이미 쓰는 단축키와 겹치는 행은 고를 수 없다.

## 동작 찾기와 바꾸기

- 동작은 **Editor Actions**, **Main Menu**, **Tool Windows** 같은 열두 폴더에 있다. **Main Menu**는 메뉴와 같은 하위 폴더를 가진다. 지금 모드(Java, Database)에서 쓰는 단축키만 보인다.
- 찾기 글상자는 이름, 명령, 단축키, 약어에서 찾는다.
- **Find Actions by Shortcut**은 누른 키나 마우스 단추를 쓰는 동작만 보인다. 두 번 누르는 단축키는 첫 번째 키로도 찾는다. 옆의 `×`로 끝낸다.
- 동작에서 오른쪽 단추, 연필, `Enter`, 두 번 누르기로 메뉴를 연다.
  - **Add Keyboard Shortcut** 키를 누르면 글상자에 들어간다. **Second stroke:**를 켜면 이어서 누를 키를 정한다. `Enter`, `Tab`, `Escape`는 글상자 오른쪽의 `+`에서 넣는다.
  - **Add Mouse Shortcut** 회색 칸에서 누르거나 휠을 돌린다.
  - **Add Abbreviation** 약어를 붙인다. Search Everywhere에서 그 약어를 그대로 치면 그 동작이 맨 위에 나온다. 약어는 키맵과 관계없이 하나다.
  - **Remove …**, **Reset Shortcuts** 하나를 지우거나 처음 상태로 돌린다.
- 다른 동작이 쓰는 단축키면 그 동작들을 보여 준다. **OK**를 누르면 그 동작에서 지울지(**Remove**), 함께 둘지(**Keep**) 묻는다.
- 바꾼 동작과 그 폴더는 파란색이다.

## 다른 곳에서

- Search Everywhere에서 동작을 고르고 `Alt+Enter`나 **Assign Shortcut**을 누르면 단축키 창이 열린다. 여기서 정한 것은 바로 저장된다.
- **Quick Lists ▸ Add Actions…**의 **Find Actions by Shortcut**도 동작한다.
- [외부 도구](desktop-05500-external-tools.md)는 **External Tools** 폴더 안에 도구 그룹별로 나온다.

## 마우스 단축키

- 편집기 안에서만 동작한다. `Ctrl+Click`과 `Middle-Click`(Go to Declaration or Usages), `Ctrl+Shift+Click`(Go to Type Declaration), Java의 `Ctrl+Alt+Click`(Go to Implementation)이 처음부터 목록에 있고, 지우거나 다른 동작에 줄 수 있다.
- 수정 키 없는 클릭·두 번 누르기·휠과 오른쪽 단추는 편집기가 쓰므로 받지 않는다.

## 원본과 다르거나 확인하지 못한 것

- 처음부터 있는 키맵은 **Windows**뿐이다. Eclipse, Emacs, NetBeans, Sublime Text, Visual Studio 키맵은 없다.
- 키맵을 파일로 내보내는 기능이 없다.
- 다른 동작의 단축키를 물려받는다는 `inherited from` 표시가 없다.
- 설정 창에 이름도 단축키도 없는 명령은 보이지 않는다. 최근 프로젝트의 이름도 넣지 않는다.
- 다음은 원본 동작을 확인하지 못해 이렇게 정했다.
  - 이미 있는 이름을 쓰면 뒤에 번호를 붙인다(`Mine (1)`).
  - 약어 창의 모양.
  - `keybindings.json`에 저장하지 않은 편집이 있거나 설정 창을 연 뒤 파일이 바뀌었으면 저장하지 않고 이유를 알린다.
- DataGrip의 Keymap 화면은 따로 대조하지 않았다. IDEA에서 본 화면을 두 모드에 쓴다.

## 설치본 확인

[Windows x64 빌드 52786924832](https://github.com/Fenrindale/Rocketbrain/actions/runs/52786924832)의 격리 설치본에서 IntelliJ IDEA 모드 28건, DataGrip 모드 8건, 모두 **36건**을 확인했다. 키맵 복제와 전환, 단축키·마우스 단축키·약어를 더하고 지우는 것, 겹치는 키를 묻는 창, 단축키로 동작 찾기를 검사했다.

함께 묶어 공개하는 0.548.0부터 0.551.0까지 더하면 **160건**이다. 앞서 만든 빌드의 설치 시험에서 결함 네 가지를 찾았다. 파일이 아닌 글을 찾은 줄에서 원문이 열리지 않았고, 경로를 끈 탭에 설명이 남았고, 데이터 소스 수가 바뀌어도 탭 이름이 그대로였고, 외부 도구가 DataGrip 모드의 **Find Action**에 나오지 않았다. 고쳐서 다시 빌드했고, 위의 건수는 모두 새 빌드에서 확인한 것이다.

0.548.0과 0.551.0의 데이터베이스 시험은 시험 자체의 잘못으로 처음에 중간에서 멈추거나 한 건이 실패했다. 한 번은 다른 표의 인덱스 목록을 열었고, 한 번은 트리가 다시 그려지는 동안 줄을 눌렀다. 시험을 고쳐 처음부터 다시 확인했다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.547.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
