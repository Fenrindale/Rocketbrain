# Desktop 0.156.6 설치 후보 점검

2026-12-08. Desktop 0.156.6·내장 확장 0.305.13의 수정 패키지(`qa-package-01566-final2-20261208`)를 격리 설치했다. VSIX SHA-256은 `095d3b5b1e2003b89897c7e32b3ae84ad9c12113a54f116c60bb80859a19d301`, 설치 파일 SHA-256은 `d51de4420046f3c65d6933a63345f6d5cbfacee1c62df162d5d9ddea57b59b46`이다. 설치된 Workbench SHA-256 `d952523ef3166b0e144496adfc59ee89720b783b6665ef00b38492669356e244`와 내장 확장 매니페스트 SHA-256 `3134a5998fb6d266a52b967e9f94915e40ead0a51b36b903e2312f9d67fdc635`를 확인했다. 320px 폭 도구막대 회귀 시험 **1/1**, 결과 표 소스 시험 **50/50**, Data Editor 설정 시험 **5/5**, 빌드와 VSIX 검사가 통과했다. 수정 패키지의 설치본 F4·열 필터 입력을 다시 확인했다. 공개 릴리즈는 만들지 않았다.

## 같은 MariaDB 표의 페이지 바

원본 DataGrip 2026.3과 Rocketbrain 0.156.6의 수정 전 격리 설치본에서 같은 일회용 MariaDB 11.4.8 서버(`127.0.0.1:59610`)의 `rocketbrain_fixture.rb_page_probe_01566` 1,250행을 열었다. 두 화면 모두 탐색기에서 표를 선택하고 `F4`를 눌렀다. 수정 패키지의 설치본(`D:\Rocketbrain-CodeOSS\qa-install-01566-final2-20261208\Rocketbrain.exe`, PID 238540, 1400×992)에서도 같은 표를 선택하고 물리 `F4`로 500행 그리드와 압축 열, `1-500 of 501+`를 확인했다(`research/captures/paired/rocketbrain-maria-01566/final2-f4-table/after.png`). `id` 헤더 깔때기와 값 1을 직접 누르자 한 행과 `Number of matches 1`을 표시했고, 물리 Escape로 팝업을 닫아도 필터가 유지됐다(`final2-filter-open/`, `final2-filter-id1/`, `final2-filter-escape/after.png`). 수정 패키지에서 All·Custom은 다시 누르지 않았다. 아래 나머지 설치본 관찰은 320px 도구막대 수정 전 같은 버전 후보의 기록이다.

| 입력 | 원본 DataGrip | Rocketbrain 설치본 |
| --- | --- | --- |
| 첫 화면 | 하단 중앙 `1-500`·`of 501+` | 같은 범위와 미확정 총수 |
| 총수 표시 클릭 | `of 1,250`으로 계산 | `of 1,250`으로 계산 |
| 페이지 크기 `All` | 이동 버튼이 사라지고 `1,250 rows`, 스크롤 가능한 표 | 같은 표시와 페이지 버튼 제거 |
| `Custom...` → 제한 120 → `OK` | `1-120`·`of 1,250` | 같은 범위와 총수 |
| `id` 열 깔때기 → 값 1 → Escape | 체크 즉시 한 행·녹색 점, Escape 후 유지; 페이지 총수 그대로 | 같은 한 행·일치 1건·Escape 유지 |

원본 페이지 바 기록은 Git에서 제외한 `research/captures/paired/original-maria-01566/`, 같은 MariaDB 표의 열 필터 기록은 `research/captures/paired/original-maria-01567/`에 있다. 설치본 입력·화면·Craft Anything CLI 기록은 `research/captures/paired/rocketbrain-maria-01566/`에 있다. 이 표는 위 다섯 입력과 표시만 비교한다. 두 제품의 전체 결과 편집기 화면과 모든 도구를 같은 조건으로 수락한 것은 아니다.

## 열 필터와 설치본 추가 기능

- `id` 헤더의 깔때기를 눌러 로컬 필터 팝업을 열었다. 값 1을 체크하자 별도 Apply 없이 표가 한 행으로 줄고 일치 1건을 표시했다. Escape로 팝업을 닫아도 선택이 유지됐다. 원본에서도 같은 MariaDB 표의 `id` 팝업에서 값 1을 체크하자 한 행만 남고 녹색 점이 보였으며 Escape 후에도 선택이 유지됐다. 하단 페이지 총수는 `1-120 of 1,250`으로 유지됐다.
- 표 도구막대의 Find, Chart, Local Filter 켜기·끄기, Record View 버튼을 직접 눌렀다. 비공간 표의 Geo 버튼은 비활성화됐다. 왼쪽으로 옮긴 페이지 바의 `⋮` 메뉴가 화면 안에 완전히 보이는지 확인하고 중앙으로 되돌렸다.
- 소스 시험에서 열별 필터의 즉시 적용·Escape 유지, 로컬 필터가 서버 페이지 총수를 바꾸지 않는 흐름을 확인했다.

## 남은 차이

같은 MariaDB 표에서 원본 Record View를 연 화면(`research/captures/paired/original-maria-01567/record-view-open/after.png`)에는 기존 그리드를 좁혀 남긴 채 편집기 오른쪽에 Record·Value·Aggregates 영역과 설정·닫기 버튼이 있는 측면 패널이 열렸다. 페이지 바는 그리드 아래 중앙에 남았다. Value 탭은 선택 행의 `row1`을, Aggregates는 `ROWS=1`·`COUNT=1`·`COLS=1`을 보였고 X를 누르면 패널이 닫히며 그리드 너비가 돌아왔다. 설치본 화면(`research/captures/paired/rocketbrain-maria-01566/qa-record-button/after.png`)은 그리드를 Record View로 완전히 교체했다. 탭 표시·닫기 복원까지 포함한 동일 동작 수락은 아직 남아 있다.

`id=1` 로컬 필터와 페이지 크기 120을 적용한 원본 Chart(`research/captures/paired/original-maria-01567/chart-filtered-open/after.png`)는 필터로 보이는 한 행만이 아니라 현재 페이지 120행을 그렸고, 그리드 아래에 차트 패널을 열었다. 설치본도 `120 captured rows`로 같은 데이터 범위를 사용했지만 그리드를 차트로 완전히 교체했다. Record View와 Chart의 화면 배치 차이는 직접 대조된 미해결 항목이다. Find의 검색·전체 선택 흐름은 원본과 대조하지 않았다. `All`은 Rocketbrain에서 4,999행·4 MiB 한계가 있고 원본의 그 이상 동작은 확인하지 않았다. 열 필터의 다른 열·여러 값 조합은 같은 조건에서 대조하지 않았다.

216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. 전체 P0 동일 조건 수락은 **0/322**로 유지한다.
