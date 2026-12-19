# Desktop 0.392.0: 폴더 메뉴의 Build Module과 Rebuild

Project 창에서 폴더를 오른쪽 클릭했을 때, Delete… 자리와 그 아래 줄이 원본처럼 그 폴더가 모듈에서 무엇인지에 따라 바뀐다. 모듈 폴더는 Remove Module과 Build Module '<모듈>', Rebuild Module '<모듈>'을, 루트와 그 안의 폴더는 Rebuild '<패키지>'를 보인다. 그 폴더에서 누른 Ctrl+Shift+F9는 그 Rebuild 줄과 같은 일을 한다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 폴더마다 오른쪽 클릭 메뉴를 열어 읽고 Escape로 닫았다(누른 줄 없음).

- 모듈 폴더(프로젝트 폴더 ps-observe, 모듈 web의 폴더 web): Optimize Imports 다음에 Delete… 대신 Remove Module(단축키 Delete)이 있었다. 구분선 뒤에 Build Module '<모듈>'(단축키 없음), Rebuild Module '<모듈>'(Ctrl+Shift+F9)이 있었고, 구분선 뒤에 Open In이 왔다.
- 소스 루트 src, 테스트 소스 루트 test, 리소스 루트 resources: Delete… 다음 구분선 뒤에 Rebuild '<default>'(Ctrl+Shift+F9), 구분선, Open In.
- 역할 없는 폴더 lib, 제외 폴더 out, .idea: Delete… 다음 구분선 뒤에 바로 Open In.
- 0.304.0 기록(docs/desktop-03040-project-tests.md)에서 소스 루트 안의 패키지 demo는 Delete… 다음 구분선 뒤에 Rebuild 'demo'(Ctrl+Shift+F9)와 Run 'Tests in 'demo'' 같은 실행 줄을 한 묶음으로 보였다.

## 바뀐 것

- 폴더 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts)
  - 모듈 폴더(트리 줄 종류에 .content)에서는 Delete…를 숨기고 꺼진 Remove Module을 보인다.
  - Delete… 아래 묶음의 맨 앞에 Build Module, Rebuild Module(모듈 폴더), Rebuild(소스, 테스트, 리소스, 테스트 리소스 루트와 그 안의 폴더)를 둔다. 실행 줄은 그 뒤에 그대로 온다.
  - 트리 메뉴에서만 줄 이름에 모듈 이름이나 패키지 이름을 붙인다. 루트는 '<default>', 루트 안의 폴더는 루트부터의 경로를 점으로 이은 이름이다.
- 새 파일 src/java/project-build-rows-vscode.js: Java 모델이 바뀔 때마다 모듈 폴더와 그 이름, 모든 루트를 워크벤치에 보낸다. 모듈 파일(.iml)이 있는 모듈은 그 파일 이름을 모듈 이름으로 쓴다(원본이 그렇게 부른다). 바뀐 것이 없으면 다시 보내지 않는다.
- 워크벤치(desktop/workbench/rocketbrainTitlebar.ts)는 그 목록과 Project 창의 포커스 줄로 이름을 정한다. 목록이 오면 포커스 감시를 시작한다.
- Build Module은 rocketbrain.java.workbench.buildModule을, Rebuild Module과 Rebuild는 rocketbrain.java.workbench.rebuildModule을 그 폴더로 부른다.
- Project 창에서 폴더를 고르고 누른 Ctrl+Shift+F9(desktop/keyboard-defaults.cjs, src/database-workbench.js)는 모듈 폴더와 루트, 루트 안의 폴더면 그 모듈을 다시 빌드한다. 파일을 골랐으면 전처럼 앞에 열린 파일을 Recompile한다. 같은 키의 Recompile 뒤에 두어 Project 창에서 이긴다.

## 원본과 다른 점과 내가 정한 것

- Remove Module은 꺼 둔다. 모듈을 프로젝트에서 빼는 일은 아직 없다. 모듈 폴더에서 누른 Delete 키는 전처럼 Delete 창을 연다(프로젝트 폴더 자체는 전처럼 거절한다). 원본의 Delete 키는 Remove Module이다.
- Rebuild '<패키지>'는 원본에서 그 패키지만 다시 컴파일한다. 우리 Java 엔진은 모듈 단위로 빌드하므로 그 모듈 전체를 다시 빌드한다.
- 루트 안의 폴더가 리소스 루트 안에 있어도 Rebuild '<경로>'를 보인다. 리소스 루트 안의 폴더 메뉴는 원본에서 보지 않았다.
- 모듈 폴더이면서 소스 루트인 폴더는 모듈 줄만 보인다. 원본에서 보지 않았다.
- Build Module과 실행 줄이 함께 나오는 모듈 폴더는 원본에서 보지 않았다. 0.304.0의 패키지 기록처럼 한 묶음에 빌드 줄을 먼저 둔다.

## 시험

- test/desktop-build-rows.test.js: 모듈 폴더, 소스·테스트·리소스 루트, 루트 안의 패키지, 역할 없는 폴더와 제외 폴더의 Optimize Imports부터 Open In까지 줄과 이름, 줄이 그 폴더를 빌드 명령에 넘기는 것, 확장이 보내는 모듈 이름(모듈 파일 이름)과 루트, 바뀔 때만 다시 보내는 것, Project 창의 Ctrl+Shift+F9 키.

## 설치본 결과

Windows 설치본 0.392.0(커밋 573abefe)을 프로필 s160으로 띄워 _local/qa-0388/ps에서 확인했다.

- 모듈 파일만 있는 시험용 프로젝트 _local/qa-0388/ps(모듈 ps-tests)로 띄웠다.
- 모듈 폴더 ps의 메뉴에서 Optimize Imports 다음에 Delete… 대신 꺼진 Remove Module(단축키 Delete)이 있었다. 그 아래 구분선 뒤에 Build Module 'ps-tests'와 Rebuild Module 'ps-tests'(Ctrl+Shift+F9)가 있었고, 구분선 뒤에 Open In이 이어졌다.
- 소스 루트 src의 메뉴에는 Delete… 다음 구분선 뒤에 Rebuild '<default>'(Ctrl+Shift+F9)가 있었다.
- Build Module 'ps-tests'를 누르자 Build 창에 "ps: build finished"가 남았다. src의 Rebuild '<default>'를 누르자 컴파일한 파일을 지우고 ps 전체를 다시 컴파일해 "ps: rebuild finished"가 남았다. 둘 다 성공으로 끝났다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
