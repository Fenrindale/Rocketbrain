# Rocketbrain Desktop 작업창과 업데이트

Rocketbrain Desktop 0.6.0-preview.1은 Windows x64 시험판이다. 내장 확장은 0.180.7이다. 앱에서 Java와 Database 모드를 선택하면 왼쪽 도구 버튼과 도킹 구성이 바뀐다. [Desktop 작업 범위](desktop-profile.md) · [화면별 키맵](desktop-keymap.md)

| 영역 | Java 모드 | Database 모드 |
| --- | --- | --- |
| 상단 | Build, Run, Debug, Test, Java Setup | 연결 추가, SQL 콘솔, 실행, 커밋, 롤백 |
| 왼쪽 | Project, Version Control, Structure, Output, Run, Debug, Problems, Terminal, More Tools | Database Explorer, Query Results, Files, More Tools |
| 중앙 | Java 편집기 또는 프로젝트 시작 화면 | SQL 콘솔과 데이터 편집 |
| 오른쪽 | 파일 구조 | 작업 파일 탐색 |
| 하단 | 실행, 디버그, 오류, 터미널 도구 | 쿼리 결과와 편집 |

모드 도구창은 왼쪽 버튼으로 열고 닫을 수 있다. **More Tools**에서 현재 모드의 도구창을 고른다. Java 빌드는 상단 **Build**에서 시작하며 Maven·Gradle 작업 로그는 **Terminal**에서 확인한다. **Output**은 기존 출력 채널을 연다. [왼쪽 도구창 관찰 및 확인 기준](desktop-left-tool-windows.md)

## 작업 시작 흐름

프로젝트가 없으면 Java Setup의 **Open Project…**에서 기본 폴더 선택 창을 연다. 새 프로필에서는 왼쪽 Project와 Java Projects부터 사용하고 Spring & JPA Analysis, Kotlin Coroutines, SSH Workspace, Docker는 제목을 눌러 펼친다. Java의 오른쪽 파일 구조는 왼쪽 **Structure**로 연다.

격리된 개발 빌드에서 폴더 선택 창, 보조 도구 펼치기, Java·Database 전환 뒤 Structure의 열림과 닫힘 상태를 확인했다. [작업창 회귀 검사](../test/desktop-workbench.test.js) · [Java 설정 회귀 검사](../test/desktop-java-runtime.test.js)

## Java 첫 실행

Java 프로젝트를 열면 사용 가능한 독립 JDK와 Java 엔진을 확인한다. 이미 설치된 런타임을 사용할 수 있으면 엔진을 시작한다. 설정이 필요하면 상단 **Java Setup**에서 현재 상태를 확인하고 JDK 위치를 선택하거나 관리형 런타임 설치를 요청할 수 있다. 런타임 다운로드는 설정 화면에서 요청한 경우에 시작한다.

## GitHub Releases 업데이트

여러 작업 흐름을 확장하는 배포는 `0.3.0`처럼 마이너 버전을 올린다. Windows 시험판은 같은 버전 계열에 `-preview.N`을 붙인다.

상단 **Check for Updates** 또는 Help의 **Check for Rocketbrain Updates**로 확인한다. 현재 앱의 버전과 같은 배포 채널에서 더 높은 Windows x64 버전이 있으면 다운로드를 선택할 수 있다. 다운로드 파일은 릴리스의 설치 파일 이름·크기·SHA-256과 대조한다. 확인이 끝난 후 **Quit & Install**을 선택하면 Windows 설치 화면이 열린다. 시험판의 서명 상태는 설치 전에 표시한다. [Rocketbrain Releases](https://github.com/Fenrindale/Rocketbrain/releases) · [GitHub release 자산 메타데이터](https://docs.github.com/en/rest/releases/assets)

0.1.0-preview.1에서 처음 올라올 때는 앱을 닫고 GitHub Release의 새 설치 파일을 실행한다. 같은 위치에 설치하면 앱 데이터 경로를 계속 사용한다.

패키지 빌드는 설치 파일과 `RocketbrainDesktop-<version>-win32-x64-update.json`을 함께 생성한다. 두 파일은 해당 소스 커밋의 `desktop-v<version>` 릴리스에 제공한다. 시험판에는 시험판 태그와 GitHub prerelease 표시를 사용한다.

Windows 설치 파일은 [0.6.0-preview.1 릴리스](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.6.0-preview.1)에서 받는다. [Windows 키보드·DB 검증](desktop-keymap-060-verification.json)과 [왼쪽 도구창 실행 기록](desktop-left-tool-windows-verification.json)에 시험 범위가 있다.

IntelliJ IDEA와 DataGrip에서 확인한 조작과 작업 영역은 [화면 관찰과 구현 기준](desktop-interface-observations.md)에 기록한다.
