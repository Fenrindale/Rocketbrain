# Java Ctrl+클릭 소스 조사 — 2026-12-04

현재 Windows 시작 메뉴 바로가기는 Desktop **0.59.0**(내장 확장 **0.210.0**) 설치 경로 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`를 가리킨다. 최신 격리 설치 후보 `D:\Rocketbrain-CodeOSS\qa-install-0760-candidate`는 Desktop **0.76.0**(내장 확장 **0.227.0**)이다. 두 설치본의 내장 확장과 `workbench.desktop.main.js`를 읽어 확인했다. 0.59에는 Java 전용 Ctrl+클릭 제스처 보정이 없고 0.76에는 있다. 해당 보정의 소스는 [`desktop/patch-workbench.cjs`](../desktop/patch-workbench.cjs)의 `patchJavaDefinitionGesture`다. 두 설치본 모두 Java 정의 시작 공급자와 JDT 준비 단계 코드는 포함한다. 조사 시 실행 중인 Rocketbrain 프로세스는 없어서 사용자가 실패를 본 실행 파일은 확정하지 못했다.

Code OSS는 Windows에서 유효한 `editor.multiCursorModifier`가 `ctrlCmd`이면 정의 이동 제스처를 Alt+클릭으로 바꾼다. 따라서 **0.59에서 해당 설정이 유효했다면** Java Ctrl+클릭이 동작하지 않는 경로가 있다. 0.76의 제스처 패치는 Java 편집기에서 이 설정과 무관하게 Ctrl+클릭을 정의 이동으로 사용한다. 사용자 전역 설정에는 재정의가 없었지만 실패한 작업공간의 유효 설정과 실제 마우스 입력은 확인되지 않았다. 이 바이너리 차이만으로 사용자가 보고한 전체 실패의 원인을 확정할 수 없다.

헤드리스 검증에서는 관리 JDT LS가 Java 메서드 선언, 정확한 오버로드와 JDK 소스 대상을 반환했다(`node --test --test-name-pattern='real JDT resolves Java declarations' test/java-symbol-navigation.test.js`, **1/1 통과**). 제스처, 정의 공급자, Ctrl+B 및 키맵 관련 시험은 **27/27 통과**했다(`test/java-definition-gesture.test.js`, `test/java-definition-ready-lsp.test.js`, `test/java-definition-registration-order.test.js`, `test/desktop-keyboard-defaults.test.js`, `test/declaration-or-usages.test.js`). 이 시험은 사용자의 설치본에서 실제 마우스 입력을 검증하지 않는다.

## 요청에서 편집기 이동까지의 연결

`clickLinkGesture.ts`는 Ctrl을 누른 마우스 다운/업에서 링크 실행 이벤트를 만든다. `goToDefinitionAtPosition.ts`는 Java 텍스트 모델에 정의 공급자가 등록돼 있는지 확인한 뒤 `DefinitionAction`을 실행한다. 내장 확장은 `src/java/startup.js`에서 시작 공급자를 등록한다. 엔진이 아직 뜨지 않았다면 `src/java/index.js`의 `startNow`가 JDT LS를 시작하고 `ServiceReady`를 기다린다. JDT 정의 공급자는 같은 파일의 `provideDefinition` 미들웨어를 통과한 후 결과를 Code OSS의 `DefinitionAction`에 반환한다. 이동 대상 편집기 열기는 Code OSS 기본 명령이 맡는다. 이 연결은 코드 경로이며, 사용자 설치본에서 마우스 이벤트가 각 단계를 통과했다는 뜻은 아니다.

## 잠금 해제 후 비교

[`test/java-ctrl-click-installed.cjs`](../test/java-ctrl-click-installed.cjs)는 격리 프로필의 유효 modifier, Java 준비 상태, `vscode.executeDefinitionProvider` 결과, Ctrl+호버 링크, 실제 Ctrl+클릭의 이동과 정의 단계 로그를 분리해 기록한다. 기본 실행은 modifier 재정의 없이 수행한다. `RB_CTRL_CLICK_MULTI_CURSOR_MODIFIER=ctrlCmd`를 지정하면 두 설치본에 동일한 재정의를 적용해 0.59의 알려진 조건부 실패와 0.76의 보정을 비교할 수 있다. 0.59와 0.76 각각에서 기본/재정의 두 조건을 검사해야 한다. 설치본 실행은 Windows 잠금 해제 후 수행한다.

```powershell
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\Rocketbrain.exe' 'D:\Rocketbrain-CodeOSS\artifacts\ctrl-click-0590'
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0760-candidate\Rocketbrain.exe' 'D:\Rocketbrain-CodeOSS\artifacts\ctrl-click-0760'
$env:RB_CTRL_CLICK_MULTI_CURSOR_MODIFIER='ctrlCmd'
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\Rocketbrain.exe' 'D:\Rocketbrain-CodeOSS\artifacts\ctrl-click-0590-ctrlcmd'
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0760-candidate\Rocketbrain.exe' 'D:\Rocketbrain-CodeOSS\artifacts\ctrl-click-0760-ctrlcmd'
Remove-Item Env:RB_CTRL_CLICK_MULTI_CURSOR_MODIFIER
```

그다음 사용자가 실패를 겪은 **동일한 프로젝트와 프로필**에서 등록본과 최신 후보의 활성 언어·작업공간 신뢰·Java 모드·유효 modifier·정의 공급자 결과·Ctrl+호버·Ctrl+클릭을 순서대로 확인해야 한다. 격리 프로필의 성공은 사용자 프로필의 실패를 해소하지 않는다. 현재 사용자 프로필의 최근 Java 로그에는 정의 요청 단계가 없지만, 해당 세션에서 클릭이 있었는지도 확인되지 않았다. 원인과 설치본 수용 여부는 미확정이다.
