# Desktop 0.370.0 Compare with Revision…과 Compare with Branch or Tag…

## 원본 기록

IntelliJ IDEA 2026.3에서 Git이 추적하는 App.java를 편집기에 두고 Git ▸ Current File의 두 행을 눌렀다. 비교 화면만 열고 파일은 바꾸지 않았다. 열린 비교 탭은 닫았다.

- Compare with Revision…은 "File Revisions" 팝업(300x300)을 연다. 위에 제목, 그 아래 그 파일의 커밋 목록이 해시, 날짜, 작성자 세 칸으로 보이고, 첫 행이 골라져 있다. 아래에 "Commit message" 이름과 고른 커밋의 메시지를 보이는 읽기 전용 칸이 있다. Enter를 누르자 팝업이 닫히고, 파일 이름을 제목으로 한 비교 탭이 열렸다. 왼쪽은 그 커밋의 파일, 오른쪽은 지금 파일(Local)이다.
- Compare with Branch or Tag…는 "Select Branch to Compare" 팝업(350x400)을 연다. 제목 아래 "Search for branches and tags" 검색 칸과 Settings 버튼이 있고, 그 아래 Recent(feature ▸ login), Local, Remote, Tags 트리가 있다. Recent의 첫 브랜치가 골라져 있다. Enter를 누르자 feature/login의 파일과 지금 파일을 비교하는 탭이 열렸다. 왼쪽 머리는 브랜치 이름과 경로, 오른쪽은 "main (Local)"이다.
- 앞서 0.369.0에서 기록한 대로, 두 행은 탭 메뉴와 편집기 메뉴의 Git ▸에도 있다. 추적하지 않는 Flow3.java에서 Compare with Revision…은 꺼져 있고 Compare with Branch or Tag…는 켜져 있었다.

## 바뀐 것

- 두 모드의 Git ▸ Current File, 탭 메뉴와 편집기 메뉴의 Git ▸에서 Compare with Revision…과 Compare with Branch or Tag…가 Git이 추적하는 파일일 때 켜진다. 탭 메뉴에서는 그 탭의 파일을 다룬다.
- Compare with Revision…은 "File Revisions" 팝업을 연다. 그 파일의 커밋이 해시, 날짜, 작성자로 보이고, 고른 커밋의 메시지가 아래 칸에 나온다. 위아래 화살표로 고르고, Enter나 더블 클릭으로 그 커밋의 파일과 지금 파일을 비교한다.
- Compare with Branch or Tag…는 "Select Branch to Compare" 팝업을 연다. 검색 칸과 Recent, Local, Remote, Tags 트리가 있고, 브랜치나 태그를 누르거나 Enter를 치면 그 브랜치의 파일과 지금 파일을 비교한다. Escape는 팝업을 닫는다.
- 두 비교 모두 Git ▸ Current File ▸ Show Diff와 같은 비교 편집기를 쓰고, 탭 이름은 파일 이름이다.
- 비교 편집기가 앞에 있을 때 Git ▸ Current File과 VCS Operations 팝업은 그 오른쪽 파일을 다룬다. 0.368.0 설치본에서 Show Diff를 연 뒤 VCS Operations 팝업의 파일 행이 모두 꺼진 것을 보고 고쳤다.

## 원본과 다른 점과 내가 정한 것

- 팝업은 편집기 영역의 가운데에 놓는다. 원본은 편집기 가까이에 띄웠지만 정확한 규칙은 보지 않았다.
- Select Branch to Compare의 Settings 버튼은 무엇이 들었는지 기록하지 않아 꺼 두었다.
- 추적하지 않는 파일에서 원본은 Compare with Branch or Tag…를 켜지만, 여기서는 추적하는 파일에서만 켠다.
- 비교 편집기의 양쪽 머리(해시, 브랜치 이름, Local)와 "1 file" 표시는 Code OSS의 비교 편집기 그대로라 원본과 다르다.
- File Revisions의 커밋은 400개까지 보인다.
- DataGrip에서는 두 행을 누르지 않았다. IntelliJ IDEA와 같은 팝업을 쓴다고 보았다.

## 시험

- `test/desktop-git-window.test.js`: 실제 저장소에서 File Revisions 팝업의 크기, 제목, 커밋 행과 메시지, Enter로 그 커밋과 비교하는 것. Select Branch to Compare 팝업의 크기와 검색 칸, 꺼진 Settings, Escape로 닫는 것, "login"을 쳐서 Enter로 feature/login과 비교하는 것.
- `test/desktop-workbench.test.js`: 두 모드의 Current File, 탭 메뉴, 편집기 메뉴에서 두 행이 추적하는 파일일 때만 켜지고 Git 창의 동작을 부르는 것. 비교 편집기가 앞에 있을 때 VCS Operations 팝업이 오른쪽 파일을 따르는 것.
- 관련 시험 16개 파일 555개가 통과했다.

## 설치본 결과

설치한 0.370.0(커밋 c32130c9)을 시험 저장소 qa-0364/work로 열어 확인했다.

- Database 모드에서 first.sql을 열고 Git ▸ Current File ▸ Compare with Revision…을 누르자 편집기 가운데에 "File Revisions" 팝업(300x300)이 떴다. 그 파일의 커밋 하나가 해시, 날짜, 작성자로 보이고 첫 행이 골라져 있으며, 아래 "Commit message" 칸에 그 메시지가 나왔다. Enter를 누르자 팝업이 닫히고 그 커밋과 지금 파일을 비교하는 "first.sql" 비교 편집기가 열렸다.
- 비교 편집기가 앞에 있는 채로 Compare with Branch or Tag…를 누르자 "Select Branch to Compare" 팝업이 떴다. 검색 칸에 m, a, i, n을 치자 Local의 main과 Remote의 origin/main이 남고 main이 골라졌으며, Enter로 main의 파일과 비교하는 탭이 새로 열렸다.
- Java 모드 편집기 메뉴의 Git ▸에서도 두 행이 켜져 있었고, Compare with Revision…이 같은 팝업을 열었다. Escape로 닫혔다.
- 다른 점: Select Branch to Compare 맨 위에 "HEAD (Current Branch)" 행이 있고 그 행이 처음 골라져 있었다. 원본에는 이 행이 없고 Recent의 첫 브랜치가 골라져 있다. Git 창의 브랜치 트리를 그대로 써서 생긴 차이로, 다음 버전에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
