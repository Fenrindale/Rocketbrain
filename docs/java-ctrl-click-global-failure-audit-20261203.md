# Java Ctrl+클릭 전역 실패 감사 (0.43 소스 기준)

이 문서는 0.43 통합 소스 `712c7068`, 0.42 후보2 격리 설치 기록과 현재 사용자 프로필의 기존 설정·로그를 읽어 작성했다. Windows 잠금 중 원본 IntelliJ나 Rocketbrain에 새 입력을 보내지 않았다. 사용자가 보고한 **모든 Java 메서드 클릭 실패**는 미해결이며, 아래의 제한된 성공 표본으로 반박하거나 완료 처리하지 않는다. 요구사항은 [`IDEA-015`](ui-reachability-audit.md)의 선언 이동과 실제 마우스 입력의 연결이다.

## 현재 연결과 실제 증거

| 단계 | 소스·기존 기록 | 판정 |
| --- | --- | --- |
| 확장 활성화 | [`package.json`](../package.json)의 `onStartupFinished`·`onLanguage:java`; [`src/extension.js`](../src/extension.js)는 Java 등록 후 작업공간 모드를 전달한다. | 등록 경로는 있다. 사용자의 현재 창에서 활성화됐는지는 미확정. |
| Java 서버 시작 | [`src/java/startup.js`](../src/java/startup.js)는 신뢰된 작업공간과 열린 Java 문서 또는 빌드/Java 파일을 확인한다. [`src/java/index.js`](../src/java/index.js)는 모드·설정·JDK/JDT 경로를 확인하고 서버를 시작한다. | 모드, 신뢰, 문서 언어, 설치 경로 중 어느 한 조건이 현재 창에서 막히는지 미확정. |
| 선언 공급자 | JDT LS의 선택자는 `file`/`java`이고, 별도 시작 공급자도 `file`/`java`에만 등록된다. JDT 공급자는 `ServiceReady`까지 최대 180초 기다리며 `definition request`, `provider-ready`, `jdt-request`, `jdt-result/empty/abandoned` 단계를 로그에 남긴다. | 다른 scheme·언어의 편집기에는 이 공급자가 적용되지 않는다. 시작 후 무반응처럼 보이는 구간이 있을 수 있다. |
| 제한된 설치본 성공 | [0.42 패키지 기록](desktop-0420-package-verification-20261203.md)의 후보2 격리 프로필·비공개 대형 프로젝트에서 같은 모듈, 같은 파일, 외부 라이브러리 호출 세 종류의 Ctrl+클릭·뒤로 가기를 확인했다. `16`개 Java 프로젝트와 `44`개 소스 루트가 모델에 있었다. | 다른 프로필·프로젝트·최종4 설치본·0.43 설치본의 성공 증거가 아니다. |
| 초기 지연 | 후보2의 비공개 원시 `Rocketbrain Java.log`에는 `ServiceReady` 14:15:03, 첫 `jdt-request` 14:15:04, 첫 `jdt-result` 14:17:26이 기록돼 있다. 첫 공급자 응답은 약 **142초** 뒤였다. | 대형 프로젝트 초기 요청의 실제 지연이다. 사용자의 전역 실패와 같은 원인인지는 미확정. |
| 사용자 프로필 | 현재 읽을 수 있는 전역 설정에는 Java JDK·JDT LS 경로와 `enabled=true`가 있다. `editor.multiCursorModifier` 전역 재정의는 없다. 해당 프로필의 12월 2일 이전 Java 출력은 서버 연결·`ServiceReady`까지만 보이며 정의 요청 단계는 없다. | 작업공간별 설정, 현재 창의 언어·모드·신뢰·마우스 입력은 확인하지 못했다. |

Code OSS의 마우스 패치 [`desktop/editor-input.cjs`](../desktop/editor-input.cjs)는 Windows Alt 조합에만 별도 경로를 둔다. 이 소스만으로 Ctrl+클릭을 항상 막는다는 근거는 없다. [`desktop/patch-workbench.cjs`](../desktop/patch-workbench.cjs)의 Java 정의 패치는 중복 호버 미리보기만 억제하고 링크 장식은 남긴다. 이 두 사실도 현재 사용자 창의 마우스 이벤트가 전달됐다는 증거는 아니다.

## 잠금 해제 후 한 창에서 재현할 검사

사용자가 어떤 클릭도 동작하지 않는다고 했으므로 특정 메서드 이름을 다시 요구하지 않는다. 실제 사용 중인 Rocketbrain 창과 같은 Java 프로젝트에서 우선 한 호출을 고른 뒤 다음 순서를 반복한다. 별도 격리 fixture도 한 번 사용해 프로필 문제와 소스 문제를 분리한다.

1. 설치 파일·내장 확장 버전, 활성 편집기의 scheme/언어, 작업공간 신뢰·모드, `editor.multiCursorModifier`, Java 상태(`stopped/starting/indexing/ready/error`), JDT 프로젝트·소스 루트 수를 기록한다. 프로젝트 내용·계정은 공개 기록에 넣지 않는다.
2. 해당 호출 위치의 `vscode.executeDefinitionProvider`, F12, Ctrl+B 결과를 기록한다. 공급자 결과가 없으면 Java 출력의 단계별 `definition` 줄과 JDT `ServiceReady`, 프로젝트 가져오기 실패를 맞춘다. **최초 요청의 경과시간**을 별도로 측정한다.
3. 같은 위치에서 Ctrl을 누른 동안 링크 밑줄·커서·요소 hit test·호버 팝업, 짧은 Ctrl+클릭과 600ms 호버 뒤 클릭, 이동 대상·뒤로 가기를 기록한다. 공급자 결과가 있는데 링크가 없으면 마우스 제스처/UI 경로, 링크와 결과가 있는데 이동하지 않으면 클릭 라우팅을 조사한다.
4. 원본 IntelliJ에서 같은 프로젝트·같은 호출의 클릭 전 상태, 호버, 이동 대상과 시간도 기록한다. 격리 테스트 한 건이 통과해도 사용 프로필의 실패가 재현되는 동안 `IDEA-015`를 완료로 판정하지 않는다.

[`test/java-ctrl-click-installed.cjs`](../test/java-ctrl-click-installed.cjs)는 modifier·정의 공급자·호버 링크·실제 클릭을 구분하고, [`test/java-enterprise-navigation-installed.cjs`](../test/java-enterprise-navigation-installed.cjs)는 대형 프로젝트 세 종류와 탐색 복귀를 검사한다. 두 스크립트 모두 격리 프로필 성공만으로 현재 사용자 프로필의 전역 실패를 해소하지 않는다. 다음 구현 결정은 위 단계 중 실제로 끊기는 곳을 확인한 뒤 내린다.
