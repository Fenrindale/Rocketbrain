# 0.559.0 도구 창의 배치 설정, Switcher의 파일, More Tool Windows의 검색

`Settings > Appearance & Behavior > Appearance`에서 값만 보이던 다섯 항목이 IntelliJ IDEA 2026.3과 DataGrip 2026.3처럼 동작한다. 모두 처음에는 꺼져 있고, 켜면 열려 있는 창에 바로 적용된다.

## 도구 창 배치

- `Side-by-side layout on the left`, `Side-by-side layout on the right`: 한쪽의 [두 자리](desktop-05550-tool-window-places.md)에 있는 창이 위아래가 아니라 좌우로 선다. 첫째 자리가 왼쪽, 둘째 자리가 오른쪽이다. 두 창은 저마다 폭이 있고 그쪽의 폭은 둘의 합이다. 하나를 닫으면 남은 창은 자기 폭으로 돌아간다. 둘째 자리의 창은 처음에 340px이다.
- `Widescreen tool window layout`: 왼쪽과 오른쪽 도구 창이 창 전체 높이를 쓰고, 아래쪽 도구 창은 그 사이에 선다.
- `Remember size for each tool window`: 도구 창마다 마지막 크기로 열린다. 왼쪽과 오른쪽은 폭, 아래쪽은 높이다. 크기가 아직 없는 창은 그쪽의 지금 크기를 쓰고, 위아래로 함께 열린 두 창은 첫째 창의 폭을 쓴다. 꺼져 있으면 지금까지처럼 한쪽의 창들이 크기 하나를 함께 쓴다.
- 크기는 IntelliJ IDEA 모드와 DataGrip 모드마다 따로 기억한다. 기본 배치로 되돌리면 기억한 크기도 지운다.

## 창 제목

- 제목은 `프로젝트 – 파일 이름`이다. 지금까지는 파일 이름이 앞에 있었고 뒤에 프로그램 이름이 붙었다.
- `Always show full path in window header`를 켜면 파일 이름 대신 전체 경로가 나온다.
- 이 항목은 Code OSS 설정 `window.title`을 쓴다. 직접 정한 제목이 있으면 그대로 두지만, 항목을 껐다 켜면 위의 두 형식 가운데 하나로 바뀐다.
- `Window` 메뉴의 열린 창 목록에는 프로젝트 이름만 나온다.

## Switcher와 Recent Files

- `Ctrl+Tab`의 Switcher가 파일마다 형식 아이콘과 Git 상태의 색, `File Colors`의 배경색을 보인다. Recent Files에는 이미 있었다.
- 같은 이름의 파일이 둘 이상이면 이름 뒤에 폴더가 회색으로 붙는다. `settings.properties core`, `Main.java web\src\web`처럼 프로젝트 폴더에서 시작하는 경로다.

## More Tool Windows

- 목록에서 글자를 치면 위에 입력 칸이 나오고 그 글자가 든 줄만 남는다. 그 글자로 시작하는 줄이 선택된다. `r`을 치면 Bookmarks, Run, Hierarchy, Learn이 남고 Run이 선택된다.
- 맞는 줄이 없으면 글자가 빨갛게 되고 `Nothing to show`가 나온다. 목록의 크기는 그대로다.
- Escape는 먼저 글자를 지우고, 한 번 더 누르면 목록을 닫는다.

## 원본과 다르거나 확인하지 못한 것

- 원본의 Switcher는 Java 파일의 아이콘을 클래스, 인터페이스, enum, record, annotation으로 나눈다. Rocketbrain은 모두 Java 파일 아이콘을 쓴다.
- 폴더가 여럿인 작업 영역에서는 경로 앞에 폴더 이름이 붙는다. 프로젝트 폴더 바로 아래의 파일은 그 폴더 이름을 보인다. 원본에서는 두 경우를 보지 못했다.
- 아래쪽에 함께 열린 두 창의 높이를 원본이 어떻게 기억하는지는 보지 못했다. Rocketbrain은 첫째 창의 높이를 쓴다.
- 나란히 선 두 창의 머리글은 위아래로 설 때와 같이 22px이다.
- 화면으로 대조한 것은 IntelliJ IDEA다. DataGrip은 같은 설정 화면이 있는 것만 확인했다.

## 설치본 확인

이 버전은 0.562.0과 함께 묶어 공개한다. [Windows x64 빌드 52878697455](https://github.com/Fenrindale/Rocketbrain/actions/runs/52878697455)의 격리 설치본에서 IntelliJ IDEA 모드 54건, DataGrip 모드 15건, 모두 **69건**을 확인했다. 나란히 놓기와 크기 기억, 넓은 화면 배치, 창 제목의 이름과 경로, Switcher의 아이콘·Git 색·폴더 이름, More Tool Windows에서 글자로 찾기를 검사했다.
