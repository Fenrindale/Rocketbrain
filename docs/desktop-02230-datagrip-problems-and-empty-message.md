# Desktop 0.223.0 DataGrip 모드 Problems와 빈 Problems 안내문

0.223.0에서는 0.221.0과 0.222.0에서 IntelliJ IDEA 모드에만 붙인 Problems 머리글, 세로 단추 줄, Speed Search를 DataGrip 모드에도 붙였다. 그리고 선택한 문제가 없을 때 Show Quick-Fixes를 끄고, 문제가 없을 때의 안내문을 원본 자리로 옮겼다.

## 원본 기록

2026-12-12 DataGrip 2026.3에서 Problems를 열어 숨은 데스크톱에서 관찰했다(`orig-dg/tree-problems-0221.json`, `orig-dg/problems-0221.png`, `orig-dg/problems-options-0221.png`).

- 머리글(15,564 1298×41): `Problems`(82×41), `File`(97,564 46×41, 고른 탭. 콘솔에 문제가 없어 수가 없다), `Project Errors`(143,564 99×41). Security, Qodana 탭은 없다. 오른쪽 끝에 Options(1325,572), Hide(1351,572).
- 내용 왼쪽 단추 줄(15,605 38×346): 보기 단추(22,610), Show Quick-Fixes(22,636, 비활성), Open Editor Preview(22,662, 비활성). 고른 문제가 없어서 둘 다 비활성이다. IntelliJ IDEA에서 문제를 골랐을 때는 둘 다 활성이었다.
- 보기 단추 목록(170×244): `Show` 제목, ✓Warning, ✓Weak Warning, ✓Server Problem, ✓Show Other Problems, 구분선, `Sort By` 제목, ✓Severity, Name, 구분선, Group by Inspection. IntelliJ IDEA의 Debugger Suggestion이 없다.
- 머리글 Options 목록: Open Files with Single Click, Enable Preview Tab, Open Editor Preview(비활성), Speed Search(Ctrl+F), Group Tabs, View Mode >, Move to >, Resize >, Remove from Sidebar.
- 문제가 없을 때: 트리 자리 가운데에 `No problems in console.sql`. 글자 위쪽이 트리 위에서 (트리 높이 − 글자 높이)/3 자리다(715, 트리 605부터 346 px).

IntelliJ IDEA에서도 문제가 없는 `pom.xml`을 열어 Problems를 봤다(`orig-idea/problems-empty-0221.png`). File 탭은 수 없이 `File`(46×41)이고 `No problems in pom.xml`이 가운데, 글자 위쪽이 761(트리 674부터 277 px)이다.

관찰 뒤 두 원본 모두 Problems를 숨기고 처음 배치(DataGrip은 Database Output, 콘솔 편집기 초점; IntelliJ IDEA는 App.java, Project 초점)로 되돌렸다.

## 0.222.0까지

DataGrip 모드 Problems는 Code OSS 머리글(필터 입력란, 단추) 그대로였고 세로 단추 줄과 Speed Search가 없었다. Show Quick-Fixes는 늘 활성이었다. 문제가 없으면 Code OSS 안내문이 트리 왼쪽 위에 나왔다.

## 바꾼 것

| 부분 | 0.222.0 | 0.223.0 |
| --- | --- | --- |
| DataGrip 모드 Problems 머리글 | Code OSS 필터와 단추 | Problems, File(수), Project Errors, Options, Hide |
| DataGrip 모드 단추 줄, Speed Search | 없다 | IntelliJ IDEA 모드와 같다 |
| DataGrip 모드 View Options | (없음) | Debugger Suggestion 없이 원본 목록 |
| Show Quick-Fixes | 늘 활성 | 고른 문제가 있을 때만 활성 |
| 문제가 없을 때 안내문 | 트리 왼쪽 위 | 가로 가운데, 위에서 (높이 − 글자)/3 |

## 시험

- `test/desktop-problems-header.test.js` 첫째 시험(브라우저): 안내문이 가로 가운데이고 글자 위쪽이 (높이 − 글자 높이)/3 자리다. 고른 문제가 없으면 Show Quick-Fixes가 비활성이고, 문제를 고르면 활성이 된다. DataGrip 모드로 다시 그리면 머리글이 Problems, File 10, Project Errors이고 View Options에 Debugger Suggestion이 없다.

## 남은 차이

- 안내문 글은 Code OSS 글(`No problems have been detected in the current file.`)이다.
- Open Editor Preview는 여전히 비활성이다.

## 설치본 결과

2026-12-12 CI 48931125293에서 만든 설치 파일(SHA-256 `44e8810f2ec2cb704beb6b8c11223ff0feede7491f16fcea88da703a13a35762`)을 격리 폴더에 설치하고, `bad.json`(JSON 오류 3개)과 `good.json`이 있는 폴더를 열어 확인했다.

- IntelliJ IDEA 모드에서 `good.json`을 열고 Alt+6을 누르면 File 탭이 수 없이 `File`이고, 안내문 `No problems have been detected in the current file.`이 트리 자리(91,559 1262×253)의 가로 가운데, 위에서 (높이 − 글자 높이)/3 자리(글자 위쪽 636)에 있다. 고른 문제가 없어 Show Quick-Fixes는 비활성이다.
- Database 모드로 바꾸고 `bad.json`을 열어 Problems를 보면 머리글이 Problems(15,527), `File 3`, Project Errors, 오른쪽 끝 Options(1328,530), Hide(1358,530)다. 트리 왼쪽에 View Options(12,564), Show Quick-Fixes(12,590, 비활성), Open Editor Preview(12,616, 비활성)가 있다.
- View Options 목록은 Show, ✓Warning, ✓Weak Warning, ✓Server Problem(비활성), ✓Show Other Problems(비활성), 구분선, Sort By, ✓Severity, Name(비활성), 구분선, Group by Inspection(비활성)이다. Debugger Suggestion이 없다.
- 문제 줄을 누르면 Show Quick-Fixes가 활성이 된다. `va`를 치면 트리 왼쪽 위(43,529 88×30)에 상자가 뜨고 Value expected 줄로 간다. Ctrl+F는 빈 상자를 연다. Escape로 닫힌다.
- 찾은 것: Problems가 숨어 있는 동안 연 `bad.json`이, Problems를 연 뒤에도 File 탭 수(3)와 달리 목록에 나오지 않고 `No problems have been detected in the current file.`이 보였다. 다른 편집기 탭을 눌렀다 돌아오면 목록이 맞게 나온다. Code OSS Problems 보기가 숨어 있는 동안 열린 파일을 따라가지 않기 때문이다. 다음 판에서 고친다.
