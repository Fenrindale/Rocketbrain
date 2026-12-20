# Desktop 0.418.0: File Resolve Mode 목록의 설명 줄

DataGrip 모드 쿼리 콘솔 도구 막대의 Script/Playground 단추를 누르면 나오는 "File Resolve Mode" 목록에서, 맨 아래 설명 줄이 포커스가 간 줄에 맞게 바뀐다. 전에는 어느 줄에 있든 같은 문장이었다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 cte.sql 도구 막대의 "Script ▾"를 눌러 보았다. 아무 줄도 고르지 않고 Escape로 닫았다.

- 머리 "File Resolve Mode" 아래에 Script(체크 표시)와 Playground 두 줄, 그 아래 회색 설명 줄이 있었다.
- 아래 화살표로 Playground에 가자 설명 줄이 Playground를 설명하는 다른 문장으로 바뀌었다. Script 줄에서는 Script를 설명하는 문장이었다.

## 바뀐 것

- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: 목록의 각 줄이 포커스를 받으면 설명 줄을 그 줄의 뜻으로 바꾼다. 처음에는 Script의 뜻을 보인다.

## 원본과 다른 점과 내가 정한 것

- 설명 문장은 우리 말로 썼다. 0.417.0까지 쓰던 문장은 원본의 Script 설명과 같은 글이어서 바꾸었다. Script는 "Each statement may use what the ones above it made", Playground는 "Each statement is read on its own"이다.
- 목록이 열리면 전처럼 포커스가 첫 줄 Script에 가므로 처음 설명은 Script의 뜻이다. 마우스를 올린 줄을 따르는지는 원본에서 보지 못해 넣지 않았다.
- 파일(.sql) 도구 막대의 Script 단추는 그대로 꺼져 있다. 파일의 resolve mode는 아직 우리 분석에 쓰이지 않는다.

## 시험

- test/desktop-workbench.test.js: 콘솔 도구 막대 시험에서 목록을 연 뒤 설명 줄이 Script의 뜻이고, Playground 줄에 포커스가 가면 Playground의 뜻으로, 다시 Script 줄로 가면 Script의 뜻으로 돌아오는 것.

## 설치본 결과

Windows 설치본 0.418.0(커밋 44cfc53e)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. Database Explorer에서 local.sqlite를 고르고 기본 쿼리 콘솔(console.sql)을 열었다. 콘솔 툴바의 Playground 단추가 켜져 있었다.
- Playground 단추를 누르자 "File Resolve Mode" 목록이 단추 아래에 열렸다. Script, ✓ Playground, 그 아래 설명 줄이 있었고, 설명 줄은 Script의 뜻 "Each statement may use what the ones above it made"였다.
- 목록이 열린 뒤 어느 줄에도 포커스가 없었다. 포커스는 편집기에 남아 있었다. 아래 화살표를 누르자 Script 줄에 포커스가 가고 설명이 Script의 뜻이었다. 위 화살표로 Playground 줄에 가자 설명이 "Each statement is read on its own"으로 바뀌었다. Escape로 닫았다.
- Explain 목록도 열린 뒤 포커스가 편집기에 있었다. Tx 목록은 Auto 줄에 포커스가 있었다. 포커스 문제는 0.419.0에서 고쳤다.
- 주 메뉴 세기는 IntelliJ IDEA 430/99, DataGrip 256/63이다(합계 682). 이번에는 걸을 때 Database Explorer가 열려 있어 Window ▸ Active Tool Window 줄이 다시 켜졌다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 26개로 그대로다.
- 주 메뉴의 켜진 행은 Java 430개(꺼짐 99), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 682개로, 원본 메뉴 행 841개의 81.1%다.
