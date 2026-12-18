# Desktop 0.364.0 Git 메뉴의 Pull, Merge, Reset HEAD, Stash 대화상자

## 원본 기록

Git 저장소인 내 시험 프로젝트를 연 IntelliJ IDEA 2026.3에서 주 메뉴 Git의 행을 눌러 대화상자를 열고 읽었다. 옵션 목록에서 행을 골라 보기만 하고 모두 Cancel로 닫았다. Pull, Merge, Reset, Create Stash는 누르지 않았다.

- Pull…은 "Pull to <현재 브랜치>" 대화상자를 연다. 한 줄에 `git pull` 상자, 원격 저장소 콤보(origin), 브랜치 콤보(입력하면 후보가 나온다)가 붙어 있다. 아래 왼쪽에 ?와 Modify options 링크, 오른쪽에 Pull과 Cancel이 있다.
- Modify options는 "Add Pull Options" 목록을 연다. 행마다 설명과 Git 옵션이 있다: --rebase, --ff-only, --no-ff, --squash, --no-commit, --no-verify. 행을 고르면 체크가 붙고, 명령 줄 아래에 그 옵션이 지울 수 있는 태그로 생기며 대화상자가 늘어난다. 목록은 열린 채로 남는다. --rebase를 고르면 --ff-only, --no-ff, --squash, --no-commit이 꺼지고 --no-verify만 남는다.
- Merge…는 "Merge into <현재 브랜치>" 대화상자를 연다. `git merge` 상자와 브랜치 콤보(로컬과 원격 브랜치 목록), Modify options, Merge, Cancel이다. 옵션은 --no-ff, --ff-only, --squash, -m, --no-commit, --no-verify, --allow-unrelated-histories다. --no-ff를 고르면 --ff-only와 --squash가 꺼진다. -m을 고르면 태그 아래에 "Commit message:" 여러 줄 칸이 생기고 --no-commit이 꺼진다.
- Rebase…는 `git rebase`와 "branch or hash" 칸, 옵션 목록(다른 브랜치 고르기, --onto, --rebase-merges, --keep-empty, --root, 구분선, --interactive, --update-refs, --autosquash, --no-autosquash)이다. 칸이 비면 Rebase가 꺼져 있다. --onto를 고르면 새 base, 옛 base, 원본 브랜치 칸이 두 줄로 나온다.
- Reset HEAD…는 "Reset Head" 대화상자다. Git Root 콤보, Current Branch, Reset Type 콤보(Mixed, Soft, Hard), To Commit 칸(HEAD)과 Validate 버튼, Help, Reset, Cancel이 있다.
- Uncommitted Changes ▸ Stash Changes…는 "Stash" 대화상자다. Git Root 콤보, Current Branch, 여러 줄 Message 칸과 그 옆 기록 버튼, Keep index와 Include untracked 체크 상자, Help, Create Stash, Cancel이 있다.

## 바뀐 것

Git 메뉴의 Pull…, Merge…, Reset HEAD…와 Uncommitted Changes ▸ Stash Changes…가 켜졌다. 원본 자리의 대화상자를 열고, 고른 것으로 Git을 부른다.

- Pull…: 원격 저장소는 현재 브랜치가 따라가는 원격이 먼저 골라져 있고, 브랜치 칸에는 그 원격 브랜치 이름이 들어 있다. 브랜치 칸에 쓰면 고른 원격의 브랜치가 후보로 나온다. Modify options의 옵션은 태그가 되고, 태그의 ×로 지운다. 함께 쓸 수 없는 옵션은 목록에서 꺼진다. Pull을 누르면 `git pull`이 고른 옵션으로 돈다. --rebase가 없으면 병합으로 당긴다.
- Merge…: 브랜치 칸은 현재 브랜치 이름으로 시작하고, 로컬과 원격 브랜치가 후보로 나온다. -m을 고르면 Commit message 칸이 나오고, 그 칸이 비어 있는 동안 Merge가 꺼져 있다. 끝나면 Git 창의 브랜치 메뉴 Merge와 같은 알림을 띄운다.
- Reset HEAD…: Reset Type과 To Commit으로 `git reset`을 부른다. To Commit은 브랜치, 태그, 해시, HEAD~1 같은 이름을 받는다.
- Stash Changes…: Message, Keep index, Include untracked로 `git stash push`를 부른다. 메시지가 비면 Git이 붙이는 기본 메시지를 쓴다.
- 확장 쪽에서도 옵션을 다시 확인한다. 모르는 옵션, 두 번 고른 옵션, 함께 쓸 수 없는 옵션은 Git을 부르기 전에 거절한다.

## 원본과 다른 점과 내가 정한 것

- 옵션 목록의 설명은 Rocketbrain의 말로 썼다. 옵션 이름과 순서, 함께 쓸 수 없는 짝은 원본에서 본 대로다.
- --squash나 --no-commit으로 당기거나 병합하면 바뀐 것이 스테이징된 채로 남는다. 이때는 알림을 띄우지 않는다. 원본의 알림은 보지 않았다.
- Pull에서 원격 저장소가 없으면 원격 콤보가 비고 Pull이 꺼진다. 원본의 이 경우는 보지 않았다.
- Stash에서 넣을 변경이 없으면 그렇다고 알린다. 원본의 이 경우는 보지 않았다.
- Reset Head의 Validate와 Stash의 메시지 기록 버튼은 자리만 있고 꺼져 있다. 원본에서 누르지 않았다.
- Git Root 콤보에는 지금 저장소 하나만 있다.
- Rebase…와 Unstash Changes…는 아직 꺼져 있다. Rebase의 --onto 두 줄 배치까지 다음 단위에서 한다.

## 시험

- `test/desktop-git-window.test.js`: 실제 저장소에서 Pull 대화상자가 원격과 브랜치를 채우고, --rebase가 다른 옵션을 끄고, 태그로 지우고, --no-ff로 병합 커밋을 만드는 것. Merge의 -m이 메시지를 요구하고 그 메시지로 병합 커밋을 만드는 것. Reset Head의 칸과 Soft로 HEAD~1에 되돌리는 것. Stash가 메시지와 Include untracked로 작업 트리를 비우는 것.
- `test/git-log-data.test.js`: 모르는 옵션과 함께 쓸 수 없는 옵션, 빈 -m 메시지, 없는 원격을 거절하는 것. --squash 병합이 HEAD를 두고 스테이징하는 것. 넣을 변경이 없을 때 stash가 그렇다고 답하는 것.
- `test/desktop-workbench.test.js`: 두 모드의 Git 메뉴에서 네 행이 켜져 있고 Git 창의 동작을 부르는 것.

## 설치본 결과

설치한 0.364.0(커밋 2d81db43)을 시험용 Git 저장소로 열어 확인했다. 이 저장소는 같은 컴퓨터의 빈 저장소를 origin으로 두고, 다른 복제본에서 origin에 커밋 하나를 더 올려 둔 것이다.

- Database 모드의 Git ▸ Pull…이 "Pull to main" 대화상자를 열었다. 원격 칸은 origin, 브랜치 칸은 main이었다. Modify options가 링크 아래에 옵션 여섯 개를 열었다. --rebase를 고르자 태그가 생기고 --ff-only, --no-ff, --squash, --no-commit이 꺼졌다. 태그의 ×로 지운 뒤 --no-ff를 골라 Pull을 누르자 origin의 커밋을 병합 커밋으로 당겼고 "Pulled origin/main into main" 알림이 떴다.
- Git ▸ Merge…가 "Merge into main"을 열었다. -m을 고르자 태그와 Commit message 칸이 생기고 --no-commit이 꺼졌다. 브랜치 칸에 side를 쓰고 메시지가 빈 동안 Merge가 꺼져 있었다. 메시지를 쓰고 Merge를 누르자 그 메시지의 병합 커밋이 생기고 "Merged side to main" 알림이 Delete side 링크와 함께 떴다(링크는 누르지 않았다).
- Git ▸ Reset HEAD…가 Git Root, Current Branch, Reset Type, To Commit 칸의 "Reset Head"를 열었다. Soft와 HEAD~1로 Reset을 누르자 HEAD가 한 커밋 뒤로 가고 그 변경이 스테이징된 채 남았다.
- Git ▸ Uncommitted Changes ▸ Stash Changes…가 "Stash"를 열었다. 미추적 파일 하나를 만든 뒤 메시지를 쓰고 Include untracked를 켜고 Create Stash를 누르자 "On main: <메시지>" stash가 생기고 작업 트리가 비었다.
- Java 모드의 Git 메뉴에서도 Pull…, Merge…, Reset HEAD…가 켜져 있고 같은 대화상자를 열었다(Escape로 닫음).
- 원본과 다른 점: Merge의 Commit message 칸과 Stash의 Message 칸이 한 줄 높이다. 원본은 여러 줄이 보이는 높은 칸이다. 옵션을 골라 대화상자가 커질 때 원본은 윗변을 그대로 두고 아래로 늘어나지만 Rocketbrain은 가운데를 지키며 위아래로 늘어난다. 다음 단위에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. Git 메뉴는 Git 저장소가 열린 프로젝트에만 나오므로 이 집계(Git이 없는 시험 프로젝트)에는 들지 않는다.
