# Java Ctrl+클릭: 0.150 소스와 설치본 읽기 전용 대조

2026-12-06. Windows 잠금 해제 완료 통보 전이라 IntelliJ IDEA, 등록 Rocketbrain, 격리 Rocketbrain에 화면 입력을 보내지 않았다. 이 조사는 `scripts/audit-java-definition-package.cjs`로 설치 파일을 읽고 현재 소스의 단위 시험을 실행했다. 사용자가 보고한 **모든 Ctrl+클릭 무반응**은 아직 설치본에서 재현하거나 해결 판정하지 않았다.

## 실제 대조 결과

| 관문 | 등록 설치본 | 격리 설치 후보 | 현재 0.150 소스 |
| --- | --- | --- | --- |
| 패키지 | Desktop `0.59.0`, 내장 확장 `0.210.0` | Desktop `0.148.0`, 내장 확장 `0.298.0` | `codex/source-150-integrate` 기준; 현재 브랜치의 확장 소스 |
| 활성화 선언 | `onStartupFinished`, `onLanguage:java`, 확장 진입 파일 존재 | 동일 | `src/extension.js`가 Java 등록을 핵심 Workbench 시작 단계에서 호출 |
| Windows Java 링크 제스처 | 컴파일된 Java Ctrl+클릭 보정 조건 **0곳** | 같은 조건 **4곳**, 단계 추적 훅 **12곳** | `desktop/patch-workbench.cjs`가 고정 Code OSS 입력 처리에 보정·단계 추적을 적용 |
| 정의 결과 안내 | Java의 빈 정의 결과 메시지 조건 1곳 | 동일 1곳 | `src/java/startup.js`가 `file:java`, `jdt:java` 정의 제공자를 등록하고 JDT 준비 뒤 요청을 전달 |
| 실제 클릭·선언 이동 | 미실행 | 미실행 | 제스처·등록·준비·JDT 연결 소스 시험 **31/31 통과** |

정적 번들 SHA-256: 등록본 `b95bacd1de9380ae8ee8af9d290075d289ad3c8ec9796f908fff4e74aec76b0b`, 격리 후보 `60c986b81338db2880bb74ae67b6c6a7f230ade67fecc209e8f5bdecf667a83c`. 현재 Windows 등록 정보는 0.59.0을 가리키며, 이 확인 때 실행 중인 `Rocketbrain.exe` 프로세스는 없었다. 0.149.0은 설치 후보 파일만 만들어졌으므로 설치본 관찰로 세지 않는다.

등록본의 제스처 코드 차이는 확정됐지만, 사용자가 어느 실행 파일에서 어떤 Java 편집기를 클릭했는지와 유효 `editor.multiCursorModifier`를 모른다. 따라서 **그 차이만으로 모든 클릭 실패의 원인을 확정하지 않는다.** 현재 0.150 소스에서 새 결함은 재현되지 않았고, 정의 이동 코드는 추측으로 바꾸지 않았다.

## 반복 가능한 읽기 전용 검사

```powershell
node scripts/audit-java-definition-package.cjs <등록-설치-폴더> <격리-설치-폴더>
```

이 명령은 각 설치본의 `product.json`, 내장 확장 선언과 진입 파일, Workbench 번들의 고정 제스처·진단 패턴 및 해시만 출력한다. 앱을 시작하거나 사용자 프로필·프로젝트·비밀번호를 읽지 않는다. `javaCtrlGestureReads`가 0보다 크다는 것은 **코드 존재**를 뜻하며 실제 클릭 성공을 뜻하지 않는다.

잠금 해제 통보 뒤에는 [같은 창 입력 절차](java-ctrl-click-source-diagnosis-136.md#잠금-해제-통지-뒤-같은-창에서-확인할-순서)의 공개 Maven 호출 한 곳에서 원본 IDEA, 등록 0.59.0, 최신 격리 후보를 분리해 확인한다. 실행 파일·PID·활성 Java 파일·작업공간 신뢰·Java 모드·엔진 상태를 먼저 고정하고, Ctrl 호버 링크 → Ctrl 클릭 대상 탭 → Ctrl+B 직접 이동 → 뒤로 가기 순서로 기록한다. Rocketbrain에서는 `rocketbrain.java.navigationDiagnostics`의 단계와 `vscode.executeDefinitionProvider`의 대상 URI를 함께 본다. 단계가 없는 클릭, 제공자 무응답, JDT 빈 결과, 반환 URI 열기 실패는 서로 다른 결함으로 분리한다. 원본과 현재 설치본의 같은 입력·같은 결과가 관찰되기 전에는 `P0-SCREEN-046`을 완료로 세지 않는다.
