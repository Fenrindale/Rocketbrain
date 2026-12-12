# Desktop 0.240.0 설정 Revert changes, 바뀐 페이지 표시, Reset Setting

설정 페이지를 바꾸면 원본처럼 페이지 제목 바로 뒤에 Revert changes 링크가 생기고, 왼쪽 목록에서 그 페이지 이름이 링크 색으로 보인다. Advanced Settings는 기본값과 다른 행 뒤에 Reset Setting 단추가 생긴다. 0.238.0과 0.239.0 설치본에서 찾은 문제도 고쳤다.

## 원본 기록

DataGrip 2026.3 설정 창을 숨은 데스크톱에서 관찰 에이전트로 보았다. 값은 바꿨다가 되돌렸고 Apply나 OK는 누르지 않았다.

- Advanced Settings에서 "Show only line bookmarks in popup"을 끄자 페이지 제목 "Advanced Settings" 바로 뒤(331, 48)에 "Revert changes" 링크가 생겼다. 풍선 도움말은 "Revert all changes on this page to the previously saved state"다. Apply가 켜졌다.
- 바꾼 행 이름 뒤에 18×18px "Reset Setting" 단추(되돌리기 화살표)가 생겼다. 누르자 기본값으로 돌아가고 링크와 단추가 사라졌으며 Apply가 다시 꺼졌다.
- 다시 바꾼 뒤 Revert changes를 누르자 저장된 값으로 돌아가고 링크가 사라졌으며 Apply가 꺼졌다.
- 바꾼 채로 다른 페이지(Backup and Sync)로 가자 그 페이지에는 링크가 없고, 왼쪽 목록의 "Advanced Settings"가 링크 색으로 보였다. Apply는 켜진 채였다.
- Escape로 닫은 뒤 다시 열어 값이 그대로인 것을 확인했다.
- Show modified only를 켜고 바꾼 행이 없을 때 "Nothing found"가 보였다.
- 편집기 탭 줄의 빈 곳을 두 번 누르자 탭을 두 번 누른 것처럼 도구 창이 모두 숨었고, 다시 누르자 돌아왔다. 새 파일은 생기지 않았다.

기록: `orig-dg/settings-revert-modified-0239.png`, `settings-revert-reset-setting-0239.png`, `settings-revert-link-0239.png`, `settings-revert-other-page-0239.png`, `settings-revert-verify-0239.png`, `settings-modified-only-empty-0239.png`, `main-after-tabdbl-0240.png`, `main-after-tabdbl2-0240.png`.

## 0.239.0까지

설정 페이지를 바꿔도 페이지 쪽에는 아무 표시가 없었고 왼쪽 목록도 그대로였다. 페이지 단위로 되돌릴 수 없었다. 설치본에서 다음 문제를 찾았다.

- Advanced Settings 검색 칸에 글이 있을 때 Escape가 설정 창을 닫았다(0.238.0).
- 섹션 제목의 찾은 글자 뒤에 틈이 생겼다("Termin al", 0.238.0).
- 빈 탭 줄을 두 번 누르면 Untitled-1 새 파일이 생겼다(0.238.0).
- Database 모드 첫 실행 Import Settings 화면 아래에서 Ctrl+Alt+S로 설정이 열렸고, 설정을 닫으면 Import Settings 화면이 다시 보였다(0.238.0).
- 페이지 제목 줄이 18px 아래로 밀려 페이지 위쪽을 가렸다(0.239.0).

## 바꾼 것

- 바뀐 내용이 있는 페이지는 제목 바로 뒤에 Revert changes 링크가 있다. 값을 바꾸는 즉시 생기고, 누르면 그 페이지의 바뀐 내용만 저장된 상태로 돌아간다. 다른 페이지의 바뀐 내용은 남는다.
- 왼쪽 목록에서 바뀐 내용이 있는 페이지 이름은 링크 색이다.
- 일반 설정 행 말고도 Plugins, Keymap, Menus and Toolbars, Directory Mappings, Quick Lists, TODO, File Colors, Scopes, File Types 페이지의 자체 목록이 바뀌면 같은 링크와 표시가 생기고 Revert changes로 되돌아간다. 시험으로 확인한 것은 Advanced Settings 행과 Quick Lists이고, 나머지 페이지는 설치본에서 따로 확인한다.
- Advanced Settings에서 값이 기본값과 다른 행 뒤에 Reset Setting 단추가 있다. 누르면 기본값으로 돌아가고, 저장된 값과 다르면 바뀐 내용으로 남는다.
- 검색 칸에 글이 있을 때 첫 Escape는 글만 지우고 다음 Escape가 설정 창을 닫는다.
- 섹션 제목의 찾은 글자가 나머지 글자와 붙어 보인다.
- 빈 탭 줄을 두 번 누르면 탭을 두 번 누른 것처럼 도구 창을 숨기고 되살린다. 그 설정을 끄면 아무 일도 없다. 새 파일은 생기지 않는다.
- 첫 실행 Import Settings 화면이 떠 있는 동안 Ctrl, Alt가 들어간 단축키와 F 키는 IDE로 가지 않는다. Tab, Escape, Enter 같은 화면 안 키는 그대로다.
- 페이지 제목 줄이 페이지 영역 맨 위에 붙고, 스크롤해도 그 자리에 있다. Advanced Settings 검색 줄은 제목 줄 바로 아래에 남는다.

## 시험

- `test/desktop-workbench-settings-revert.test.js`: 값을 바꾸면 링크와 목록 표시가 생기는 것, 다른 페이지에서 링크가 없는 것, Revert changes로 돌아가는 것(Advanced Settings 행, Quick Lists 목록), Reset Setting, 검색 칸 Escape, 섹션 제목 글자, 빈 탭 줄 두 번 클릭을 본다.
- `test/first-run-workbench-modality.test.js`: Import Settings 화면에서 Ctrl+Alt+S, F4, Alt+1이 창으로 가지 않고 Tab, Enter는 화면 안에서 듣는 것을 실제 브라우저로 본다.
- `test/settings-page-title-layout.test.js`: 제목 줄이 스크롤 전후 모두 페이지 영역 맨 위에 있고 검색 줄이 그 아래에 붙는 것을 실제 브라우저로 잰다.

## 남은 차이

- 원본은 설정을 닫았다 열면 마지막으로 본 페이지가 열린다. Rocketbrain은 첫 페이지(Query Execution)로 열린다.
- 원본 Reset Setting 풍선 도움말은 기록하지 않았다.
- 링크 색 말고 원본 목록 표시의 다른 모양(굵기 등)은 비교하지 않았다.

## 설치본 결과

GitHub Actions 빌드 48976938449(커밋 743e44ee)의 설치본 0.240.0(확장 0.305.99)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 2a88672ff586829ba4dc2aa45ce2d29be3179775dece03f335ab57b039ea03f0이다.

- Database 모드의 첫 실행 Import Settings 화면에서 Ctrl+Alt+S를 눌러도 설정이 열리지 않고 Import Settings 화면이 그대로 있었다.
- 설정을 열자 페이지 제목 줄이 페이지 영역 맨 위(스크롤 영역 위쪽과 같은 높이)에 있고, Query Execution의 Execute 목록이 가려지지 않았다.
- Advanced Settings 검색 칸에 "Terminal"을 넣자 섹션 제목 "Terminal"이 틈 없이 한 단어로 보였다. Escape를 누르자 검색 칸만 비고 설정 창은 열려 있었다.
- "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab"을 끄자 제목 뒤에 Revert changes 링크, 그 행 뒤에 Reset Setting 단추가 생겼고, 왼쪽 목록의 Advanced Settings가 링크 색이 됐으며 "1 pending changes"가 보였다. Reset Setting을 누르자 행이 켜지고 링크와 단추가 사라졌으며 Apply가 꺼졌다. 다시 끄고 Revert changes를 누르자 같은 상태로 돌아갔다.
- 다시 끈 채 Keymap으로 가자 Keymap 제목 뒤에는 링크가 없고, 목록의 Advanced Settings는 링크 색이며 Apply는 켜져 있었다. Cancel로 닫았다.
- good.json을 연 뒤 탭 줄의 빈 곳을 두 번 누르자 왼쪽과 오른쪽 도구 창이 숨었고, 다시 두 번 누르자 돌아왔다. 새 파일은 생기지 않았다.
