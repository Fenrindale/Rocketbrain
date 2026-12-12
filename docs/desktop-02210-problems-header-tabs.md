# Desktop 0.221.0 Problems 머리글의 File과 Project Errors 탭

0.221.0에서는 IntelliJ IDEA 모드 Problems 도구 창 머리글을 원본처럼 그렸다. 제목, File 탭(연 파일의 문제 수), Project Errors 탭, Options, Hide 순서다. 0.220.0 설치본에서 찾은 Terminal 머리글 문제도 고쳤다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3에서 Alt+6으로 Problems를 열어 숨은 데스크톱에서 관찰했다(`orig-idea/tree-problems-0220.json`, `orig-idea/problems-0220.png`, 앞서 찍은 `orig-idea/problems-click-0218.png`).

- 머리글(49,633 1302×41): `Problems` 제목(49,633 82×41), `File 10` 탭(131,633 68×41, 고른 탭), `Security`(199,633), `Project Errors`(266,633), `Qodana`(365,633). 오른쪽 끝에 Options(1291,641)와 Hide(1317,641).
- File 탭 내용: `App.java` 줄 아래에 그 파일의 오류 5개와 경고 5개. 숫자 10은 그 합이다.
- 내용 왼쪽에 세로 단추 줄(49,674 38×277): 보기 단추, Show Quick-Fixes, Open Editor Preview.

관찰 뒤 Problems는 Shift+Escape로 숨기고 Project에 초점을 되돌렸다.

## 0.220.0까지

Problems 머리글은 제목 다음에 Code OSS의 필터 입력란, More Filters, Collapse All, View as Table이 있었다. 처음에는 작업 공간 전체의 모든 문제를 보였다.

0.220.0 설치본의 Terminal 머리글은 Options와 Hide가 오른쪽 끝이 아니라 탭 바로 뒤에 붙었다.

## 바꾼 것

| 부분 | 0.220.0 | 0.221.0 |
| --- | --- | --- |
| Problems 제목 다음 | Code OSS 필터 입력란과 단추 | File 탭, Project Errors 탭 |
| File 탭 | (없음) | 연 파일의 문제만, 오류·경고·정보 모두. 연 파일에 문제가 있으면 수를 붙인다(File 10) |
| Project Errors 탭 | (없음) | 모든 파일의 오류만 |
| Problems를 처음 열 때 | 작업 공간 전체 | File 탭 |
| Terminal과 Problems의 Options, Hide | Terminal은 탭 바로 뒤 | 머리글 오른쪽 끝 |

두 탭은 Code OSS Problems 보기의 필터(Show Active File Only, Errors, Warnings, Infos)를 바꿔서 보여 준다. 그래서 고른 탭은 창을 다시 열어도 Code OSS가 저장한 필터대로 남는다.

## 시험

- `test/desktop-problems-header.test.js`(브라우저): 머리글이 Problems, File 10, Project Errors, Options, Hide 순서이고 처음에 File이 골라진다. Code OSS 필터 입력란과 단추는 숨는다. Options와 Hide는 1288, 1318에 있다. Project Errors를 누르면 필터가 오류만, 모든 파일이 된다. 문제가 없는 파일로 바꾸면 File에 수가 없다. File을 누르면 연 파일, 모든 심각도로 돌아온다. 다른 도구 창이 오면 원래 단추가 돌아온다.
- `test/desktop-terminal-header.test.js`(브라우저): Terminal의 Options와 Hide가 오른쪽 끝(1300 너머)에 있다. 이 고침을 빼면 실패한다.

## 남은 차이

- 원본의 Security, Qodana 탭은 없다. 각각 의존성 취약점 검사와 JetBrains Qodana 서비스에 붙은 탭이다.
- 내용 왼쪽의 세로 단추 줄(보기, Show Quick-Fixes, Open Editor Preview)은 없다. Code OSS 트리가 그대로 보인다.
- Project Errors 탭의 내용은 언어 서버가 알려 준 오류다. 원본처럼 프로젝트 전체를 따로 분석하지 않는다.
- DataGrip 모드 Problems 머리글은 바꾸지 않았다. 원본 DataGrip의 Problems는 아직 관찰하지 않았다.

## 설치본 결과

빌드 48920875418(커밋 87d84e6b)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `f3dc617e55a9c6e73b85c335ce216d4aecad0b2c5fe89597f30dcadb85b48914`이다. 오류 셋이 있는 `bad.json`과 오류 없는 `good.json`만 든 폴더를 열었다.

| 확인 | 결과 |
| --- | --- |
| `bad.json`을 열고 Alt+6 | 머리글이 Problems(63,527), 고른 탭 File 3(120,530), Project Errors(173,530), Options(1286,530), Hide(1316,530). Code OSS 필터 입력란과 단추는 없다. 내용은 `bad.json`의 오류 셋 |
| Project Errors 누르기 | Project Errors가 골라지고 모든 파일의 오류(`bad.json` 3개)가 나온다 |
| `good.json`을 열고 File 누르기 | 탭 이름이 수 없이 File. 내용은 `No problems have been detected in the current file.` |
| 다시 `bad.json` | File 3으로 바뀐다 |
| Alt+F12로 Terminal | Options(1286,530)와 Hide(1316,530)가 오른쪽 끝에 있다. 0.220.0의 문제가 고쳐졌다 |

찾은 문제:

- Problems 트리에서 글자를 치거나 Ctrl+F를 눌러도 Speed Search가 열리지 않는다. Code OSS Problems 트리는 글자 찾기를 켜지 않고, 글자를 치면 숨긴 필터 입력란으로 초점을 보내려 한다. 원본은 글자를 치면 Speed Search가 열린다.
- Terminal에 초점이 있을 때 Alt+6을 누르면 Problems가 열리지 않고 PowerShell이 그 키를 받는다(`digit-argument: 6`). 원본에서 같은 키가 어떻게 되는지는 아직 관찰하지 않았다.
