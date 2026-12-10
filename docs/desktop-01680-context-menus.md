# Desktop 0.168.0 컨텍스트 메뉴

0.168.0은 오른쪽 클릭 메뉴를 원본의 구조로 바꾼 버전이다. 기준은 [컨텍스트 메뉴 기록](original-context-menus-20261210.md)이다. 0.167.0 설치본에서 찾은 메인 메뉴 결함도 고쳤다.

## 바뀐 점

기록한 네 곳의 메뉴를 원본과 같은 행, 구분선, 하위 메뉴 순서로 보여 준다.

| 자리 | Java 모드 (IntelliJ IDEA) | Database 모드 (DataGrip) |
| --- | --- | --- |
| 편집기 본문 | 102행 | 75행 |
| 편집기 탭 | 27행 | 28행 |
| 트리 1 | Project 창의 파일, 88행 | Database Explorer의 데이터 소스, 108행 |
| 트리 2 | Project 창의 폴더, 72행 | Files 창의 파일, 50행 |

행 수는 하위 메뉴 안의 행까지 센 것이다.

- 원본 기록은 글자를 선택하지 않은 상태였다. 원본 편집기는 글자를 선택하면 Paste 앞에 Cut과 Copy를 보여 준다. Rocketbrain도 선택이 있을 때만 이 두 행을 보여 준다. 이 두 행은 선택한 상태의 원본 기록이 아직 없어서 원본 키맵과 메인 메뉴의 Edit 순서를 따랐다.
- 트리 메뉴는 기록한 종류의 항목에만 쓴다. 예를 들어 Project 창의 파일과 폴더, Database Explorer의 데이터 소스다. 스키마나 표 같은 다른 항목의 메뉴는 그대로 두었다. 이 자리는 다음 기록 단위에서 맞춘다.
- 기록한 자리에서는 원본에 없는 Rocketbrain 행과 Code OSS 행을 뺐다. Project 창 파일 메뉴의 Open Project File in Right Split은 원본 이름인 Open in Right Split 행으로 옮겼다.

## 행과 동작

각 행은 메인 메뉴와 같은 순서로 동작을 찾는다.

1. 같은 자리의 기존 메뉴에 제목이 같은 동작이 있으면 그 동작을 쓴다. 같은 하위 메뉴 안에 있는 것을 먼저 고른다.
2. 없으면 원본 단축키가 Rocketbrain에서 실행하는 명령을 쓴다. 트리 메뉴에서는 그 트리 항목에 쓸 수 있는 명령일 때만 쓴다. 단축키가 없는 행은 하나씩 맞춘 표를 쓴다. 예를 들어 탭 메뉴의 Close Other Tabs는 다른 편집기 닫기, 데이터 소스 메뉴의 Properties는 Data Sources and Drivers 창을 연다.
3. 편집기와 탭 메뉴에서는 다른 메뉴에 있는 같은 제목의 동작도 찾는다.
4. 그래도 없으면 행을 비활성으로 보여 준다.

## 메인 메뉴 수정

0.167.0 설치본에서 찾은 차이를 고쳤다.

- File > Open…이 보이지 않았다. 같은 이름의 Code OSS 행이 macOS에서만 보이는 행인데 그 행을 골랐다. 이제 제목이 같으면 Rocketbrain 동작을 먼저 고른다. Java 모드는 프로젝트 열기, Database 모드는 DataGrip 프로젝트 열기를 실행한다.
- View > Appearance > Compact Mode가 Enter Compact Mode로 보였다. 원본은 상태와 상관없이 Compact Mode다. 이제 기록한 행 이름이 Enter나 Exit로 시작할 때만 상태에 따라 이름을 바꾼다.
- Window > Editor Tabs > Maximize Editor/Normalize Splits가 Code OSS의 Unmaximize Group으로 보였다. 이제 기록한 이름을 그대로 쓴다.
- 편집기가 열려 있으면 Window > Active Tool Window > Resize가 사라졌다. 원본의 편집기 상태 기록에서 이 하위 메뉴를 열지 않았는데, 생성 과정이 편집기 없는 상태에만 있는 행으로 봤다. 한쪽 상태에서만 열어 본 하위 메뉴는 두 상태에 같은 행이 있는 것으로 본다.
- Recent Projects에 Code OSS의 Reopen Closed Editor, More, Clear Recently Opened가 있었고 Manage Projects…가 없었다. 이제 최근 프로젝트 목록 뒤에 Manage Projects…만 있다. 누르면 최근 프로젝트 선택 창이 열린다.
- Java 편집기를 열어도 Navigate > File Structure, Super Method, Call Hierarchy 같은 행이 비활성이었다. 메뉴 막대는 창 전체의 상태로 행을 켜고 끄는데, 이 행들은 편집기 안에서만 보이는 언어 정보로 조건을 걸었다. 이제 활성 편집기의 언어, 파일 형식, 확장자를 창 상태에도 두고 메인 메뉴 행이 그것을 읽는다.

## 남은 차이

- 도구 창 머리글, 결과 표, 탭 바 빈 곳 같은 다른 자리의 메뉴는 아직 기록하지 않았다.
- 비활성 행은 해당 기능을 만들 때 하나씩 연결한다.
- 글자를 선택한 상태의 원본 편집기 메뉴를 기록해서 Cut과 Copy 자리를 확인해야 한다.

## 설치본 결과

설치본에서 확인한 뒤 적는다.
