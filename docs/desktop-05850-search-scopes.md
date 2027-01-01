# 0.585.0 검색 범위

Find in Files, Find Usages, Inspect Code와 분석 창의 Scope 목록에서 꺼져 있던 줄이 동작한다. 줄의 이름, 순서, 찾는 것은 IntelliJ IDEA 2026.3에서 확인한 대로다.

## 범위

| 줄 | 찾는 곳 |
| --- | --- |
| All Places | 프로젝트, 라이브러리와 JDK의 소스, 스크래치. DataGrip에서는 프로젝트, 붙인 폴더, 스크래치 |
| Project Files | 프로젝트의 모든 파일. Git이 무시하는 파일도 들어가고, 빌드가 만든 폴더와 제외한 폴더는 빠진다 |
| Project and Libraries | 프로젝트와 라이브러리와 JDK의 소스 |
| Project Files Excluding Git-ignored | Git이 무시하는 파일을 뺀다. `.gitignore`에 적혀 있어도 추적하는 파일은 남는다 |
| Project Files Tracked by Git | Git이 추적하는 파일만 |
| Attached Directories (DataGrip) | 파일 창에 붙인 폴더 |
| Selected directory (DataGrip) | 파일 창에서 고른 폴더 |
| Recently Viewed Files | 최근에 연 파일 |
| Recently Changed Files | 최근에 고친 파일 |
| Class Hierarchy | 고른 클래스와 그 아래 클래스들의 몸통 |
| All Changed Files | 커밋하지 않은 파일 전체. Git이 추적하지 않는 새 파일은 빠진다 |
| Only changes uncommitted to VCS in all files | 바뀐 줄만 |
| Only changes uncommitted to VCS in file … | 지금 파일의 바뀐 줄만. 저장하지 않은 글도 본다 |

- Git 줄은 Git 저장소가 있을 때만, Production과 Test 줄은 시험 소스 루트가 있을 때만 나온다.
- **Class Hierarchy**를 고르면 클래스를 묻는다. 취소하면 범위는 그대로다.
- Git이 필요한 범위는 신뢰한 프로젝트에서만 쓴다.

## 라이브러리에서 찾기

- `Find in Files`의 All Places와 Project and Libraries, `Search Everywhere`의 Text 탭에서 찾는다.
- 프로젝트에서 찾은 것이 먼저 나오고, 라이브러리에서 찾은 줄은 다른 바탕색으로 이어진다. 위치는 `crates-1.jar!/crates.properties`처럼 적는다.
- `-sources.jar`, 프로젝트에 지정한 소스, JDK의 `lib/src.zip`, JAR 안의 글 파일을 읽는다. 소스가 없는 클래스는 찾지 않는다.
- Enter는 Java 엔진의 클래스로 연다. 엔진이 모르거나 줄이 다르면 읽기 전용 글로 연다.
- 새로 치거나 창을 닫으면 검색을 바로 멈춘다.
- `Replace in Files`는 라이브러리를 바꾸지도 찾지도 않는다.

## Search Everywhere

- All이 아닌 탭에서 Shift를 두 번 누르면 All 탭으로 간다. All에서는 지금처럼 **Include non-project items**를 켜고 끈다.
- 다른 탭에서 아무것도 못 찾으면 **Use Find in Files (Ctrl+Shift+F)**가 나오고, 누르면 친 글로 Find in Files를 연다.

## 원본과 다른 것

- Class Hierarchy의 클래스 고르기는 파일의 바깥 클래스만 보여 준다. 안쪽 클래스는 고를 수 없다.
- Inspect Code는 `Only changes…`에서 바뀐 파일 전체를 검사한다. 바뀐 줄만 고르지 않는다.
- Find Usages에서는 All Places, Project and Libraries, Class Hierarchy가 아직 꺼져 있다.
- 라이브러리에서 찾는 파일 하나의 크기에는 한도가 있어 아주 큰 글은 건너뛴다.

## 확인하지 못한 것

- 원본에서 Shift 두 번의 실제 키. 원본의 동작 이름으로 부른 결과를 따랐다
- 원본 DataGrip의 Attached Directories와 Selected directory가 찾는 것
- 원본의 Recently Changed Files가 담는 파일의 수와 기간

## 설치본 확인

이 버전은 0.587.0과 함께 묶어 공개한다. [Windows x64 빌드 53159234061](https://github.com/Fenrindale/Rocketbrain/actions/runs/53159234061)의 격리 설치본, 실제 Java 엔진과 이 컴퓨터의 Git에서 **19건**을 확인했다. Find in Files의 범위, 바뀐 줄만 찾기, 클래스 계층, 라이브러리와 JDK 소스의 결과, Search Everywhere에서 그리로 가는 길을 검사했다.
