# Search Everywhere 화면 연결

기준: [IntelliJ IDEA 2026.3 Search Everywhere](https://www.jetbrains.com/help/idea/2026.3/searching-everywhere.html). 이 문서는 코드와 단위 테스트에서 확인한 범위만 기록한다. Windows 설치본의 화면 클릭 검증은 아직 수행하지 않았다.

## 연결된 흐름

- 상단 검색, `Navigate > Search Everywhere`, `Shift` 두 번은 Desktop의 같은 중앙 팝업으로 들어간다. `Ctrl+N`, `Ctrl+Shift+N`, `Ctrl+Alt+Shift+N`, `Ctrl+Shift+A`는 각각 Classes, Files, Symbols, Actions 탭에서 시작한다.
- 처음 열면 이 작업 공간에서 실제 열었던 파일을 최근 목록으로 표시한다. All, Classes, Files, Symbols, Actions, Text 탭과 선택적 Git 탭을 제공한다. `Tab`/`Shift+Tab`으로 탭을 바꾸고 `Esc`로 취소한다.
- 파일·기호 종류 필터와 All Places 스위치(`Alt+N`, 팝업에서 `Shift` 두 번)를 제공한다. 검색 결과를 클릭하거나 `Enter`로 열고, Actions 이외 탭의 입력은 Find 도구창으로 보낼 수 있다.
- `/`로 설정을 검색하고 `/plugins`로 Plugins 설정을 연다. 설정 결과는 해당 설정 키를 중앙 Settings 화면에 전달해 가능한 경우 필드에 초점을 둔다.
- 비동기 검색마다 세대 번호와 취소 토큰을 사용한다. 이전 검색 결과는 화면이나 선택 목록을 덮지 못한다. 팝업을 닫으면 세션을 해제한다.

## 남은 차이: P0-SCREEN-003 부분 구현

- All Places는 현재 언어 서버가 반환한 외부 기호를 포함한다. 프로젝트 밖 파일과 라이브러리 파일 전체를 독자적으로 색인하지 않는다.
- Text 탭은 작업 공간 파일 600개, 개별 파일 256 KiB, 전체 읽기 16 MiB, 결과 120개로 제한한다. 큰 프로젝트의 전체 텍스트 검색은 Find 도구창에서 수행해야 한다.
- 최근 목록은 Rocketbrain에서 연 작업 공간 파일 기준이다. IntelliJ의 최근 프로젝트·파일 모델과 동일하지 않다.
- Git 탭은 현재 Git 인덱스의 로컬 브랜치·커밋 검색 경로를 사용한다. JetBrains의 Git 탭 상세 필터와 렌더링은 구현하지 않았다.
- Find 전송은 현재 검색어를 Code OSS Find in Files로 넘긴다. 원본의 현재 결과 집합 전송과 동일한지 설치본에서 검증되지 않았다.
- 검색 결과의 실제 팝업 위치·크기·키보드 동작과 원본 제품 간 시각·사용성 대조는 아직 남았다.

## 소스 검사

`test/search-everywhere-popup.test.js`, `test/desktop-workbench.test.js`, `test/desktop-keyboard-defaults.test.js`는 최근 항목·결과 선택·취소/오래된 응답·탭/필터/범위·설정 딥링크·키 라우팅을 검사한다.
