# Java Ctrl+클릭: 등록 0.59와 0.151 소스 재대조

2026-12-06. Windows 잠금 해제 완료 통보 전의 읽기 전용 조사다. IntelliJ IDEA와 Rocketbrain 창을 실행하거나 조작하지 않았다. 사용자가 보고한 **모든 메서드 Ctrl+클릭 무반응**은 설치본에서 재현·해결 판정하지 않았다.

| 관문 | 확인한 결과 |
| --- | --- |
| 등록 설치 파일 | `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`는 Desktop `0.59.0`, 내장 확장 `0.210.0`이다. 확장 진입 파일과 `onStartupFinished`, `onLanguage:java` 선언은 존재한다. Workbench SHA-256은 `b95bacd1de9380ae8ee8af9d290075d289ad3c8ec9796f908fff4e74aec76b0b`다. |
| 등록본 제스처 | 번들에 Windows Java 전용 Ctrl 링크 보정 조건은 **0곳**, Java 탐색 단계 추적 훅은 **0곳**이다. 해당 Code OSS 제스처는 유효 `editor.multiCursorModifier`를 사용한다. 값이 `ctrlCmd`인 작업공간에서는 정의 링크가 Alt+클릭으로 옮겨갈 수 있다. 실패 당시의 유효 값은 확인하지 못했다. |
| 격리 0.147 파일 | Desktop `0.147.0`, 확장 `0.297.0` 번들에는 Java 보정 조건 **4곳**, 단계 추적 훅 **12곳**이 있다. 이는 파일에 코드가 있다는 확인이며 실제 마우스 입력 결과는 아니다. |
| 현재 0.151 소스 | `patchJavaDefinitionGesture`가 Java 모델의 Windows 링크 입력을 Ctrl로 유지하고 모델·언어 변경 시 갱신한다. `registerJavaDefinitionStartup`은 `file:java`와 `jdt:java` 정의 공급자를 등록하며, 준비가 필요한 요청은 JDT 신호를 기다린다. 제스처·등록·JDT 준비·취소·입력 환경 집중 시험은 **34/34 통과**했다. 이 시험은 설치 창을 누르지 않는다. |

설치 파일 정적 점검은 `node scripts/audit-java-definition-package.cjs D:\Rocketbrain-CodeOSS\qa-install-0590-candidate D:\Rocketbrain-CodeOSS\qa-install-01470-integration-r2`로 반복할 수 있다. 0.151 소스 시험은 `node --test test/java-startup.test.js test/java-definition-ready-lsp.test.js test/java-definition-registration-order.test.js test/java-definition-gesture.test.js test/desktop-java-definition-gesture.test.js test/java-definition-position.test.js test/java-ctrl-click-monitor.test.js test/java-ctrl-click-probe-env.test.js`다. 이번 소스 조사에서 새로운 재현 가능한 코드 결함은 찾지 못했으므로 Java 탐색 코드는 변경하지 않았다.

다음 입력 검사는 **실패를 겪은 그 창**의 실행 파일·PID·사용자 프로필을 먼저 확인해야 한다. 같은 Java 호출에서 활성 문서의 언어 ID와 URI 종류, Java/Database 모드, 작업공간 신뢰, 유효 `editor.multiCursorModifier`, Java 엔진과 프로젝트 가져오기 상태를 기록한다. 그 후 Ctrl 호버의 링크·미리보기, Ctrl+클릭의 목적지 탭, Ctrl+B의 목적지, 뒤로 가기를 순서대로 확인한다. 직접 `vscode.executeDefinitionProvider` 조회는 마우스 단계를 끝낸 뒤 별도로 수행해 로그를 섞지 않는다. 정의 결과가 있는데 클릭만 실패하면 입력·제스처·팝업 경로를, 정의 결과가 비면 엔진·JDT·프로젝트 모델 경로를 좁힐 수 있다. 등록 0.59에는 단계 추적 훅이 없으므로 그 파일에서 단계 기록이 없다는 사실만으로 클릭 미전달을 판정할 수 없다. 최신 격리 후보와 원본 IDEA의 같은 입력 결과도 별도 기록해야 한다.
