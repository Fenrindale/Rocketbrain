# DataGrip Code Folding 설정: 소스 연결 범위

2026-12-05. 기준은 [DataGrip 2026.3 Code Folding 설정](https://www.jetbrains.com/help/datagrip/2026.3/code-folding-settings.html)과 [DataGrip 편집기 접기 동작](https://www.jetbrains.com/help/datagrip/2026.3/work-with-sql-code.html), [VS Code 편집기 접기](https://code.visualstudio.com/docs/editing/codebasics)다. 원본 설치본 또는 Rocketbrain 설치본의 새 화면 입력 결과는 아니다.

DataGrip 모드의 `File > Settings > Editor > General > Code Folding`에 화살표 표시 체크박스와 `Always`/`On mouse hover` 선택, `Fold by default > Imports`를 배치했다. 화살표는 설치된 Code OSS 편집기의 `editor.showFoldingControls` 값 `always`/`mouseover`/`never`를 사용한다. 체크박스를 끄면 `never`를 저장하므로 접기 명령 자체는 남는다. `Imports`는 호스트의 `editor.foldingImportsByDefault`에 연결되며 Java import 구역에 한정한다. SQL과 Java의 접기 구역은 편집기의 기존 들여쓰기·언어 공급자 경로를 따른다. 설정은 변경 즉시 적용하지 않고 Settings `Apply` 또는 `OK`에서 사용자 범위로 저장한다. `Cancel`은 초안을 버린다.

원본 페이지에 있는 `Show bottom arrows`는 호스트의 전용 설정이 없어 화면에 비활성 상태로 표시한다. 그 밖의 기본 접기 범주와 원본의 언어별 옵션, SQL 구문별 기본 접기는 연결하지 않았다. 코드 접기 제스처와 단축키는 이 소스 작업에서 변경하지 않았다. 설치본에서 화살표 배치, 적용·취소 뒤 재열기, Java import와 SQL 접기 구역을 원본과 같은 입력으로 확인해야 한다. DataGrip 추가 화면 후보 `DG-UIREF-SCREEN-104-CODE_FOLDING_SETTINGS`의 소스 경로만 제한적으로 생겼으며 원본·설치본 동일 입력 수락은 여전히 **0/25**다.

`test/desktop-workbench.test.js`는 DataGrip 설정 트리 위치, 화살표 표시·숨기기, 모드 변경, Java import 설정, Apply/OK/Cancel 및 다시 열기, Java 모드의 별도 트리를 확인한다. 데스크톱 Workbench 테스트 **290/290**와 확장 빌드가 통과했다.
