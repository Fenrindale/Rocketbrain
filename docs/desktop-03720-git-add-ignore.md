# Desktop 0.372.0 Git의 Add와 Add to .gitignore

## 원본 기록

IntelliJ IDEA 2026.3의 시험 프로젝트에서 Git이 추적하지 않는 파일 하나로 Add와 Add to .gitignore ▸를 한 번씩 눌러 보고, 누른 직후 저장소를 원래대로 되돌렸다. DataGrip 2026.3에서는 추적하지 않는 파일을 열어 Git ▸ Current File을 펼쳐 보기만 했다.

- Add는 창을 띄우지 않는다. 누르자마자 파일이 Git의 인덱스에 들어가고(상태가 추적 안 함에서 추가됨으로 바뀜) 파일 이름 색이 바뀐다.
- 추가만 되고 아직 커밋되지 않은 파일의 Git ▸에는 Commit File…과 Add가 켜져 있고, Add to .gitignore ▸와 Annotate with Git Blame은 없다. Show Diff, Compare with Revision…, Show History, Show Current Revision은 꺼져 있고 Compare with Branch or Tag…와 Rollback…은 켜져 있다.
- Add to .gitignore ▸를 펼치면 .gitignore와 .git/info/exclude 두 행이 나온다.
- .git/info/exclude를 누르자 창 없이 그 파일 끝에 저장소 루트부터의 경로를 슬래시로 시작해 한 줄 덧붙였고, 그 파일을 편집기의 새 탭으로 열었다.
- DataGrip의 Git ▸ Current File도 추적하지 않는 파일에서 Commit File…, Add(Ctrl+Alt+A), Add to .gitignore ▸를 보여 준다.
- Select Branch to Compare에는 HEAD (Current Branch) 행이 없고, Recent에 지금 브랜치가 없으며, Recent의 첫 브랜치가 골라져 있다. 0.370.0 설치본에서 찾은 차이다.

## 바뀐 것

- Git ▸ Current File, 탭 메뉴와 편집기 메뉴의 Git ▸, Project 창과 Files 창 메뉴의 Git ▸에서 Add가 켜진다. Git이 추적하지 않는 파일과, 추가만 되고 커밋되지 않은 파일에서 켜진다. 누르면 그 파일을 Git에 추가한다.
- 편집기에서 Ctrl+Alt+A가 같은 일을 한다. 비교 편집기에서는 원래대로 오른쪽 변경을 받아들인다.
- VCS Operations 팝업의 Add to VCS가 같은 파일에서 켜진다.
- Add to .gitignore ▸가 두 원본 모두에서 추적하지 않는 파일에 나오고, 펼치면 .gitignore와 .git/info/exclude가 있다. 누르면 그 파일 끝에 슬래시로 시작하는 경로를 한 줄 적고 그 파일을 편집기에 연다.
- 추가만 된 파일은 이제 추적하는 파일로 치지 않는다. 그래서 Show Diff, Show History, Compare with Revision…은 꺼지고 Annotate와 Add to .gitignore는 나오지 않는다.
- Select Branch to Compare에서 HEAD (Current Branch) 행을 없애고, Recent에서 지금 브랜치를 빼고, Recent의 첫 브랜치를 골라 둔다.

## 원본과 다른 점과 내가 정한 것

- .gitignore 행은 원본에서 눌러 보지 않았다. 저장소 루트의 .gitignore에 같은 모양으로 적고, 없으면 만든다. 원본이 어느 .gitignore를 고르는지는 아직 보지 않았다.
- 경로에 *, ?, [, ], \처럼 Git이 무늬로 읽는 글자가 있으면 앞에 \를 붙여 그 파일만 가리키게 했다. 원본에서는 그런 이름을 시험하지 않았다.
- 파일 끝에 줄바꿈이 없으면 줄바꿈을 먼저 넣는다.
- 저장소 밖의 파일과 경로는 받지 않는다.
- Add에 꺼짐 표시가 붙는 폴더 행과 Commit File…, Commit Directory…, Show Current Revision, Rollback…, Show History for Selection…은 아직 꺼져 있다.
- 추가된 파일의 Compare with Branch or Tag…와 Rollback…은 원본에서 켜져 있지만 여기서는 아직 꺼져 있다.

## 시험

- 메뉴 시험: 두 모드의 Git ▸ Current File에서 Add와 Add to .gitignore가 추적함, 추적 안 함, 추가됨에 따라 켜지고 숨는 것, Add to .gitignore ▸의 두 행과 각 행이 부르는 일.
- 탭 메뉴와 Project 창, Files 창 메뉴에서 추적하지 않는 파일은 Add와 Add to .gitignore가 켜지고, 추가된 파일은 Add만 켜지는 것.
- 확장이 추적 안 함과 추가됨을 나누어 알리는 것.
- 관련 시험 18개 파일 570개가 통과했다.
- 브라우저 시험: Add가 새 파일을 인덱스에 넣고, .git/info/exclude에 무늬 글자를 막은 한 줄을 적어 Git이 그 파일을 무시하며, .gitignore에 한 줄을 적고, 저장소 밖의 경로는 거절하는 것. Select Branch to Compare에 HEAD 행이 없고 Recent의 첫 브랜치가 골라지는 것.
- Ctrl+Alt+A가 비교 편집기가 아닌 편집기에서 Add를 부르는 것과 VCS Operations의 Add to VCS.

## 설치본 결과

설치한 0.372.0(커밋 bb6b3ac4)을 시험 저장소 qa-0364/work로 열어 확인했다.

- Java 모드 Project 창에서 추적하지 않는 loose3.sql의 Git ▸는 Commit File…(꺼짐), Add, Add to .gitignore ▸로 시작했다. Add를 누르자 창 없이 loose3.sql이 인덱스에 들어갔다(git status의 A).
- 추가된 loose3.sql의 Git ▸에는 Commit File…(꺼짐), Add가 있고 Add to .gitignore와 Annotate는 없었다. Show Diff, Compare with Revision…, Show History, Show Current Revision은 꺼져 있었다.
- loose4.sql의 Add to .gitignore ▸에는 .gitignore와 .git/info/exclude가 있었다. .git/info/exclude를 누르자 그 파일 끝에 "/loose4.sql"이 한 줄 붙고, 그 파일이 "exclude" 탭으로 커서 1:1에서 열렸다.
- 편집기에 연 추적하지 않는 loose5.sql에서 Ctrl+Alt+A를 누르자 그 파일이 추가되었고 편집기에 글자가 들어가지 않았다. 그 상태의 VCS Operations에서 Add to VCS Ctrl+Alt+A가 켜져 있었다.
- first.sql의 Select Branch to Compare에는 HEAD 행이 없고 Recent의 main이 골라져 있었으며 Local, Remote가 이어졌다.
- Database 모드에서 추적하지 않는 loose6.sql을 열고 Git ▸ Current File을 펼치자 Commit File…(꺼짐), Add, Add to .gitignore ▸가 있었다. Add to .gitignore ▸ .gitignore를 누르자 저장소 루트에 .gitignore가 생겨 "/loose6.sql"이 적히고 새 탭으로 열렸다.
- 시험한 파일과 .gitignore, exclude는 확인 뒤 되돌렸다.
- 다른 점: 추가된 파일과 추적하지 않는 파일의 Compare with Branch or Tag…는 원본에서 켜져 있지만 여기서는 꺼져 있다. 추가된 파일의 Rollback…은 0.373.0에서 켠다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
