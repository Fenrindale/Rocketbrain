# File Type Association 소스 구현 범위

2026-12-06. [IntelliJ IDEA 2026.3의 File type associations 문서](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html)를 공개 동작 기준으로 사용했다. 원본 바이너리·코드·리소스와 설치본 화면은 읽지 않았다. Windows 잠금 해제 **완료 통지 전**이므로 원본 및 Rocketbrain 앱에 GUI 입력을 보내지 않았다.

## 연결한 경로

| 흐름 | 현재 소스 경로와 결과 |
| --- | --- |
| 알 수 없는 Project 파일 열기 | `src/project-window-vscode.js`가 `plaintext`로 열린 미등록 확장자에 대해 `src/project-file-types-vscode.js`의 `Register New File Type Association` Workbench 모달을 연다. 일반적인 `.txt`, `.text`, `.log`, `.nfo`는 묻지 않는다. 취소하면 편집기를 열지 않는다. |
| Project 우클릭 | 파일 항목의 `Associate with File Type…`를 `package.json`의 Project context menu와 Project Actions 목록에 배치했다. |
| 패턴과 처리 방식 | 현재 파일 이름과 `*.extension` 중 하나를 고른다. 특정 파일의 규칙을 추가해도 기존 확장자 전체 규칙을 유지한다. Text는 `files.associations`에 `plaintext`로 저장하고 Python/Shell/Node shebang 일부를 열 때 감지한다. IDE는 설치된 Code OSS 언어 ID에 연결한다. Associated application은 Project 열기에서 시스템 외부 열기를 요청한다. |
| 설정 수정 | `File Types Settings…` 명령은 현재 명령 검색에서 `Settings · Editor · File Types` 별도 모달을 열어 저장된 사용자 패턴을 추가·수정·삭제한다. 기존의 다른 `files.associations` 항목은 보존하고, 다시 열 때 저장된 연결을 적용한다. |
| 오류·취소 | 대화창 취소, 선택 변경, 잘못된 패턴·언어는 설정을 바꾸지 않는다. 외부 앱 열기 실패는 오류로 보인다. 설정 저장이 실패하면 이전 `files.associations` 값으로 복구를 시도한다. |

## 아직 동등하지 않은 부분

- 원본의 **File > File Properties > Associate with File Type…** 주 메뉴 항목과 **Settings > Editor > File Types** 트리 페이지는 이번 소스에 없다. 확장 메뉴 기여점만으로 고정 Code OSS의 File 주 메뉴에 넣을 수 없어 Workbench 경로가 추가로 필요하다. 현재 설정 화면은 별도 모달이다.
- 사용자 정의 파일 유형의 키워드·주석·괄호 구문 강조, OS 기본 앱 등록, 개별 파일 Override/Revert, 임의 content detection, native File 열기·외부 링크에서의 자동 팝업은 구현하지 않았다. 미등록 바이너리 파일은 `openTextDocument`가 거부하면 이 흐름으로 진입하지 않는다.
- 팝업의 정확한 크기·버튼 위치·설정 트리·재시작 결과를 원본과 설치본에 같은 입력으로 대조하지 않았다. 이 흐름은 소스에 경로가 있는 **부분 구현**이며 수락 관문은 0이다.

## 소스 확인

`test/project-file-types.test.js`와 `test/project-window.test.js`에서 자동 팝업, Project context 메뉴, 현재 파일/확장자 선택, 텍스트·IDE·외부 앱 처리, 취소, 선택 변경 뒤 쓰기 차단, 설정 추가·수정·삭제, 재열기와 기존 연결 보존을 시험했다. 집중 시험 **39/39**과 `node scripts/build.js`가 통과했다. `node scripts/publication-audit.js --tracked`는 별도 실행 결과를 기록한다.
