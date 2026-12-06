# 0.136 Compare Files·Directories 소스 검사

2026-12-06. `P0-SCREEN-039`의 소스 범위 기록이다. 원본과 설치본에 같은 입력을 보낸 검증은 Windows 잠금 해제 통지 전이라 진행하지 않았다. 따라서 화면 동등성 판정은 보류한다.

## 기준과 구현 경로

[IntelliJ IDEA 2026.3 파일·폴더 비교](https://www.jetbrains.com/help/idea/2026.3/comparing-files-and-folders.html)와 [Differences Viewer](https://www.jetbrains.com/help/idea/2026.3/differences-viewer.html)를 공개 동작 기준으로 읽었다. 원본 바이너리·리소스를 사용하지 않았다.

| 관찰 지점 | Rocketbrain 소스 경로와 결과 |
| --- | --- |
| Project 두 항목 선택과 Ctrl+D | `src/database-workbench.js`의 Project `createTreeView(... canSelectMany: true)`, `desktop/keyboard-defaults.cjs`와 `package.json`의 Project 전용 Ctrl+D, `src/project-window-vscode.js`의 `compareSelected` 등록. 두 일반 파일은 `vscode.diff`; 두 디렉터리는 자체 비교 탭을 연다. |
| Project 항목 메뉴 | `package.json`의 `view/item/context`에 Compare Files or Directories, Compare With…, Compare File with Editor를 배치했다. `src/project-window-vscode.js`의 Project Actions 선택 목록에도 같은 진입을 배치했다. 한 항목의 Compare With…는 파일/폴더 OS 선택창으로 이어진다. |
| Editor 메뉴·빈 Diff | `package.json`의 `editor/context` Compare with Clipboard와 `src/project-compare-vscode.js`의 비어 있는 클립보드 메시지. Open Blank Diff는 Code OSS의 빈 Diff 편집기 명령에 연결된다. |
| 폴더 비교 결과 | `src/project-compare.js`가 로컬 디렉터리 항목을 조사하고 내용/크기/시각 기준 상태와 작은 텍스트의 줄 정렬을 만든다. `src/project-compare-vscode.js`가 상단 목록과 하단 좌우 변경 줄 미리보기, 상태·경로 필터, Compare by, Swap Sides, Refresh, Open File Diff, Close를 제공한다. 두 파일 모두 존재하면 Open File Diff가 `vscode.diff`를 연다. |
| 오류·취소 | 비교 대상 선택 취소는 탭을 열지 않는다. 파일/폴더 혼합, 동일한 경로, 심볼릭 링크, 조사 한도, 파일 외부 수정은 오류나 미검토 상태로 보인다. 폴더 비교 화면에서 Escape/Close는 탭을 닫는다. 동기화 쓰기는 제공하지 않는다. |

폴더 내용 비교는 2,000항목·32단계·파일당 해시 32MiB까지이고, 한쪽 텍스트 미리보기는 256KiB까지다. 변경 줄 정렬은 양쪽 각각 400줄까지다. 같은 크기의 더 큰 파일은 **미검토**로 표시한다. 타임스탬프/크기 기준의 `identical`은 선택된 기준에서 일치한다는 뜻이다. 필터와 Compare by 값은 열린 탭에만 적용된다.

## 7관문 범위

| 관문 | 이번 소스 범위 | 남은 확인·구현 |
| --- | --- | --- |
| Entry point | Project 직접 메뉴, Project Actions, Project Ctrl+D, Editor Clipboard 메뉴, 빈 Diff 명령 | 원본·설치본 동일 입력 및 정확한 위치 대조 |
| Enabled conditions | 정확히 두 Project 항목, 같은 종류의 로컬 일반 파일/디렉터리, 비어 있는 클립보드, 외부 대상 취소 | VCS 버전·복수 버전·읽기 전용 상태별 배치 |
| Dialog or popup | 대상 선택창, 네이티브 두 파일 Diff, 자체 상하 폴더 비교 화면 | 세 화면 Diff, 별도 창, 원본 화면 크기·배치·세부 도구 |
| Input and cancel | 대상 선택 취소, 상태/경로 필터, 기준 변경, Swap, Refresh, Escape/Close | 세 번째 파일, 파일/폴더 선택·전체 동기화, 별도 창 전환 |
| Error outcome | 혼합 종류·동일 경로·한도·외부 변경·비어 있는 클립보드 메시지 | 바이너리 원본 동작, 권한 오류·대량 폴더에서의 설치본 메시지 |
| Success outcome | 상단 상태 행, 하단 좌우 텍스트, 실제 파일 쌍의 네이티브 Diff | Diff 편집 적용/되돌리기와 승인된 동기화 결과의 설치본 확인 |
| Restart or persistence | 네이티브 Diff 탭의 호스트 동작 이용 | 폴더 탭·필터·뷰어 옵션 복구와 원본 재시작 대조 |

## 확인

`node --test test/project-compare.test.js test/project-window.test.js`는 Project 메뉴에서 Compare Files와 Compare Directories를 선택하고, 폴더 탭의 목록·미리보기·파일 Diff·외부 수정 차단·닫기를 검사한다. 클립보드 비어 있음과 빈 Diff 명령, 메뉴 및 키 범위도 검사한다. `node scripts/build.js`, `node scripts/publication-audit.js --tracked`, `git diff --check`는 최종 결과를 통합 회차에서 다시 기록한다.
