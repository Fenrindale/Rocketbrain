# Desktop 0.174.0 IntelliJ IDEA 도구 창 막대

0.174.0은 IntelliJ IDEA 모드의 도구 창 막대 단추 구성을 IntelliJ IDEA 2026.3 기록에 맞춘다.

## 원본 기록

원본 IntelliJ IDEA를 격리 프로필로 숨은 데스크톱에 띄워 Maven 표본 프로젝트를 열고 도구 창 막대 단추의 자리를 읽었다(research/captures/original-context-menus-unit3-20261210/idea.json의 stripes).

| 자리 | IntelliJ IDEA | Rocketbrain 0.173.0 |
| --- | --- | --- |
| 왼쪽 위 | Project, Agent Sessions, Structure, More | Project, Structure, Commit, More Tools |
| 왼쪽 아래, 위부터 | Services, Terminal, Problems, Version Control | Build, Run, Find, Documentation, Terminal, Problems, Version Control, Git Log |
| 오른쪽 | Notifications, Maven | Notifications, Database Explorer, Maven, Gradle |

IntelliJ IDEA는 Run, Debug, Find 같은 도구 창을 처음 열 때 막대에 올리고, 그 뒤로는 프로젝트를 다시 열어도 남긴다. Commit은 Git 저장소가 열린 프로젝트에, Maven과 Gradle은 그 빌드를 쓰는 프로젝트에만 보인다.

## 바뀐 점

| 자리 | 0.173.0 | 0.174.0 |
| --- | --- | --- |
| 왼쪽 아래 | Build, Run, Find, Documentation, Terminal, Problems, Version Control, Git Log가 늘 보였다 | Services, Terminal, Problems, Version Control. Run, Debug, Find, Documentation, Git Log는 처음 연 뒤에 그 위에 붙고 프로젝트별로 기억한다 |
| Build 단추 | 도구 창 막대에 있었다(누르면 빌드) | 막대에서 뺐다. 원본처럼 툴바, Build 메뉴, Ctrl+F9로 빌드한다 |
| Commit | 늘 보였다 | Git 저장소가 열려 있거나 Commit 창이 열려 있을 때 보인다 |
| Maven, Gradle | 늘 보였다 | 프로젝트 폴더에 pom.xml이나 build.gradle(.kts)·settings.gradle(.kts)이 있을 때 보인다 |

막대에서 빠진 도구 창도 More Tools와 View > Tool Windows에서 그대로 열 수 있다.

## 내부 정리

rocketbrainTitlebar.ts가 크기 한도(1152 KiB)까지 373바이트만 남아, Clone Repository 대화 상자를 rocketbrainCloneRepository.ts로 옮겼다. 동작은 그대로다.

## 남은 차이

- Agent Sessions는 원본에 있지만 Rocketbrain에서 뺀 기능이라 단추가 없다.
- Database Explorer가 오른쪽 막대에 남아 있다. 기록한 IntelliJ IDEA는 이 프로젝트에서 Database 도구 창을 보이지 않았다.
- Project 밖 도구 창의 View Mode 하위 메뉴가 비활성이다.
- 원본 IntelliJ IDEA는 Version Control 창 안의 탭으로 Git 로그를 보인다. Rocketbrain은 Git Log를 따로 된 도구 창으로 둔다.

## 설치본 결과

CI 실행 48591111866(커밋 74ef74ad)의 설치 파일을 격리 폴더에 설치했다. 제품 0.174.0, 확장 0.305.33. 오프라인 시험은 4,718개 중 4,375개 통과, 338개 건너뜀, 5개 실패(이 PC의 Java 엔진 압축 해제 3개와 Project Space 2개, 이전과 같은 환경 문제)다.

Java 표본(pom.xml이 폴더 맨 위에 있고 Git 저장소는 없음)을 숨은 데스크톱에서 열고 CDP 입력으로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 왼쪽 위 | Project, Structure, More Tools |
| 왼쪽 아래, 위부터 | Services, Terminal, Problems, Version Control |
| 오른쪽 | Notifications, Database Explorer |
| Commit | 저장소가 없어 보이지 않음 |
| Alt+4로 Run 열기 | 왼쪽 아래 Services 위에 Run이 붙음 |
| 창 다시 불러오기 | Run이 그대로 남음(프로젝트별 기록) |
| File > New > Get from Version Control… | 옮긴 모듈에서 Clone Repository 창이 이전과 같은 모양으로 열림 |
| Database 모드 | 도구 창 자리는 0.173.0과 같음 |

결함: 프로젝트 폴더 맨 위에 pom.xml이 있는데 Maven 단추가 보이지 않았다. 같은 창에서 Maven 프로젝트 표시를 직접 켜면 Notifications 아래에 나타나므로 막대 쪽은 동작한다. 창이 막 열렸을 때 파일 검색이 빈 결과를 돌려준 것으로 보고, 0.175.0에서 폴더 맨 위 빌드 파일을 먼저 확인하고 시작 뒤 한 번 더 찾도록 고친다.
