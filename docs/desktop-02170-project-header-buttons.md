# Desktop 0.217.0 Project 머리글 단추와 도구 창 Hide 단추

0.217.0에서는 두 가지를 원본에 맞췄다.

- IntelliJ IDEA 모드 Project 머리글 단추가 원본 순서다. New File or Directory…, Select Opened File, Expand Selected, Collapse All, Options, Hide.
- 도구 창 머리글 끝에 Hide 단추가 있다. Options 다음이다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3에서 Project 나무를 눌러 초점을 준 뒤 머리글을 읽었다(`orig-idea/tree-project-focus-0217.json`, `orig-idea/project-focus-0217.png`).

| 단추 | 자리 |
| --- | --- |
| New File or Directory… | 328,51 26×24 |
| Select Opened File (Alt+F1, 1) | 361,51 |
| Expand Selected | 387,51 |
| Collapse All | 413,51 |
| Options | 439,51 |
| Hide | 465,51 |

New File or Directory… 다음에 구분선이 있다. 초점이 Structure에 있을 때 Project 머리글은 제목만 보이고 단추 자리 너비가 0이었다(`orig-idea/tree-structure-0217.json`). 초점을 가진 도구 창의 머리글에만 단추가 보인다.

같은 때 DataGrip 2026.3에서 초점을 가진 Output 머리글은 Open Client in Editor, Options(1325,641), Hide(1351,641)였다(`orig-dg/tree-header-0217.json`). Hide는 두 제품 모두 머리글의 마지막 단추다.

## 바꾼 것

| 부분 | 0.216.0 | 0.217.0 |
| --- | --- | --- |
| Project 머리글 단추 | Choose Project View, Project View Options, (디렉터리를 고르면) New Project Item, Refresh Workspace and Schema, More Actions(New JShell Scratch), Options | New File or Directory…, Select Opened File, Expand Selected, Collapse All, Options, Hide |
| New File or Directory… | 해당 없음 | 고른 디렉터리, 고른 파일의 디렉터리, 아무것도 고르지 않았으면 프로젝트 폴더에 대해 New 목록(File, Directory, Package…)을 연다 |
| Select Opened File | 해당 없음 | 편집기 파일을 Project 나무에서 바로 고른다. Alt+F1은 이전처럼 Select In 목록을 연다 |
| Expand Selected | 해당 없음 | 고른 줄 가운데 자식이 있는 줄을 세 단계까지 펼친다 |
| Collapse All | 해당 없음 | Code OSS 나무 보기의 모두 접기 |
| 도구 창 머리글 | Options로 끝난다 | Options 다음에 Hide. 누르면 그 도구 창을 닫는다. 아래에 나뉜 도구 창이 있으면 그 창은 남는다. DataGrip Files는 원래 있던 Hide Files를 쓴다 |

Choose Project View는 머리글 제목 `Project ⌄`의 목록이 같은 일을 한다. Project View Options의 줄은 Options 메뉴에 있다. Refresh Workspace and Schema와 New JShell Scratch는 원본 Project 머리글에 없어 뺐다. 대신 File > Reload All from Disk(Ctrl+Alt+Y)가 열린 파일과 함께 Project 나무도 다시 읽는다. DataGrip 모드 Database Explorer의 Refresh(연결 전)는 그대로다.

## 시험

- `test/project-window.test.js`: Project 머리글 기여는 New File or Directory…, Select Opened File, Expand Selected 순서이고 다른 단추나 More Actions 줄은 없다. Project 나무는 `showCollapseAll`로 만든다. 고른 파일이 있으면 New 목록은 그 디렉터리, 없으면 프로젝트 폴더에 대해 열린다. Expand Selected는 자식이 있는 줄만 세 단계 펼친다. Select Opened File은 Select In 목록 없이 편집기 파일을 고른다.
- `test/desktop-workbench.test.js`: Reload All from Disk가 `rocketbrain.project.refresh`를 부른다.
- `test/desktop-workbench-split-top.test.js`: 머리글의 Hide는 Options 바로 다음이다. Structure가 나뉜 채 누르면 Project만 닫히고 Structure가 남고, 다시 누르면 Structure가 닫힌다.

## 남은 차이

- 원본은 초점을 가진 도구 창의 머리글에만 단추를 보인다. Rocketbrain은 늘 보인다.
- Expand Selected는 세 단계까지만 펼친다(Code OSS 나무 보기의 한도).
- New File or Directory… 다음의 구분선은 없다.

## 설치본 결과

빌드 48903764216(커밋 4fb25089)의 설치본을 1400×850 새 상태로 띄워 `menu-observe-java`를 열고 `App.java`를 열었다. setup SHA-256은 `2e11a8bb1cf63c4e05ddc57edbcb9cad39b0e511e8fd88f9ff8b551533ed07f4`이다.

| 확인 | 결과 |
| --- | --- |
| Project 머리글 | `Project ⌄` 다음 오른쪽에 New File or Directory…(318,48), Select Opened File(344,48), Expand Selected(370,48), Collapse All(396,48), Options for Project(420,46), Hide(450,46) 순서다 |
| Select Opened File | src, main, java, demo가 펼쳐지고 `App.java`가 골라진다. 목록은 뜨지 않는다 |
| Collapse All | `menu-observe-java`와 Scratches and Consoles만 남는다 |
| 루트를 고르고 Expand Selected | 루트, .settings, src, main이 펼쳐지고 java는 접힌 채다(세 단계) |
| 루트를 고른 채 New File or Directory… | 제목 `New`, 입력 안내 `menu-observe-java`, 줄 File, Directory, Module |
| Project 머리글 Hide | 왼쪽 영역이 닫힌다 |
| Alt+F12로 연 Terminal 머리글의 Hide | 아래 영역이 닫힌다 |
| Database 모드 Database Explorer 머리글 | 끝이 Options for Database Explorer(399,46), Hide(429,46)다 |
| Database 모드 Files 머리글 | 원래 있던 Hide Files(1359,50)만 있고 새 Hide는 없다 |

찾은 문제: Terminal 머리글에 Code OSS의 Hide Panel(X, 1262,532)이 새 Hide(1316,530)와 함께 보인다. 원본 Terminal 머리글에는 X가 없다. 0.218.0에서 고친다.
