# Desktop 0.366.0 Git 메뉴의 Rebase 대화상자

## 원본 기록

Git 저장소인 내 시험 프로젝트를 연 IntelliJ IDEA 2026.3에서 주 메뉴 Git ▸ Rebase…를 열고 Modify options의 행을 골라 보았다. 모두 Escape와 Cancel로 닫았고 Rebase는 누르지 않았다.

- 아무것도 고르지 않으면 대화상자 폭이 495다. `git rebase` 상자와 "branch or hash" 안내가 있는 콤보 하나, ?와 Modify options, Rebase와 Cancel이다. 콤보가 비어 있는 동안 Rebase가 꺼져 있다.
- "Add Rebase Options" 목록: 다른 브랜치 고르기(옵션 이름 없음), --onto, --rebase-merges, --keep-empty, --root, 구분선, --interactive, --update-refs, --autosquash, --no-autosquash.
- 다른 브랜치 고르기만 고르면 한 줄에 "branch or hash"와 "source branch" 콤보가 나란히 선다. 폭은 565다.
- 다른 브랜치 고르기와 --onto를 함께 고르면 첫 줄이 `git rebase`, "--onto"와 물음표 표시, "new base (branch or hash)"가 되고, 둘째 줄에 "old base (branch or hash)"와 "source branch"가 선다. 폭은 630이다. 이 둘은 태그를 만들지 않는다.
- --root를 고르면 base 콤보가 꺼지고 그 콤보가 비어도 Rebase가 켜진다.
- --autosquash를 고르면 --no-autosquash가 꺼진다. --interactive만 고르면 꺼지는 행이 없다. --root, --keep-empty, --rebase-merges, --autosquash를 함께 고르면 고른 순서대로 태그 넷이 생긴다.
- 목록의 아직 고르지 않은 행을 마우스로 처음 누르면 고르지 않을 때가 있었다. 키보드 위아래와 Enter로 골랐다.

## 바뀐 것

Git 메뉴의 Rebase…가 켜졌다. 원본 자리의 Rebase 대화상자를 열고, 고른 것으로 `git rebase`를 부른다.

- base, new base, source branch 칸에 쓰면 로컬과 원격 브랜치, 태그가 후보로 나온다.
- 다른 브랜치 고르기는 source branch 칸을, --onto는 두 줄 배치를 만든다. 대화상자 폭은 원본처럼 495, 565, 630으로 바뀐다.
- --root는 base 칸을 끄고, 그때 Rebase는 base 없이 켜진다.
- --rebase-merges, --keep-empty, --root, --update-refs, --autosquash, --no-autosquash는 태그가 되어 Git에 그대로 간다. --autosquash와 --no-autosquash는 함께 고를 수 없다.
- 끝나면 Git 창의 브랜치 메뉴 Rebase처럼 "Rebased … on …" 알림을 띄운다. 충돌로 멈추면 Continue와 Abort가 있는 알림을 띄운다.
- Pull…과 Merge…, Rebase…가 같은 옵션 목록 부품을 쓴다. 목록에 구분선을 그릴 수 있게 했다.

## 원본과 다른 점과 내가 정한 것

- --interactive는 꺼진 행으로 두었다. 원본은 이 옵션으로 커밋별 편집 창을 연다. Rocketbrain의 Git 창에는 그 편집 창이 있지만 이 대화상자에서 부르는 길은 아직 없다.
- --onto만 고르고 다른 브랜치를 고르지 않았을 때의 배치는 원본에서 보지 않았다. 둘째 줄에 old base만 둔다.
- source branch 칸이 보일 때는 비어 있으면 Rebase를 끈다. 원본에서 base만 채우고 source branch를 비운 경우는 보지 않았다.
- --onto 옆 물음표 표시의 설명 글은 Rocketbrain의 말로 썼다. 옵션 목록의 설명도 그렇다.

## 시험

- `test/desktop-git-window.test.js`: 실제 저장소에서 Rebase 대화상자의 칸, 폭, 옵션 목록 순서, --root가 base를 끄고 Rebase를 켜는 것, --autosquash가 --no-autosquash를 끄는 것, 다른 브랜치와 --onto가 칸을 바꾸는 것, source branch를 main 위로 옮기는 것.
- `test/git-log-data.test.js`: 모르는 옵션(--interactive 포함)과 함께 쓸 수 없는 옵션, 없는 base를 거절하는 것. 다른 브랜치를 base 위로, --onto로 다른 커밋 위로 옮기는 것.
- `test/desktop-workbench.test.js`: 두 모드의 Git 메뉴에서 Rebase…가 켜져 있고 Git 창의 동작을 부르는 것.

## 설치본 결과

설치한 0.366.0(커밋 14d99a12)을 원격이 있는 시험 저장소로 열어 확인했다.

- Database 모드의 Git ▸ Rebase…가 "Rebase" 대화상자(너비 495)를 열었다. Modify options가 옵션 아홉 개를 열었고, --interactive는 꺼져 있었다.
- "Rebase a branch other than the current one"을 고르자 대화상자가 565로 넓어지고, "branch or hash" 칸 옆에 "source branch" 칸이 생겼다.
- 결함: 그 상태로 Base 칸에 글자를 치면 첫 글자 다음에 포커스가 칸을 떠났다. 입력할 때마다 칸들을 다시 붙였기 때문이고, 코드로 보면 칸이 하나일 때도 같다. 글자마다 칸을 다시 눌러 main과 side를 채웠다. Rebase를 누르자 side의 커밋이 main 위로 옮겨졌고 "Rebased side on main" 알림이 떴다. 다음 버전에서 칸 배치를 옵션이 바뀔 때만 하도록 고친다.
- --onto를 고르자 첫 줄이 git rebase | --onto(물음표 표시) | "new base (branch or hash)"가 되고, 둘째 줄에 "old base (branch or hash)"와 "source branch"가 왔다. 원본과 같은 배치다.
- Java 모드의 Git 메뉴에서도 Rebase…가 켜져 있고 같은 대화상자를 열었다(Escape로 닫음).
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
