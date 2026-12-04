# Java Ctrl+클릭 소스 조사 — 2026-12-04

현재 Windows에 등록된 Rocketbrain Desktop은 **0.59.0**(내장 확장 **0.210.0**)이며 설치 경로는 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`다. 격리 설치 후보 `D:\Rocketbrain-CodeOSS\qa-install-0680-candidate3`은 Desktop **0.68.0**(내장 확장 **0.219.0**)이다. 두 설치본의 `workbench.desktop.main.js`를 읽어 확인한 결과, 0.59에는 Java 전용 Ctrl+클릭 제스처 보정이 없고 0.68에는 있다. 해당 보정의 소스는 [`desktop/patch-workbench.cjs`](../desktop/patch-workbench.cjs)의 `patchJavaDefinitionGesture`다.

Code OSS는 Windows에서 유효한 `editor.multiCursorModifier`가 `ctrlCmd`이면 정의 이동 제스처를 Alt+클릭으로 바꾼다. 따라서 **0.59에서 해당 설정이 유효했다면** Java Ctrl+클릭이 동작하지 않는 경로가 있다. 사용자 전역 설정에는 재정의가 없었지만 실패한 작업공간의 설정은 확인되지 않았다. 이 바이너리 차이만으로 사용자가 보고한 전체 실패의 원인을 확정할 수 없다.

헤드리스 검증에서는 관리 JDT LS가 Java 메서드 선언, 정확한 오버로드와 JDK 소스 대상을 반환했다(`node --test --test-name-pattern='real JDT resolves Java declarations' test/java-symbol-navigation.test.js`, **1/1 통과**). 제스처, 정의 공급자, Ctrl+B 및 키맵 관련 시험은 **27/27 통과**했다(`test/java-definition-gesture.test.js`, `test/java-definition-ready-lsp.test.js`, `test/java-definition-registration-order.test.js`, `test/desktop-keyboard-defaults.test.js`, `test/declaration-or-usages.test.js`). 이 시험은 사용자의 설치본에서 실제 마우스 입력을 검증하지 않는다.

남은 검증은 Windows 잠금 해제 알림 뒤, 사용자가 실패를 겪은 **동일한 프로젝트와 프로필**에서 등록 0.59 설치본과 최신 후보의 활성 언어·작업공간 신뢰·Java 모드·유효 modifier·정의 공급자 결과·Ctrl+호버·Ctrl+클릭을 순서대로 확인하는 것이다. 그 전에는 해결이나 원인 확정을 기록하지 않는다.
