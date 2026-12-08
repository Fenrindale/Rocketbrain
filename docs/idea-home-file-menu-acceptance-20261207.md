# IntelliJ IDEA Home `File` 메뉴 수락 기준

2026-12-07. 원본 IntelliJ IDEA 2026.3의 Home에서 햄버거를 한 번 누른 화면과 Rocketbrain Desktop 0.154.2 격리 설치본의 같은 진입 동작을 대조했다. 원본 화면은 비공개 `research/captures/idea-home-hamburger-20261207/hamburger-click/window.png`(1936×1048), 설치본 화면은 비공개 `research/captures/paired/rb-01542-home-hamburger/after.png`(1456×908)에 보존했다. 창 크기가 다르므로 이 기록으로 팝업의 픽셀 높이와 스크롤 여부를 동일 조건 수락하지 않는다.

## 원본에서 보인 순서

아래는 햄버거 클릭 직후 열린 `File` 메뉴의 첫 화면에서 읽은 항목이다. 들여쓴 메뉴의 하위 항목과 명령 실행 결과는 이 화면만으로 확인하지 않았다. 비활성 항목은 그때의 Home 상태에서 비활성으로 보였다는 뜻이다.

| 순서 | 화면에 보인 묶음 | 관찰된 항목 |
| --- | --- | --- |
| 1 | 프로젝트 열기 | 새로 만들기 ▸, 열기…, 최근 프로젝트 ▸ |
| 2 | 원격 | 원격에 연결 |
| 3 | 설정과 프로젝트 | 설정… (`Ctrl+Alt+S`), 프로젝트 구조… (`Ctrl+Alt+Shift+S`), 플러그인…, 파일 프로퍼티 ▸ |
| 4 | 기록 | 로컬 기록 ▸ |
| 5 | 저장과 복구 | 모두 저장 (`Ctrl+S`), 디스크에서 모두 다시 로드 (`Ctrl+Alt+Y`), IDE 수정, 캐시 무효화… |
| 6 | IDE 설정 | IDE 설정 관리 ▸, 새 프로젝트 설정 ▸, 파일을 템플릿으로 저장…(비활성) |
| 7 | 출력 | 내보내기 ▸, 출력…(비활성) |
| 8 | 전원 | 절전 모드 |
| 9 | 종료 | 종료 |

원본은 위 묶음 사이에 구분선을 사용한다. `파일을 템플릿으로 저장…`은 스크린샷에서 흐리게 보인 문구를 옮겼으며, 정확한 활성 조건과 기능은 별도 입력으로 확인해야 한다.

## 0.154.2 설치본의 차이

0.154.2 설치본에서 햄버거를 직접 누르면 `File` 메뉴가 열렸다. 이 진입 동작은 확인됐다. 다만 메뉴의 첫 화면에는 `New Window`, `Open File`, `Import Project`, `Open Workspace from File`, `Add Folder to Workspace`, `Save Workspace As`, `Duplicate Workspace`, `Data Sources`, `Auto Save`, `Preferences`, `Java Setup`, `Close Window` 등 원본 Home 첫 화면의 흐름과 다른 항목이 섞여 있다. `Connect to Remote…`와 `Settings…`도 원본보다 아래에 배치되어 있다. 설치본 메뉴는 해당 창 크기에서 스크롤되며 아래쪽 항목은 화면에서 잘린다. 잘린 항목을 없다고 판정하지 않는다.

## 다음 수락 절차

1. 두 프로그램을 같은 Windows 화면 배율·언어·창 크기·프로젝트가 열리지 않은 Home 상태로 맞춘다. 최근 프로젝트 이름은 판정에서 제외한다.
2. 각각 햄버거를 클릭해 `File` 메뉴가 열리는지, 항목의 묶음·순서·구분선·하위 메뉴 화살표·활성 상태·보이는 단축키를 기록한다. 같은 크기의 원본 메뉴가 스크롤되지 않을 때에만 설치본의 스크롤을 차이로 판정한다.
3. 하위 메뉴와 실행 흐름을 항목별로 별도 관찰한다. `새로 만들기`, `최근 프로젝트`, `파일 프로퍼티`, `로컬 기록`, `IDE 설정 관리`, `새 프로젝트 설정`, `내보내기`의 열기·뒤로가기·Escape를 포함한다.
4. 기존에 연결된 `열기`, `원격에 연결`, `설정`, `프로젝트 구조`, `플러그인`, `캐시 무효화`는 메뉴에서 직접 눌러 같은 화면 전환·취소·오류·성공 결과를 확인한다. 관찰되지 않은 원본 후속 흐름은 수락 대상으로 판정하지 않는다.
5. 프로젝트가 열린 Java 화면, Database 화면, 사용자가 `View`에서 메뉴 배치를 바꾼 화면을 따로 확인해 Home 전용 구성으로 기존 경로를 깨지 않았는지 검사한다.

현재 결과는 **Home 햄버거 → `File` 열기 1개 경로의 설치본 직접 확인**이다. 원본과 설치본의 동일 조건 P0 화면 관문 수락은 **0/322**이며, 이 문서는 제품 전체 동등성 수치가 아니다.

0.155.0 격리 설치본의 1456×908 Home에서 `File`을 직접 열자 `Recent Projects` 앞에 최근 프로젝트의 실제 경로가 최상위 항목으로 여러 줄 나타났다(`rb-01550-home-file`). 이 메뉴 구성은 실패다. 0.155.1 격리 설치본에서 같은 Home 햄버거를 누르자 최상위 경로 나열이 사라지고 `Recent Projects`의 하위 메뉴 화살표가 나타났다(`rb-01551-home-file`). 그러나 하위 메뉴를 열기 전 다른 창이 전경으로 바뀌어 입력 검사를 중단했다. 원본 하위 메뉴 내부와 설치본 선택 결과는 아직 비교하지 않았다. 0.155.1의 펼친 상단 메뉴에는 `Navigate`가 여전히 없고 원본 Home `File`의 일부 항목도 빠져 있다. 동일 조건 P0 수락은 **0/322**다.

같은 두 화면에서 Home `File` 최상위 항목을 다시 대조하니 0.155.1에는 `Local History ▸`, `Reload All from Disk`, 비활성 `Save File as Template…`, `Export ▸`, 비활성 `Print…`, `Power Save Mode`가 빠져 있다. `New Projects Setup`의 `Save Project as Template`은 이 목록의 `Save File as Template`과 서로 다른 명령이다. 여섯 항목의 하위 흐름·실행 결과는 이 화면만으로 판정하지 않는다.

0.155.2 설치본에서는 같은 1456×908 Home 햄버거 아래 `File`의 20개 최상위 항목과 `Recent Projects`의 16개 목록·전체 목록 선택기, `Export` 하위 메뉴 화살표를 직접 확인했다. `Navigate` 제목도 표시됐다. `File`이 열린 상태에서 클릭 없이 포인터만 `Navigate`로 옮기자 Search Everywhere, Back, Forward, Go to File, Go to Definition 등이 있는 메뉴가 열렸다(`rb-01552-home-navigate-move-2`). 앞선 클릭 직후 메뉴가 보이지 않은 것은 포인터 진입으로 열린 메뉴를 클릭이 닫은 결과였다. `Export` 내부는 비활성 임시 문구이며 `Reload All from Disk`·`Power Save Mode` 등도 기능 구현 전 비활성이다. 원본과 동일한 환경의 전체 메뉴·팝업·실행 결과 쌍 검증은 아직 하지 않았고 P0 수락은 **0/322**다.

원본 Home `File > Export`의 실제 하위 메뉴에는 `Files or Selection to HTML…`과 `Project to Eclipse…`가 이 순서로 있다(`idea-20263-delayed-home-export`). 프로젝트가 열리지 않은 상태에서 첫 항목을 누르면 `Export to HTML` 대화상자가 열린다. 파일·선택 영역·디렉터리 범위는 비활성으로 보이고, 출력 디렉터리 입력과 줄 번호·클래스 링크·브라우저 열기 옵션, `Export`·`Cancel` 버튼이 있다. `Export`를 누르면 대화상자가 닫히고 Home으로 돌아왔다(`idea-20263-delayed-home-export-html`, `idea-20263-home-html-export-submit`). 두 번째 항목을 누르면 모듈을 내보낼 수 없는 이유를 알리는 `Export to Eclipse` 정보창과 `OK` 버튼이 열린다(`idea-20263-home-export-eclipse`). 화면에 나온 개인 경로는 원장에 옮기지 않았다.

원본 Home의 `Power Save Mode`는 클릭하면 체크가 생기고 분석·백그라운드 작업 중지를 알리는 알림이 나타났다. 다시 누르자 체크가 사라져 원래 상태로 돌아왔다(`idea-20263-home-power-save-toggle`, `idea-20263-home-hamburger-after-power-save`, `idea-20263-home-power-save-restore`). 빈 Home에서 `Reload All from Disk`를 누르면 메뉴가 닫히고 별도 대화상자나 알림은 보이지 않았다(`idea-20263-home-reload-all-click`). 프로젝트가 열린 상태의 재로드와 HTML·Eclipse 실제 출력 결과는 이 관찰에 포함되지 않는다.

원본 Home `File > Local History`에는 `History…`(비활성), `Show History for Project…`, `Recent Changes` (`Alt+Shift+C`), `Put Label…`이 순서대로 보인다(`idea-20263-home-local-history`). `Show History for Project…`는 프로젝트를 따로 열지 않은 Home에서도 검색·변경 목록·차이 비교가 있는 별도 큰 기록 창을 열었다(`idea-20263-home-history-for-project`). `Recent Changes`는 Home의 왼쪽 도구창을 `Local History > Recent`로 바꾸고 검색·변경 목록·하단 상세를 표시했다(`idea-20263-home-history-recent-changes`). `Put Label…`은 빈 이름 입력과 비활성 `OK`, `Cancel`이 있는 작은 대화상자를 열었다(`idea-20263-home-history-put-label`). 원본의 개인 파일 이름·내용은 이 원장에 복사하지 않았다. Rocketbrain의 복원 선택기 한 항목만으로는 이 위치와 후속 화면을 수락할 수 없다.
