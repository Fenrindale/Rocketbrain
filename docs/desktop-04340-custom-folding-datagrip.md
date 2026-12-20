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

설치본 확인 전.
