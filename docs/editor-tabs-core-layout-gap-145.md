# Editor Tabs: 코어 레이아웃·닫기 정책 차이

2026-12-06 읽기 전용 소스 조사. IntelliJ IDEA/DataGrip 2026.3 설치 화면에는 새 입력을 보내지 않았다. [IntelliJ IDEA 공식 설정](https://www.jetbrains.com/help/idea/settings-editor-tabs.html)과 [DataGrip 공식 설정](https://www.jetbrains.com/help/datagrip/settings-editor-tabs.html)을 현재 Rocketbrain 설정 및 고정 Code OSS 1.143.1 소스와 대조했다.

| 요구 동작 | 현재 경로 | 구현에 필요한 변경 |
| --- | --- | --- |
| 탭 위치 Top/Bottom/Left/Right/None | 0.146 후보는 Top/Bottom/None만 코어에 연결했다. Code OSS 원본 `src/vs/workbench/browser/workbench.contribution.ts`는 `multiple/single/none`만 지원한다. `EditorGroupView.layout`은 제목 높이를 항상 편집기 위에서 빼고 편집기 `top`에 더한다. | 0.147 소스 후보는 편집기 그룹의 제목·본문 치수와 탭 컨트롤을 좌우 배치에 맞게 재배치했다. 가로 탭 폭·스크롤·드래그 지점·키보드 탐색까지 패치했으며 실제 렌더링은 아직 확인해야 한다. |
| 탭 수 제한과 초과 시 Close unchanged/Close unused | 고정 Code OSS에는 `workbench.editor.limit.*` 설정과 `EditorsObserver`의 실제 제한이 있다. 기존 preview/sticky, dirty, editor group과 SQL/테이블 사용자 편집기를 함께 다뤄야 한다. | 기본 10개·그룹별 제한을 활성화하고 원본의 초과 시 닫기 정책을 코어의 후보 선정에 연결한다. `isPinned`는 일반 비미리보기 탭까지 가리키므로 명시적 Pin은 sticky로 판정한다. |
| 현재 탭을 닫은 뒤 왼쪽/오른쪽/최근 탭 선택 | Code OSS `EditorGroupModel.doCloseEditor`의 `focusRecentEditorAfterClose`는 최근 사용 탭 또는 오른쪽 우선(마지막일 때 왼쪽) 두 동작만 제공한다. | 원본에서 세 선택의 실제 활성·최근 탭 순서를 관찰한 뒤 모델의 다음 편집기 선택을 세 경로로 분리한다. |

원본 도움말의 **None** 설명은 새 파일이 현재 편집기에 열린다고 쓰지만, [JetBrains의 모드별 설명](https://support.jetbrains.com/hc/en-us/articles/40502122449554-Editor-hidden-tabs-Tab-placement-None-in-Distraction-free-Zen-mode)은 일반 모드에서는 탭 수 제한을 유지하고 Zen/Distraction-free에서만 None을 제한 1로 취급한다고 구분한다. 원본 설치본에서 일반 모드·Zen 모드 각각 파일 세 개를 열고 닫아 실제 정책을 확정해야 한다.

0.145 소스 절편은 `desktop/editor-tab-close-selection.cjs`를 통해 현재 탭을 닫은 뒤 같은 그룹에서 왼쪽·오른쪽·최근 사용 탭을 선택하도록 `EditorGroupModel`을 바꾸고, Settings의 `When the current tab is closed, activate` 선택과 연결했다. 기본 설정 `native`는 기존 Code OSS의 닫기 선택을 유지하고, Settings에서는 현재 유효한 오른쪽/최근 선택을 표시한다. 사용자가 선택을 적용할 때만 새 정책을 저장한다. Cancel·Apply·재열기 1건, 코어 경계·패치 2건과 기존 Editor Tabs 회귀 2건, 고정 Code OSS 번들 변환과 문법 검사가 통과했다. 최근 탭 선택은 Code OSS의 최근 **활성** 순서이며, 원본 도움말의 “Most recently opened tab”이 같은 순서인지 설치본에서 확인해야 한다.

이 절편은 탭 배치 또는 탭 수·초과 정책을 구현하지 않는다. 다음 코어 작업은 위치·제한·초과 시 닫기 순서를 수정하고, Settings의 Apply/Cancel/재시작과 다중 편집기 그룹·SQL 콘솔·수정 파일을 헤드리스 및 원본/설치본 동일 입력으로 시험해야 한다. 현재 Editor Tabs의 원본/설치본 쌍 수락은 0건이다.

## 0.146 후속 절편: 하단 탭 배치

`desktop/editor-tab-placement.cjs`가 고정 Code OSS 1.143.1의 `EditorGroupView`에 하단 배치를 연결한다. `Editor | General | Editor Tabs`의 `Tab placement`는 Top/Bottom/None을 선택하고, Bottom은 제목 DOM을 편집기 뒤로 옮기면서 편집기 높이·화면 좌표·진행 표시줄·드롭 대상의 제목 오프셋을 다시 계산한다. 편집기 컨테이너는 재부착하지 않아 에디터 포커스를 유지하고, 제목 안에 포커스가 있으면 이동 후 되돌린다. None은 기존 Code OSS `workbench.editor.showTabs` 설정과 함께 저장한다. 설정 저장의 두 번째 단계가 실패하면 첫 번째 단계를 되돌린다.

하단·상단·숨김 왕복, 포커스 대상, 압축된 Workbench 패치와 문법, Settings Cancel/Apply/재열기를 헤드리스로 확인했다. 원본 IntelliJ/DataGrip 설치본의 기본 탭 위치와 특수 모드 정책은 아직 관찰하지 못했다. Left/Right 배치는 가로 중심의 탭 컨트롤, 드래그·스크롤·키보드 탐색을 수정해야 하므로 이 절편에 포함되지 않는다. 원본과 설치본을 같은 입력으로 확인하는 수락 검사도 Windows 잠금 해제 후 남아 있다.

## 좌우 탭 후속 절편

`desktop/editor-tab-side-placement.cjs`는 제목과 편집기 컨테이너의 폭·좌표를 좌우 배치에 맞게 다시 계산하고 Code OSS 다중 탭 컨트롤을 세로 스크롤 축으로 생성한다. 기존 탭 객체를 그대로 사용하여 열기·닫기·다중 선택·컨텍스트 메뉴를 유지한다. 터치 이동, 드래그 삽입 위치, 위·아래 방향키와 현재 탭 자동 노출은 세로 좌표를 사용한다. 별도 고정 행은 세로 목록 한 줄로 합치며, 탭 목록 너비는 Editor Tabs 설정에서 지정한다. 소스 패치와 고정 압축 Workbench 패치가 같은 분기를 갖는다.

세로 분기는 마지막 탭·추가 탭 표시 상태를 갱신하고 가로 연결형 탭의 라벨·행 상태를 해제한다. 드래그 중 탭 목록은 기본 Code OSS CSS보다 높은 우선순위로 가로 스크롤을 막고 세로 스크롤만 허용한다.

이 후속 절편은 헤드리스 경로의 레이아웃·스크롤·드래그·설정 저장 검사를 거쳐 0.147 통합 소스 후보에 포함된다. 현재 구현에서는 Code OSS Breadcrumbs와 헤더가 세로 탭 목록 아래에 놓인다. 원본 GUI와 설치본에 실제 입력을 보낼 수 없어 이 위치의 원본 일치 여부, 픽셀 위치, 세로 스크롤바·드래그 중 자동 스크롤의 실제 렌더링은 수락되지 않았다. 0.146.0 후보에는 포함하지 않았다.

Top과 Side 사이에서 탭 컨트롤을 다시 만들 때는 포커스가 있던 탭, Breadcrumbs 항목, 헤더 액션 또는 편집기 도구 모음 버튼의 식별 값과 영역 내 순서를 기록한 뒤 같은 영역의 새 항목으로 돌려놓는다. 원래 활성 탭이 아닌 버튼을 누르고 있던 경우까지 헤드리스로 재현했다. `rocketbrain.workbench.editorTabPlacement`는 현재 application 범위여서 Java와 Database 모드가 값을 공유한다. IntelliJ IDEA와 DataGrip 원본의 설정 분리 여부는 잠금 해제 후 별도로 관찰해야 하며, 이 공유 정책은 원본과의 동등성으로 인정하지 않는다.

2차 소스 검토에서 고정 Code OSS CSS의 제목 위치, 탭 목록 높이, 드래그 삽입선 규칙이 좌우 탭 규칙보다 우선하는 결함을 확인했다. 편집기 영역·방향별 선택자의 우선순위를 높이고 고정 원본 선택자와 비교하는 시험을 추가했다. 실제 세로 목록 높이와 드래그 표시의 설치본 렌더링은 아직 확인하지 않았다. 이 절편은 0.147 통합 소스 후보에 포함되지만, 원본·설치본 수락은 여전히 0건이다.

## 탭 수 제한 조사 정정과 0.147 소스 후보

초기 조사에서 Code OSS에 탭 제한이 없다고 적은 것은 오류였다. [0.147 소스 후보](editor-tab-limit-source-candidate-147.md)는 기존 코어 제한을 기본 10개·그룹별로 활성화하고 Close unchanged를 열림 순서로 구현한다. 구버전 저장 상태에는 열림 순서가 없어 첫 세션에는 MRU 역순을 대용으로 사용한다. 설정 화면에서 사용자·현재 프로젝트 범위를 구분한다. Close unused는 원본의 수정 빈도 기준을 재현하지 못해 비활성화한다. 원본/설치본 동일 입력 수락은 0건이다.
