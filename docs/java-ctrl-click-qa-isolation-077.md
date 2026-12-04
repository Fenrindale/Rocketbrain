# Java 정의 진단과 격리 설치 경계

2026-12-04. Java 정의 요청이 확장 공급자에 도달했으나 준비 조건에서 거절될 때 `disposed`, `container-owned`, `java-mode-inactive`, `workspace-untrusted`, `java-disabled`, `engine-unconfigured` 중 하나를 Java Output에 기록한다. 파일 경로, 심벌, 토큰, SQL은 기록하지 않는다. 이 로그가 없다는 사실만으로 마우스 입력이 도달하지 않았다고 판정하지 않는다.

`scripts/install-desktop-qa.ps1`은 격리 설치 전후의 시작 메뉴 바로가기와 HKCU 제거 등록을 비교한다. Desktop 0.76.0 설치 파일을 새로운 `qa-install-0760-isolation-077` 폴더에 설치해 격리 표식·실행 파일·내장 확장 0.227.0을 확인했다. 설치 전후 시작 메뉴는 기존 0.59.0을 가리키고 제거 등록도 0.59.0으로 유지됐다.

Java 시작·정의 공급자 집중 시험은 23/23 통과했다. 사용자 작업공간의 모든 Ctrl+클릭 실패 원인과 설치본에서 실제 Ctrl+호버·클릭 결과는 잠금 해제 후 같은 파일로 확인해야 한다. [이전 소스 조사](java-ctrl-click-source-audit-20261204.md)
