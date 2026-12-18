# Desktop 0.367.0 Git 대화상자 고침과 원격 없는 Fetch

## 원본 기록

- IntelliJ IDEA 2026.3에서 Git 저장소인 내 시험 프로젝트의 원격 설정을 잠시 비활성화해 원격이 없는 상태로 만든 뒤 Git 메뉴를 열었다. Fetch만 꺼지고 Commit…, Push…, Update Project…, Pull…, Merge…, Rebase…와 나머지 행은 원격이 있을 때처럼 켜져 있었다. 원격 설정은 바로 되돌렸다. DataGrip 2026.3에서도 원격이 없는 Git 프로젝트의 Git 메뉴에서 Fetch가 꺼져 있었다.
- IntelliJ IDEA의 Merge… 대화상자는 440x138로 열렸다. Modify options에서 -m을 고르자 440x285가 되었는데, 창의 왼쪽 위 모서리는 같은 자리에 있었다. 아래로 늘어난다. 새로 생긴 "Commit message:" 칸은 여러 줄이 보이는 높이다. Cancel로 닫았다.
- Stash 대화상자의 Message 칸도 여러 줄이 보이는 높이다(0.364.0 기록).

## 바뀐 것

- 원격이 하나도 없으면 두 모드의 Git 메뉴에서 Fetch가 꺼진다. 원격을 더하면 다시 켜진다.
- Rebase 대화상자의 칸에 글자를 쳐도 포커스가 칸에 남는다. 0.366.0은 글자를 칠 때마다 칸들을 다시 붙여서 첫 글자 다음에 포커스가 빠졌다. 이제 칸은 옵션이 바뀔 때만 자리를 옮긴다.
- Pull, Merge, Rebase 대화상자가 옵션 때문에 커지거나 작아질 때 왼쪽 위 모서리를 지킨다. 전에는 가운데를 지키며 위아래로 늘어났다.
- Merge의 Commit message 칸과 Stash의 Message 칸이 여러 줄 높이로 보인다.

## 원본과 다른 점과 내가 정한 것

- 저장소가 여럿일 때 하나라도 원격이 있으면 Fetch를 켠다. 원본에서는 저장소가 하나인 경우만 보았다.
- 메시지 칸의 높이는 원본 창의 크기 차이로 어림한 값이다(Merge 70, Stash 58 픽셀).
- 대화상자를 옮긴 뒤에도 커질 때는 옮긴 자리의 왼쪽 위 모서리를 지킨다.

## 시험

- `test/desktop-git-widget.test.js`: 저장소에 원격이 생기거나 없어질 때만 Git 메뉴에 그 사실을 알리는 것.
- `test/desktop-git-window.test.js`: Rebase 칸에 한 글자씩 쳐도 값이 다 들어가고 포커스가 남는 것. Merge에서 -m을 고르면 대화상자의 왼쪽 위가 그대로이고 아래로 커지며 메시지 칸이 70 픽셀인 것. Stash 메시지 칸이 58 픽셀인 것.
- `test/desktop-workbench.test.js`: 두 모드의 Git 메뉴에서 Fetch가 원격이 있을 때만 켜지는 것.

## 설치본 결과

설치한 0.367.0(커밋 09b674dc)을 원격이 있는 시험 저장소와 원격이 없는 저장소로 열어 확인했다.

- Database 모드의 Git ▸ Merge…가 연 대화상자(440x130, 왼쪽 위 480,360)에서 -m을 고르자 왼쪽 위가 그대로인 채 높이가 266으로 자랐다. 메시지 칸은 높이 70이고 "Commit message:" 아래에 있다. 0.364.0에서 가운데를 기준으로 자라던 것과 한 줄 높이 칸이 고쳐졌다. Cancel로 닫았다.
- Git ▸ Rebase…의 Base 칸에 m, a, i, n을 한 글자씩 치자 "main"이 들어가고 포커스가 칸에 남았다. "Rebase a branch other than the current one"을 고른 뒤 source branch 칸에 s, i, d, e를 치자 "side"가 들어가고 포커스가 남았다. 0.366.0의 결함이 고쳐졌다. Cancel로 닫았다.
- Git ▸ Uncommitted Changes ▸ Stash Changes…의 Message 칸은 높이 58이다. Cancel로 닫았다.
- 원격(origin)이 있는 저장소에서 두 모드의 Git ▸ Fetch가 켜져 있고, 원격이 없는 저장소에서는 두 모드 모두 꺼져 있었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
