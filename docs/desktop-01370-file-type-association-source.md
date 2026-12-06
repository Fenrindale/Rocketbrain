# File Type Association 소스 구현 범위

2026-12-06. [IntelliJ IDEA 2026.3의 File type associations 문서](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html)를 공개 동작 기준으로 사용했다. 원본 바이너리·코드·리소스와 설치본 화면은 읽지 않았다. Windows 잠금 해제 **완료 통지 전**이므로 원본 및 Rocketbrain 앱에 GUI 입력을 보내지 않았다.

## 연결한 경로

| 흐름 | 현재 소스 경로와 결과 |
| --- | --- |
| 알 수 없는 Project 파일 열기 | `src/project-window-vscode.js`가 `plaintext`로 열린 미등록 확장자에 대해 `src/project-file-types-vscode.js`의 `Register New File Type Association` Workbench 모달을 연다. 일반적인 `.txt`, `.text`, `.log`, `.nfo`는 묻지 않는다. 취소하면 편집기를 열지 않는다. |
| Project 우클릭 | 파일 항목의 `Associate with File Type…`를 `package.json`의 Project context menu와 Project Actions 목록에 배치했다. |
| 패턴과 처리 방식 | 현재 파일 이름과 `*.extension` 중 하나를 고른다. 특정 파일의 규칙을 추가해도 기존 확장자 전체 규칙을 유지한다. Text는 `files.associations`에 `plaintext`로 저장하고 Python/Shell/Node shebang 일부를 열 때 감지한다. IDE는 설치된 Code OSS 언어 ID에 연결한다. Associated application은 Project 열기에서 시스템 외부 열기를 요청한다. |
| File 주 메뉴 | Workbench `File > File Properties > Associate with File Type…`에서 같은 선택 파일 연결 대화창으로 들어간다. 파일이 선택되지 않았으면 명시적인 대상 파일을 요구한다. |
| 설정 수정 | `Settings > Editor > File Types` 트리 페이지에 저장된 사용자 패턴 목록과 Add/Edit/Remove 입력을 둔다. Apply 전에는 메모리에서만 바꾸고 Cancel은 버린다. 적용할 때 기존의 다른 `files.associations` 항목을 보존하며, 다시 열면 저장된 연결을 표시한다. |
| 오류·취소 | 대화창 취소, 선택 변경, 잘못된 패턴·언어는 설정을 바꾸지 않는다. 외부 앱 열기 실패는 오류로 보인다. 설정 저장이 실패하면 이전 `files.associations` 값으로 복구를 시도한다. |

## 아직 동등하지 않은 부분

- `Settings > Editor > File Types`의 목록은 Rocketbrain이 관리하는 패턴만 보여 준다. 모든 기본 파일 유형의 목록, 패턴의 우선순위 편집, 사용자 정의 구문 규칙과 정확한 원본 UI 배치는 아직 원본·설치본의 대응 입력으로 확인하지 않았다.
- 사용자 정의 파일 유형의 키워드·주석·괄호 구문 강조, OS 기본 앱 등록, 개별 파일 Override/Revert, 임의 content detection, native File 열기·외부 링크에서의 자동 팝업은 구현하지 않았다. 미등록 바이너리 파일은 `openTextDocument`가 거부하면 이 흐름으로 진입하지 않는다.
- 팝업의 정확한 크기·버튼 위치·설정 트리·재시작 결과를 원본과 설치본에 같은 입력으로 대조하지 않았다. 이 흐름은 소스에 경로가 있는 **부분 구현**이며 수락 관문은 0이다.

## 소스 확인

`test/project-file-types.test.js`, `test/project-window.test.js`, `test/desktop-workbench.test.js`에서 자동 팝업, Project context 메뉴, File 주 메뉴 항목, 현재 파일/확장자 선택, 텍스트·IDE·외부 앱 처리, 취소, 선택 변경 뒤 쓰기 차단, 설정 추가·수정·삭제, Apply/Cancel/재열기, 동시 변경 및 저장 오류 복구를 시험한다. 소스 시험은 Windows 잠금 중에 수행했으며 원본·설치본 입력 검증은 잠금 해제 통지 뒤 남아 있다.

첫 분리 작업 폴더에서 `pnpm install --frozen-lockfile`은 392개 기존 패키지를 재사용했지만 `ERR_PNPM_IGNORED_BUILDS`(`cpu-features`, `protobufjs`, `ssh2`)로 **exit 1**이었다. 이 설치 명령을 통과로 표시하지 않는다. 의존성은 격리 작업 폴더의 `node_modules`를 연결해 별도로 실행했다. 관련 소스 회귀 시험 **395/395**, `node scripts/build.js`, 고정 원본 SHA-256 `8d84032a…84a1fd5` Code OSS 번들 패치와 패치 후 `node --check`가 통과했다. 출판 감사 결과는 커밋 전에 별도로 확인한다.
