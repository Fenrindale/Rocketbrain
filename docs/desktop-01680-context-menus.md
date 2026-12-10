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

- 편집기 메뉴는 글자를 선택한 상태도 따로 기록해서 따른다. 선택이 있으면 Cut, Copy, Find in Files, Search with Google이 더해지고, IDEA의 Analyze가 빠진다. DataGrip은 Edit as Table...과 Execute Selection as Single Statement도 더해진다. 자세한 차이는 [기록](original-context-menus-20261210.md#글자를-선택한-편집기)에 있다.
- 트리 메뉴는 기록한 종류의 항목에만 쓴다. 예를 들어 Project 창의 파일과 폴더, Database Explorer의 데이터 소스다. 스키마나 표 같은 다른 항목의 메뉴는 그대로 두었다. 이 자리는 다음 기록 단위에서 맞춘다.
- 기록한 자리에서는 원본에 없는 Rocketbrain 행과 Code OSS 행을 뺐다. Project 창 파일 메뉴의 Open Project File in Right Split은 원본 이름인 Open in Right Split 행으로 옮겼다.

## 행과 동작

각 행은 메인 메뉴와 같은 순서로 동작을 찾는다.

1. 같은 자리의 기존 메뉴에 제목이 같은 동작이 있으면 그 동작을 쓴다. 같은 하위 메뉴 안에 있는 것을 먼저 고른다.
2. 없으면 원본 단축키가 Rocketbrain에서 실행하는 명령을 쓴다. 트리 메뉴에서는 그 트리 항목에 쓸 수 있는 명령일 때만 쓴다. 단축키가 없는 행은 하나씩 맞춘 표를 쓴다. 예를 들어 탭 메뉴의 Close Other Tabs는 다른 편집기 닫기, 데이터 소스 메뉴의 Properties는 Data Sources and Drivers 창을 연다.
3. 편집기와 탭 메뉴에서는 다른 메뉴에 있는 같은 제목의 동작도 찾는다.
4. 그래도 없으면 행을 비활성으로 보여 준다.

원본의 오른쪽 클릭 메뉴는 쓸 수 없는 행도 비활성으로 보여 준다. 그래서 가져온 동작에 숨김 조건이 있으면 그 조건은 행을 숨기지 않고 비활성으로만 만든다. 예를 들어 Refactor > Introduce Variable은 글자를 선택하지 않으면 비활성이다.

Files 창 파일 메뉴의 Open in Right Split은 Files 창 전용 동작을 새로 만들어 연결했다. 처음에는 Project 창의 같은 동작에 연결했는데, 그 동작은 Project 창 항목만 받아서 오류가 났다.

## 메인 메뉴 수정

0.167.0 설치본에서 찾은 차이를 고쳤다.

- File > Open…이 보이지 않았다. 같은 이름의 Code OSS 행이 macOS에서만 보이는 행인데 그 행을 골랐다. 이제 제목이 같으면 Rocketbrain 동작을 먼저 고른다. Java 모드는 프로젝트 열기, Database 모드는 DataGrip 프로젝트 열기를 실행한다.
- View > Appearance > Compact Mode가 Enter Compact Mode로 보였다. 원본은 상태와 상관없이 Compact Mode다. 이제 기록한 행 이름이 Enter나 Exit로 시작할 때만 상태에 따라 이름을 바꾼다.
- Window > Editor Tabs > Maximize Editor/Normalize Splits가 Code OSS의 Unmaximize Group으로 보였다. 이제 기록한 이름을 그대로 쓴다.
- 편집기가 열려 있으면 Window > Active Tool Window > Resize가 사라졌다. 원본의 편집기 상태 기록에서 이 하위 메뉴를 열지 않았는데, 생성 과정이 편집기 없는 상태에만 있는 행으로 봤다. 한쪽 상태에서만 열어 본 하위 메뉴는 두 상태에 같은 행이 있는 것으로 본다.
- Recent Projects에 Code OSS의 Reopen Closed Editor, More, Clear Recently Opened가 있었고 Manage Projects…가 없었다. 이제 최근 프로젝트 목록 뒤에 Manage Projects…만 있다. 누르면 최근 프로젝트 선택 창이 열린다.
- Java 편집기를 열어도 Navigate > File Structure, Super Method, Call Hierarchy 같은 행이 비활성이었다. 메뉴 막대는 창 전체의 상태로 행을 켜고 끄는데, 이 행들은 편집기 안에서만 보이는 언어 정보로 조건을 걸었다. 이제 활성 편집기의 언어, 파일 형식, 확장자를 창 상태에도 두고 메인 메뉴 행이 그것을 읽는다.

## 남은 차이

- 결과 표, 스키마와 표 같은 다른 트리 항목의 메뉴는 아직 기록하지 않았다.
- 원본은 실행 행 이름에 파일 이름을 넣는다(Run 'observe.sql'). Rocketbrain은 Run Current File로 보인다.
- 비활성 행은 해당 기능을 만들 때 하나씩 연결한다.
- 거터, 도구 창 단추, 도구 창 머리글과 Options 메뉴는 [두 번째 기록 단위](original-context-menus-20261210.md#두-번째-단위-거터-탭-바-도구-창)에서 원본을 기록했고, 다음 버전에서 맞춘다.

## 첫 빌드의 결함

처음 빌드(커밋 e61e042b)의 설치본에서는 메뉴가 하나도 열리지 않았다. 메뉴를 만드는 동안 상태 표시줄 위젯 목록이 컨텍스트 키를 새로 만들고, 그 변경을 들은 트리가 다시 메뉴를 요청하면서 메뉴 만들기가 끝없이 되풀이됐다. 이번 버전에서 트리 메뉴도 기록대로 만들게 되면서 드러났다. 이제 메뉴를 만드는 중에 들어온 요청은 기존 행을 받는다. 시험 환경도 Code OSS처럼 키를 만들 때 바로 알리도록 바꿔서 같은 상황을 재현한다.

그 설치본에 같은 수정을 임시로 넣어 나머지를 미리 확인했다. 오른쪽 클릭 메뉴는 Java 모드에서 원본 35개 메뉴 중 32개가 같은 순서였고 289행 중 249행이 같은 자리에 있었다. Database 모드는 39개 중 35개, 261행 중 232행이었다. 남은 차이는 숨은 행과 Run 'observe.sql'의 일반 이름이었고, 숨은 행은 위 규칙으로 고쳤다.

## 설치본 결과

설치본에서 확인한 뒤 적는다.
