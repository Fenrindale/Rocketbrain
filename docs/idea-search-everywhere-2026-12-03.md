# Search Everywhere 화면 연결

기준: [IntelliJ IDEA 2026.3 Search Everywhere](https://www.jetbrains.com/help/idea/2026.3/searching-everywhere.html). 이 문서는 코드와 단위 테스트에서 확인한 범위만 기록한다. Windows 설치본의 화면 클릭 검증은 아직 수행하지 않았다.

## 연결된 흐름

- 상단 검색, `Navigate > Search Everywhere`, `Shift` 두 번은 Desktop의 같은 중앙 팝업으로 들어간다. `Ctrl+N`, `Ctrl+Shift+N`, `Ctrl+Alt+Shift+N`, `Ctrl+Shift+A`는 각각 Classes, Files, Symbols, Actions 탭에서 시작한다.
- 처음 열면 이 작업 공간에서 실제 열었던 파일을 최근 목록으로 표시한다. All, Classes, Files, Symbols, Actions, Text 탭과 선택적 Git 탭을 제공한다. `Tab`/`Shift+Tab`으로 탭을 바꾸고 `Esc`로 취소한다.
- 파일·기호 종류 필터와 All Places 스위치(`Alt+N`, 팝업에서 `Shift` 두 번)를 제공한다. Text 탭 필터에서는 대소문자 일치, 전체 단어 일치, 정규식을 선택할 수 있다. 검색 결과를 클릭하거나 `Enter`로 열고, Actions 이외 탭의 입력은 Find 도구창으로 보낼 수 있다. Text 탭에서는 세 검색 옵션도 Find 도구창에 전달한다.
- `/`로 설정을 검색하고 `/plugins`로 Plugins 설정을 연다. 설정 결과는 해당 설정 키를 중앙 Settings 화면에 전달해 가능한 경우 필드에 초점을 둔다.
- 비동기 검색마다 세대 번호와 취소 토큰을 사용한다. 이전 검색 결과는 화면이나 선택 목록을 덮지 못한다. 팝업을 닫으면 세션을 해제한다.

## 남은 차이: P0-SCREEN-003 부분 구현

- 공식 문서의 Search Everywhere는 파일·액션·설정뿐 아니라 동의어 검색, 프로젝트 밖 절대 경로 파일 열기, 액션의 `Alt+Enter` 단축키 지정, 액션 약어, 수식 계산, URL 매핑 검색, Advanced Settings의 탭·Text 결과 설정을 다룬다. 현재 Rocketbrain 중앙 팝업 소스에는 이 흐름들의 전용 처리와 결과 UI가 없다. 별도 Code OSS 화면의 가능성과 Rocketbrain 팝업 구현을 혼동하지 않는다.
- All Places는 현재 언어 서버가 반환한 외부 기호를 포함한다. 프로젝트 밖 파일과 라이브러리 파일 전체를 독자적으로 색인하지 않는다.
- Text 탭은 작업 공간 파일 600개, 개별 파일 256 KiB, 전체 읽기 16 MiB, 결과 120개, 파일당 최대 3개 일치로 제한한다. 검색어는 2~128자여야 하며 전체 탐색 제한 시간은 8초다. 오래 걸리는 정규식은 별도 워커에서 중단하며 이전 검색 취소 시 워커를 종료한다. 큰 프로젝트의 전체 텍스트 검색은 Find 도구창에서 수행해야 한다.
- Text 탭의 All Places는 현재 프로젝트 밖 파일까지 확장하지 않는다. 정규식 문법과 전체 단어 경계는 JavaScript 엔진을 따르므로 IntelliJ의 정규식 엔진·색인 결과와 일치한다고 검증하지 않았다.
- 최근 목록은 Rocketbrain에서 연 작업 공간 파일 기준이다. IntelliJ의 최근 프로젝트·파일 모델과 동일하지 않다.
- Git 탭은 현재 Git 인덱스의 로컬 브랜치·커밋 검색 경로를 사용한다. JetBrains의 Git 탭 상세 필터와 렌더링은 구현하지 않았다.
- Text 탭에서 Find 전송은 검색어, 대소문자·단어·정규식 옵션, 선택한 파일 종류와 팝업이 제외하는 `node_modules`·`.git` 폴더를 Code OSS Find in Files에 전달해 작업 공간 검색을 시작한다. 파일 종류를 모두 해제하면 전송 버튼도 비활성화한다. 팝업의 결과 목록·선택 항목은 넘기지 않으며 Find가 새로 검색하므로 파일 수·크기·결과 수 제한 때문에 같은 결과 집합이 보장되지 않는다. Text 탭의 All Places도 여전히 작업 공간 밖 파일을 검색하지 않는다. Files·Symbols·Git 등에서는 현재 질의어만 파일 내용 검색에 넘기므로 원본의 결과 집합 전송과 다르다.
- 검색 결과의 실제 팝업 위치·크기·키보드 동작과 원본 제품 간 시각·사용성 대조는 아직 남았다.

## 소스 검사

`test/navigation-text-search.test.js`, `test/search-everywhere-popup.test.js`, `test/desktop-workbench.test.js`, `test/desktop-keyboard-defaults.test.js`는 최근 항목·결과 선택·취소/오래된 응답·탭/필터/범위·설정 딥링크·키 라우팅을 검사한다. Text 검색의 옵션, 정규식 결과 범위, 긴 정규식 시간 제한 및 취소는 소스 테스트로 확인했다. Code OSS Find 명령의 옵션 계약은 고정한 소스의 `src/vs/workbench/contrib/search/browser/searchActionsFind.ts`를 대조했다. 설치본 화면 조작 결과는 아니다.
