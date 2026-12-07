# Desktop 0.156.5 설치 후보 점검

2026-12-08. 이 문서는 원본 DataGrip 관찰과 Rocketbrain 소스 변경 범위를 먼저 기록한다. Desktop 0.156.5·내장 확장 0.305.12 설치 파일을 만들었고 패키지 기록의 VSIX SHA-256은 `a8866f31c74785b4115a188d5438f9dde8e2e5c469774d0cda3561fa1b6ae47c`, 설치 파일 SHA-256은 `a53f01d90b803d96ff994a11acfabe583f543d0eb2205cd7e377863c8eb1baa0`이다. 격리 설치본의 Workbench SHA-256 `d952523ef3166b0e144496adfc59ee89720b783b6665ef00b38492669356e244`와 내장 확장 매니페스트 SHA-256 `ef8bf77ff14f563305e8387f581e84815114941f73e0a5e5efe77493d1606d11`은 패키지 기록과 일치한다. 설치 파일 자체의 해시도 대조했다. 격리 설치본의 선택한 화면 입력을 직접 확인했다. 공개 릴리즈는 만들지 않았다.

## 원본 DataGrip 2026.3

원본의 기존 사용자 데이터 소스에는 접속하지 않았다. 자격 증명 없는 일회용 SQLite `row_menu_probe` 1,250행 표를 `F4`로 열었다. 결과 편집기 하단 중앙에 페이지 바 `1-500 ∨ of 501+`가 보였다. `of 501+`를 누르자 팝업 없이 정확한 `of 1,250`으로 바뀌었다. 이전 MariaDB 2행 표에서는 같은 영역에 `2 rows ∨`가 보였고, 오른쪽의 `⋮`와 별도였다.

행 범위 옆 `∨`는 위쪽 메뉴를 연다. 메뉴에는 `Count Rows`, `Page Size`, `10`, `100`, `250`, 선택된 `500 Default`, `1,000`, `All`, `Custom...`가 있다. `A`를 입력하고 Enter로 `All`을 고르자 1,250행을 스크롤할 수 있었고, 페이지 이동 버튼이 사라지며 바가 `1,250 rows ∨ ⋮`로 바뀌었다.

`Custom...`은 메뉴 안 입력칸이 아니라 중앙 `Change Page Size` 대화상자를 연다. `All` 상태에서는 `Limit page size to`가 꺼져 있고 숫자 `500` 칸이 비활성화됐다. 체크박스를 켜고 `120`을 넣어 `OK`를 누르자 바가 `1-120 ∨ of 1,250`으로 바뀌고 처음·이전·다음·끝 페이지 버튼이 돌아왔다.

별도 `⋮` 메뉴에는 `Move This Paging To Left`, `Move This Paging To Right`, `Move This Paging To Editor Toolbar`가 있다. 왼쪽으로 옮기면 같은 편집기의 왼쪽 하단으로 즉시 이동했고, 그 상태에서 중앙 복귀 항목이 나타났다. 위치 설정의 재시작 지속성은 관찰하지 않았다.

추가로 `id` 헤더의 깔때기 버튼은 헤더 바로 아래 `Local Filter For 'id'` 팝업을 열었다. 값 `1`을 체크하자 체크 표시·녹색 점·`Number of matches 1`이 보였고, Escape로 닫은 뒤 표에는 id=1만 남았다. 이때 서버 페이지 바 `1-120 of 1,250`은 그대로였다. 열 필터 팝업은 다음 작업 범위다.

시험 SQLite 데이터 소스는 원본 UI의 Data Sources manager에서 제거하고 Apply까지 마쳤다. 원시 화면과 Craft Anything CLI 기록은 Git에서 제외한 `research/captures/paired/original-row-menu-01565/`에 보관했다.

## Rocketbrain 소스 범위

- 새 표 기본 페이지 크기 500, 하단 중앙의 작은 표·여러 페이지 표 바, 행 수 계산, 10·100·250·500·1,000 선택을 연결했다.
- `All`은 실제 행을 읽어 단일 표에 표시하며, `Custom...`은 중앙 대화상자에서 제한을 켜고 숫자를 적용한다. `⋮`는 별도 위치 이동 메뉴로 연결했다.
- 서버 조회 구조상 `All`은 최대 4,999행·4 MiB이다. 범위를 넘으면 일부 행만 전체처럼 표시하지 않고 오류를 낸다. 이 한계는 원본과 동등하다고 수락하지 않는다.
- MariaDB 11.4.8의 1,250행 표를 이용한 소스 통합 시험에서 전체 로드와 `Custom 120` 전환을 확인했다. 관련 UI·단위·MariaDB 통합·툴바 회귀 검사도 통과했다.

## 실제 격리 설치본

1400×992의 Desktop 0.156.5 설치본에서 이전 일회용 MariaDB 11.4.8 데이터 소스를 연결하고 `transaction_probe`를 선택해 물리 `F4`를 눌렀다. 두 행 표 아래의 결과 편집기 중앙에 `2 rows ∨ ⋮` 바가 보였다. 행 수 화살표를 직접 누르자 `Count Rows`, `500 Default`, `1,000`, `All`, `Custom...`를 포함한 메뉴가 위로 열렸다. `Count Rows`를 누른 뒤 Craft Anything UI 기록에는 `2 rows counted by the server.` 상태가 남았다.

메뉴에서 물리 `A`→Enter로 `All`을 고른 뒤 다시 메뉴를 열어 `All` 선택 표시와 `All rows loaded within the 4,999-row and 4 MiB limits.` 상태를 확인했다. `Custom...`의 중앙 대화상자에서는 제한 체크박스를 켜고 `120`을 입력한 뒤 `OK`를 직접 눌렀다. 별도 `⋮` 메뉴에서 `Move This Paging To Left`를 누르자 같은 편집기의 왼쪽 하단으로 바가 이동했다. 설치본 입력·화면 기록은 Git에서 제외한 `research/captures/paired/rocketbrain-maria-01565/`에 보관했다.

**설치본에서 직접 누른 표는 2행이다.** 원본의 1,250행 SQLite 표와 같은 규모의 Rocketbrain 설치본 화면 입력은 검증하지 않았다. 1,250행 `All`·`Custom 120`은 실제 MariaDB 서버를 쓴 소스 통합 시험으로만 확인했다. 원본과 설치본의 전체 화면·데이터 공급자 조건이 달라 P0 쌍 수락은 없다.

216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**이고, 원본·설치본 동일 조건 P0 수락은 **0/322**다.
