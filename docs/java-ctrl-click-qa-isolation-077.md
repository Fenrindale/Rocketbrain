# Java 정의 진단과 격리 설치 경계

2026-12-04. Java 정의 요청이 확장 공급자에 도달했으나 준비 조건에서 거절될 때 `disposed`, `container-owned`, `java-mode-inactive`, `workspace-untrusted`, `java-disabled`, `engine-unconfigured` 중 하나를 Java Output에 기록한다. 파일 경로, 심벌, 토큰, SQL은 기록하지 않는다. 이 로그가 없다는 사실만으로 마우스 입력이 도달하지 않았다고 판정하지 않는다.

`scripts/install-desktop-qa.ps1`은 격리 설치 전후의 시작 메뉴 바로가기와 HKCU 제거 등록을 비교한다. Desktop 0.76.0 설치 파일을 새로운 `qa-install-0760-isolation-077` 폴더에 설치해 격리 표식·실행 파일·내장 확장 0.227.0을 확인했다. 설치 전후 시작 메뉴는 기존 0.59.0을 가리키고 제거 등록도 0.59.0으로 유지됐다.

Java 시작·정의 공급자 집중 시험은 23/23 통과했다. 사용자 작업공간의 모든 Ctrl+클릭 실패 원인과 설치본에서 실제 Ctrl+호버·클릭 결과는 잠금 해제 후 같은 파일로 확인해야 한다. [이전 소스 조사](java-ctrl-click-source-audit-20261204.md)

## 정적 재확인과 입력 진단 순서

현재 시작 메뉴 바로가기의 `TargetPath`를 다시 읽으면 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\Rocketbrain.exe`이며, 그 설치본의 Desktop/확장 버전은 **0.59.0/0.210.0**이다. 격리 0.76 설치본에는 Java Ctrl+클릭 제스처와 결과 없음 메시지 패치가 실제 Workbench 번들에 있다. 내장 Java 확장은 `.java` 언어를 등록한다. 이 사실은 사용자가 어느 실행 파일에서 실패했는지 증명하지 않는다.

잠금 해제 후 같은 프로젝트·파일·메서드 위치에서 다음 순서로 원인을 분기한다.

1. 프로세스 실행 경로와 내장 확장 버전을 기록한다. 0.59였다면 먼저 최신 격리 후보에서 같은 클릭을 재현한다.
2. 문서의 실제 언어 ID, 작업공간 신뢰, Java 모드, Java Output의 `definition request` 유무를 확인한다. 요청이 없다면 입력 제스처 또는 확장 활성화부터 조사한다.
3. `definition unavailable`의 사유가 있으면 모드·신뢰·설정·엔진 구성을 해당 사유별로 고친다. `startup-incomplete` 또는 `jdt-request-abandoned`는 JDT 준비·프로젝트 가져오기와 취소 시점을 대조한다.
4. `vscode.executeDefinitionProvider`가 대상을 돌려주는데 Ctrl+클릭만 실패하면 제스처·호버·이동 액션을 분리한다. 정의 요청 자체가 비어 있으면 JDT 프로젝트 모델과 원본 소스의 심벌 위치를 조사한다.

이 단계는 아직 실제 설치본의 마우스 입력으로 실행되지 않았고, 사용자 환경의 원인도 확정되지 않았다.
