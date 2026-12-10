# Desktop 0.169.0 거터와 도구 창 메뉴

0.169.0은 원본에서 두 번째로 기록한 자리의 메뉴를 따른다. 기준은 [컨텍스트 메뉴 기록의 두 번째 단위](original-context-menus-20261210.md#두-번째-단위-거터-탭-바-도구-창)다.

## 바뀐 점

| 자리 | 0.168.0 | 0.169.0 |
| --- | --- | --- |
| 편집기 줄 번호 거터 | 메뉴가 열리지 않았다 | 두 원본과 같이 Add Bookmark, Add Mnemonic Bookmark…, Soft-Wrap, Configure Soft Wraps…, Appearance, Configure Gutter Icons… |
| 편집기 탭 바의 빈 곳 | Code OSS 메뉴(New Text File, Split 등) | 두 원본처럼 메뉴가 없다 |
| Java 모드 도구 창 단추 | Options와 같은 긴 메뉴 | Hide, Move to, Show Tool Window Names |
| Database 모드 상단 도구 모음 단추 | Move to, Unpin | Unpin, Move to |
| Project 창 머리글 | Options와 같은 메뉴 | 탭 행, Options 행, Hide, Help |
| Project 창 Options | 구분선 없이 11행 | 원본 순서와 구분선 |
| Database Explorer 머리글과 Options | Show Toolbar, View Mode, Move to, Hide | 원본 행 |

거터 메뉴의 Add Bookmark와 Add Mnemonic Bookmark…는 누른 줄에 북마크를 단다. Soft-Wrap은 줄 바꿈을, Appearance > Show Sticky Lines는 고정 줄을 켜고 끈다.

Move to는 원본처럼 Left Top, Left Bottom, Bottom Left, Bottom Right, Right Bottom, Right Top 여섯 자리다. Rocketbrain은 도구 창을 왼쪽, 아래, 오른쪽으로만 옮길 수 있어서 같은 쪽의 두 자리는 같은 동작을 한다. 도구 창이 지금 있는 쪽의 첫 자리는 원본처럼 비활성이다. 원본에 없는 Top은 뺐다.

Resize는 원본처럼 Stretch to Left, Stretch to Right, Stretch to Top, Stretch to Bottom, Maximize Tool Window 다섯 행이다. 도구 창이 있는 쪽에서 쓸 수 없는 방향은 비활성이다.

원본에는 있지만 Rocketbrain에 동작이 없는 행은 비활성으로 보인다.

- 거터: Configure Soft Wraps…, Show Line Numbers, Breakpoints Over Line Numbers, Show Indent Guides, Breadcrumbs의 세 행, Configure Gutter Icons…
- Project 창 머리글: Close All Tabs, Close Other Tabs, Select Next Tab, Select Previous Tab, Show List of Views
- 도구 창 단추: Show Tool Window Names
- Database Explorer Options: Autoscroll from Editor, Show Query Console Toolbar
- Resize: Maximize Tool Window

DataGrip 2026.3의 Database Explorer Options에는 도구 모음을 숨기는 행이 없어서 Show Toolbar를 뺐다.

머리글과 Options 메뉴는 기록한 Project 창과 Database Explorer에만 쓴다. 다른 도구 창의 머리글 메뉴는 그대로 두었다. Java 모드 단추 메뉴는 Project 단추에서 기록했고, 다른 단추에도 같은 행을 쓴다. Database 모드 단추 메뉴는 상단 도구 모음에 고정한 창의 단추에만 쓴다.

## 남은 차이

- 다른 도구 창의 머리글과 Options 메뉴는 아직 기록하지 않았다.
- Move to의 같은 쪽 두 자리는 Rocketbrain에서 같은 자리로 옮긴다.
- 메뉴에 보이는 단축키 일부가 원본과 다르다. 0.168.0 설치본에서 Java 모드 오른쪽 클릭 메뉴는 110개 중 31개가 같았다.
- 원본은 실행 행 이름에 파일 이름을 넣는다(Run 'observe.sql'). Rocketbrain은 Run Current File로 보인다.

## 설치본 결과

커밋 9432bc22를 CI 실행 48536989016에서 빌드했다. 설치 파일은 266,391,714바이트이고 SHA-256은 9046a9836c841220b188340b29d8f17e15cfc17b680c207cf15426dc77910081이다. 격리 폴더에 설치하니 제품 버전 0.169.0, 확장 0.305.28, Code OSS 1.143.1이었다.

거터, 탭 바의 빈 곳, 도구 창 단추, 머리글, Options를 원본과 같은 자리에서 열어 하위 메뉴까지 기록하고 순서를 비교했다.

| 모드 | 같은 순서인 메뉴 | 같은 자리인 행 | 남은 차이 |
| --- | --- | --- | --- |
| Java (IntelliJ IDEA) | 13/19 | 101/123 | Project 창 Behavior, Appearance, Sort By 하위 메뉴에 원본의 일부 행과 구분선이 없다 |
| Database (DataGrip) | 10/11 | 53/59 | 거터 메뉴 맨 위에 Code OSS의 중단점 행 네 개가 더 있다 |

두 모드 모두 탭 바의 빈 곳에서는 원본처럼 메뉴가 열리지 않았다. Move to의 Left Top과 Resize의 Stretch to Top, Stretch to Bottom은 원본처럼 비활성이었다. 머리글과 Options의 단축키(Alt+Right, Ctrl+F, Shift+Escape 등)는 보이지 않았다.

설치본에서 직접 누른 행:

| 누른 곳 | 결과 |
| --- | --- |
| 거터 줄 5 > Add Bookmark | 그 줄에 북마크 표시가 생겼다. 한 번 더 누르면 지워졌다 |
| 거터 > Soft-Wrap | 긴 한 줄이 1줄에서 37줄로 접혀 보였다 |
| Project 단추 > Move to > Right Top | Project 창이 오른쪽으로 옮겨졌다 |
| Project 단추 > Move to > Left Top | 다시 왼쪽으로 돌아왔다 |
| Project 단추 > Hide | Project 창이 닫혔고 단추를 누르니 다시 열렸다 |
| Project 머리글 오른쪽 클릭 | 쓸 수 있는 첫 행 Behavior에 키보드 초점이 갔고 아래 화살표로 Appearance로 옮겨졌다 |

0.168.0의 오른쪽 클릭 메뉴도 다시 기록했다. Java 모드는 35/35 메뉴와 289/289행, Database 모드는 36/39 메뉴와 258/261행으로 0.168.0과 같았다.
