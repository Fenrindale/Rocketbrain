# Desktop 0.434.0: Custom Folding의 안내와 DataGrip 모드의 Ctrl+Alt+.

Ctrl+Alt+.(Custom Folding…)이 DataGrip 모드의 편집기에서도 동작한다. 두 모드 모두 파일에 region 주석으로 묶은 자리가 하나도 없으면 캐럿 위에 그런 자리가 없다는 안내가 뜬다. 전에는 아무 일도 없었다.

## 원본에서 본 것

2026-12-20에 보았다.

- DataGrip 2026.3 키맵 기록에 GotoCustomRegion(Custom Folding…, Ctrl+Alt+.)이 있다.
- DataGrip의 격리 프로젝트 grid-observe에서 region 주석이 없는 cte.sql에 캐럿을 두고 Ctrl+Alt+.을 누르자, 캐럿 위에 custom folding이 없다는 한 줄 안내가 떴다.
- IntelliJ IDEA의 격리 프로젝트 ps-observe에서 region 주석이 없는 Dates.java에 캐럿을 두고 Ctrl+Alt+.을 누르자 같은 안내가 캐럿 위에 떴다.

## 바뀐 것

- desktop/keyboard-defaults.cjs: Ctrl+Alt+.이 IntelliJ IDEA 모드와 DataGrip 모드의 편집기에서 Custom Folding을 부른다.
- desktop/workbench/rocketbrainMarkupConnect.ts: 고를 region이 없으면 목록 대신 Code OSS의 편집기 안내(캐럿 위의 말풍선)로 알린다.

## 원본과 다른 점과 내가 정한 것

- 안내 글은 우리 말로 썼다: "This file has no custom folding regions."
- region이 있는 SQL 파일에서 원본이 보이는 목록은 보지 않았다. 목록은 IntelliJ IDEA 모드에서 쓰던 것(0.331.0)과 같고, SQL의 `--region`/`--endregion` 주석도 읽는다.

## 시험

- test/desktop-markup-windows.test.js: region이 없을 때 캐럿 자리에 안내가 뜨고, 캐럿이 없으면 뜨지 않는 것. 목록 동작은 전과 같다.
- test/desktop-keyboard-defaults.test.js: Ctrl+Alt+.이 두 모드의 편집기에서 Custom Folding에 닿는 것.

## 설치본 결과

Windows 설치본 0.434.0(커밋 91838082)을 프로필 s160으로 띄워 DataGrip 모드와 IntelliJ IDEA 모드에서 Ctrl+Alt+.을 눌러 보았다.

- DataGrip 모드(qa-0403/dg): region 주석이 없는 cte.sql 2행에 캐럿을 두고 Ctrl+Alt+.을 눌렀지만 안내도 목록도 뜨지 않았다. 명령을 직접 불러도 같았다. 키는 Custom Folding 명령에 닿았는데, 그 명령을 감싼 곳이 IntelliJ IDEA 모드가 아니면 아무것도 하지 않고 돌아갔다. 원본과 다른 점이고 0.435.0에서 고쳤다.
- 같은 파일에서 IntelliJ IDEA 모드로 바꾸고 Ctrl+Alt+.을 누르자 캐럿 위에 "This file has no custom folding regions." 한 줄 안내가 떴다.
- IntelliJ IDEA 모드에서 저장하지 않은 SQL 파일에 `--region Doors`와 `--endregion`을 두고 Ctrl+Alt+.을 누르자, 창 가운데에 Go to Custom Folding 목록(167×74)이 Doors 한 줄로 떴다. Escape로 닫고 그 파일은 저장하지 않고 닫았다.
- 주 메뉴 세기는 IntelliJ IDEA 425/102, DataGrip 255/64다(합계 676, 0.433.0과 같다). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
