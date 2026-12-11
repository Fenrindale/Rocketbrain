# Desktop 0.195.0 Database Output Group Tabs, 첫 높이, 키

0.195.0에서는 Database Output의 Options(⋮) 메뉴에 있던 Group Tabs를 켤 수 있게 했다. 0.193.0과 0.194.0에서는 비활성 행이었다. 새 DataGrip 레이아웃에서 처음 여는 Database Output의 높이도 원본처럼 창 높이의 3분의 1로 맞췄다. 0.194.0 설치본에서 Database Output에 포커스가 있을 때 먹지 않던 Ctrl+Shift+'와 Shift+Escape도 고쳤다.

## 원본 기록

DataGrip 2026.3에서 Database Output의 Options 메뉴로 Group Tabs를 켜고 관찰 에이전트로 창 구조와 화면을 읽었다. 관찰이 끝난 뒤 다시 껐다.

| 부분 | 원본 |
| --- | --- |
| 켰을 때 머리글 | Output 탭과 결과 탭이 사라지고 그 자리에 단추 하나가 선다. 단추 제목은 선택된 탭의 제목이다. Output일 때 `Output ▾`(89×41), 결과 탭 `n`을 고른 뒤 `n ▾`(55×41)이고 도움말은 그 결과의 SQL이다 |
| 단추를 누르면 | 탭 목록(97×64)이 열린다. 행은 아이콘이 붙은 Output, 결과 탭(`n`). 선택된 탭이 강조되어 있다 |
| 끄면 | Output 탭과 결과 탭이 돌아온다 |
| 첫 높이 | 992px 창에서 Database Output이 324px(33%)이다. 위의 Database Explorer, 편집기, Files는 590px |

## 바꾼 것

| 부분 | 0.194.0 | 0.195.0 |
| --- | --- | --- |
| Options의 Group Tabs | 비활성 행 | 체크 행. 누르면 켜고 끈다. 상태는 모든 프로젝트에 같이 남는다 |
| 켰을 때 머리글 | 없음 | Output 탭과 결과 탭 대신 선택된 탭 제목의 단추(`Output ▾`, `Result 3 ▾`). 도움말은 결과 탭과 같다. 단추를 누르면 Output, 결과 탭, Query Plan이 있는 탭 목록이 열린다 |
| Alt+Down | 선택된 탭 아래에 목록 | 켰을 때는 단추 아래에 목록 |
| 새 레이아웃의 첫 Database Output 높이 | 창 높이의 52%(320~520px). 850px 창에서 434px였다 | 창 높이의 33%(200px 이상). 이미 그보다 높으면 그대로 두고, 다음부터는 사용자가 정한 높이를 둔다 |

| Database Output에 포커스가 있을 때 Ctrl+Shift+', Shift+Escape, 도구 창 키 | 먹지 않았다 | 다른 아래 도구 창처럼 최대화, 닫기, 늘이기가 된다 |

체크 표시는 워크벤치 메뉴가 그리기 때문에, 확장이 상태를 바꿀 때 `rocketbrain.results.groupTabs` 컨텍스트 키도 같이 바꾼다.

Code OSS는 웹뷰 틀을 패널 요소 밖에 겹쳐 그린다. 그래서 Database Output 웹뷰에 포커스가 있으면 `panelFocus`가 거짓이다. 웹뷰의 키는 워크벤치 창으로 다시 보내지므로, 창의 키 처리기가 키를 받을 때 포커스 있는 틀이 아래 부분 위에 있는지 보고 `rocketbrain.panelWebviewFocus`를 정한다. 아래 도구 창 키(Shift+Escape, Ctrl+Shift+', 늘이기 키)는 `panelFocus`와 이 키 중 하나가 참이면 돈다.

## 남은 차이

- 단추 크기와 모양은 원본(89×41)과 다르다. Rocketbrain의 머리글 줄은 35px이다.
- 원본에서 묶인 단추를 오른쪽 클릭했을 때의 메뉴는 기록하지 않았다.
- Rocketbrain 목록에는 원본의 행 아이콘이 없고, 선택된 탭에 체크 표시가 붙는다.
- Help와 Remove from Sidebar는 아직 비활성이다.

## 시험

- `test/desktop-workbench-bottom-tool-windows.test.js`: Options 메뉴의 Group Tabs가 체크 행이고, 누르면 `rocketbrain.results.toggleGroupTabs`를 부르고, 컨텍스트 키가 참이면 체크 표시가 붙는다.
- `test/desktop-workbench.test.js`: 처음 열 때 200px이던 Database Output이 297px로 커지고, 결과 전에 520px로 키운 Database Output은 그대로다.
- `test/desktop-workbench-bottom-tool-windows.test.js`: 900px 창의 새 DataGrip 레이아웃에서 Database Output을 처음 열면 높이가 297px이고, 닫았다 다시 열 때는 높이를 바꾸지 않는다.
- `test/desktop-workbench-bottom-tool-windows.test.js`: 아래 부분 위에 있는 틀에 포커스가 있을 때 키를 누르면 `rocketbrain.panelWebviewFocus`가 참이 되고, 다른 부분 위의 틀이나 틀이 아닌 요소면 거짓이다.
- `test/desktop-keyboard-defaults.test.js`: Shift+Escape의 Close Panel 조건이 `(panelFocus || rocketbrain.panelWebviewFocus)`다.
- `test/results.test.js`: 확장이 Group Tabs를 켜면 Output 탭과 결과 탭이 숨고 `Result n ▾` 단추가 보인다. 단추의 도움말은 선택된 결과 탭과 같다. 단추의 목록은 Output으로 시작하고 Output을 고르면 단추가 `Output ▾`가 된다. 끄면 탭이 돌아온다. 확장의 켜기와 끄기는 저장 값, 컨텍스트 키, 웹뷰에 보내는 상태를 같이 바꾼다.

## 설치본 결과

설치본 0.195.0(확장 0.305.54, setup SHA-256 4667541f76ce36fbcc0e26ec3f68aa4b52a5b33e83aaa523c04b72bdbfa57adf)을 새 QA 상태(`s38-db`)에서 1400×850 창으로 열었다. DataGrip 모드에서 MySQL 8.4 QA 콘솔로 `SELECT 1 AS n`, `SELECT 2 AS m`을 실행했다. 단추와 키는 실제 CDP 마우스와 키보드로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 처음 연 Database Output | 4,526 1392×292. 창 높이의 34%다 |
| Options의 Group Tabs | 체크 행. 누르면 머리글이 `Database Output`, `Result 2 ▾` 단추, 콘솔 단추, ↗, ⋮, —가 된다. 다시 열면 체크 표시가 붙어 있다 |
| `Result 2 ▾` 단추 | 단추 아래에 Output, ✓ Result 2 목록이 열린다. Output을 고르면 단추가 `Output ▾`가 되고 로그가 보인다 |
| Group Tabs 끄기 | Output 탭과 결과 탭이 돌아온다 |
| Output 로그에 포커스를 두고 Ctrl+Shift+' | 위의 세 부분이 70px로 줄고 Database Output이 4,116 1392×702가 된다. 다시 누르면 292px로 돌아온다 |
| Output 로그에 포커스를 두고 Shift+Escape | Database Output이 닫힌다 |

