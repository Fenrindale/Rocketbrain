# Windows 키맵 범위 후속 대조

2026-12-02 기준 기존 [400개 요약 키 원장](keymap-current-audit-20261202.md)은 IntelliJ IDEA 206개와 DataGrip 194개의 **공식 Windows 요약표 할당 행**을 선정한 것이다. [요약표 밖 34개 후보](keymap-complete-scope-audit-20261202.md)는 상세 도움말에서 찾은 최소 집합이다. 두 집합과 별도로 33개 보충 입력이 있다. 이 수치를 합쳐 전체 기본 키맵의 분모나 완성률로 사용하지 않는다. 공식 [IDEA](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows)와 [DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows) 요약표는 전체 단축키를 각 제품의 Settings > Keymap에서 확인하라고 안내한다.

## 추가로 확인한 화면별 입력

아래 9개는 400행·34개 후보에서 **같은 제품, 같은 화면, 같은 동작**으로 기록되지 않은 문맥이다. 중복된 물리 키가 있으므로 고유 키 조합 9개라는 뜻은 아니다. Keymap 설정의 키는 작업 명령과 구분해 화면 입력으로 기록한다. 출처는 공식 [IDEA Keymap 설정](https://www.jetbrains.com/help/idea/2026.3/settings-keymap.html), [DataGrip Keymap 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html), [DataGrip 데이터 편집기](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html?keymap=primary_default_for_windows), [DataGrip 필터](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html?keymap=primary_default_for_windows)다.

| 제품 | 화면과 전제 | 입력 | 공식 문서상 결과 | 현재 판정 |
| --- | --- | --- | --- | --- |
| IDEA | Settings > Keymap의 동작 트리 | `Ctrl+NumPad +` | 트리 전체 펼침 | 문서 근거, 설치본 미확인 |
| IDEA | Settings > Keymap의 동작 트리 | `Ctrl+NumPad -` | 트리 전체 접음 | 문서 근거, 설치본 미확인 |
| IDEA | Settings > Keymap에서 동작 선택 | `Enter` | 선택한 동작의 단축키 편집 | 문서 근거, 설치본 미확인 |
| DataGrip | Settings > Keymap의 동작 트리 | `Ctrl+NumPad +` | 트리 전체 펼침 | 문서 근거, 설치본 미확인 |
| DataGrip | Settings > Keymap의 동작 트리 | `Ctrl+NumPad -` | 트리 전체 접음 | 문서 근거, 설치본 미확인 |
| DataGrip | Settings > Keymap에서 동작 선택 | `Enter` | 선택한 동작의 단축키 편집 | 문서 근거, 설치본 미확인 |
| DataGrip | 편집 가능한 데이터 그리드 | `Alt+Insert` | 행 추가 | 문서 근거, 설치본 미확인 |
| DataGrip | WHERE/ORDER BY 필터가 보이지 않는 데이터 그리드 | `Ctrl+Alt+Shift+F` | Show Filter 입력 표시 | 문서상 충돌, 설치본 미확인 |
| DataGrip | 편집 가능한 데이터 그리드에서 셀 선택 | `Enter` | 셀 값 편집 시작 | 문서 근거, 설치본 미확인 |

`Ctrl+NumPad +`와 `Ctrl+NumPad -`는 요약표에서 코드 접기/펼치기에도 쓰인다. DataGrip `Alt+Insert`는 요약표의 Generate와 다르고, `Enter`도 Keymap 설정과 그리드에서 결과가 다르다. 따라서 키 조합만 비교하면 화면별 입력 누락을 감지하지 못한다.

## 같은 화면에서 충돌하는 문서 설명

[DataGrip 데이터 편집기 도움말](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html?keymap=primary_default_for_windows)은 그리드의 Full-Text Search를 `Ctrl+Alt+Shift+F`로 표시한다. [DataGrip 필터 도움말](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html?keymap=primary_default_for_windows)은 같은 키를 WHERE/ORDER BY 필터 표시 방법으로 적었다. 기존 보충 원장의 `S16`도 선택 범위의 DB 행 검색에 같은 키를 둔다. 공식 문서만으로 같은 그리드에서 어떤 선택·초점·설정이 동작을 가르는지 확정할 수 없다. 두 명령을 하나로 합치거나 임의 우선순위로 구현 완료 처리하지 않는다.

DataGrip의 `Ctrl+F`도 편집기 찾기, 결과 페이지 찾기, 그리드 검색에서 Filter Rows 선택의 진입점으로 나뉜다. 이미 기록된 `D125`·`S21`과 키가 겹치므로 여기서는 새 개수로 세지 않고 [필터 도움말](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html?keymap=primary_default_for_windows)의 선택 단계 검증으로 둔다.

## 전체 범위를 확정하는 기준

[IDEA 단축키 설정 설명](https://www.jetbrains.com/help/idea/2026.3/configuring-keyboard-and-mouse-shortcuts.html)은 동작 상속, 마우스 입력, 두 단계 키 조합, 두 번 누르는 수정키, 사용자 복제 키맵의 차이를 설명한다. [DataGrip Keymap 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html)은 선택한 키맵의 동작 검색, 키로 동작 찾기, 복제·복원·삭제와 Windows 키보드 배열 조건을 제공한다. [공식 고객지원](https://support.jetbrains.com/hc/en-us/articles/40249348815378-List-of-keyboard-shortcuts)은 원본 키맵 파일 접근도 안내하지만, 이 프로젝트의 클린룸 조사에서는 원본 구현 파일을 읽지 않는다.

원본 IntelliJ·DataGrip 2026.3의 Settings > Keymap 목록을 실제로 열고 기본 Windows 키맵, 활성 플러그인, 동작 상속, 키보드 배열과 화면 초점을 고정해 전체 할당 동작을 열거해야 분모를 확정할 수 있다. 같은 조건에서 Rocketbrain 설치본의 입력·팝업·취소·결과를 재생해야 동등성을 판정할 수 있다. **이번 조사에서 원본 설치본 키 입력 0건, Rocketbrain 설치본 재생 0건**이다.
