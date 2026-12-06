# Java Ctrl+클릭 경로 소스 감사 (0.126)

2026-12-06. Windows 잠금 해제 완료 통지가 오지 않아 원본 IntelliJ나 Rocketbrain 창에 입력을 보내지 않았다. 이 기록은 설치 파일, 설정 파일, 소스, 테스트의 **헤드리스 감사**만 다룬다.

## 확인한 경로

1. Windows 등록 정보와 `resources/app/product.json`의 Desktop 버전은 `0.59.0`, 내장 확장은 `0.210.0`이다. 등록 경로는 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`다. 등록본 Workbench에는 Java 전용 Ctrl+클릭 제스처 패턴이 없다. 0.59 Workbench 파일 시각은 2026-12-04 05:11 KST이며 Java 제스처 보정 커밋 `7ed7ade0`은 같은 날 10:49 KST, 언어 변경 재설정 `c0e232b7`은 11:16 KST다. 이 차이는 **등록 앱에 최신 수정이 전달되지 않았다**는 증거다. 등록 프로필의 `settings.json`에는 `editor.multiCursorModifier`가 명시돼 있지 않으므로, 이 차이 하나만으로 사용자의 모든 클릭 실패 원인을 확정할 수는 없다.
2. 0.126 소스에서는 `desktop/patch-workbench.cjs`가 고정 Code OSS의 Java 링크 제스처를 Windows Ctrl+클릭으로 정하고, 모델·언어·멀티커서 설정 변경 때 다시 계산한다. `src/java/index.js`는 Java 정의 시작 제공자를 다른 도구보다 먼저 등록한다. 준비된 JDT 제공자는 `textDocument/definition` 미들웨어에서 프로젝트 인덱싱 완료를 기다리고 요청 결과를 반환한다. Java 외 언어의 제스처는 기존 편집기 설정을 따른다.
3. `src/java/startup.js`는 Java 모드, 작업 공간 신뢰, 엔진 설정과 시작 상태에 따라 요청을 막거나 시작한다. 등록본의 실제 실패 파일·모드·신뢰·JDT 상태가 기록되지 않았으므로 어느 관문에서 막혔는지는 현재 알 수 없다. 원본 제품과 등록 앱의 동일 입력을 관찰하지 않았고, 0.126 설치 후보에서도 Ctrl 호버·클릭을 아직 검증하지 않았다.

제스처, 준비된 JDT 제공자, Java 시작, 위치별 정의 요청에 걸친 관련 단위 테스트 27개가 통과했다. 이 테스트는 설치본의 포인터 입력 도달 여부를 증명하지 않는다.

## 잠금 해제 뒤 필요한 분리 진단

[동일 입력 계획](ui-paired-next-input-plan-126.md)과 [분리 진단 절차](java-ctrl-click-diagnostic-125.md)를 따라 등록 0.59.0의 실제 실패 창을 먼저 확인한다. 활성 Java 편집기·유효 멀티커서 수정키·작업 공간 신뢰·Java 상태를 기록하고, 같은 메서드의 Ctrl 호버, Ctrl+클릭, Ctrl+B, 직접 정의 제공자 요청을 각각 분리한다. 이후 원본 IntelliJ와 격리 0.126 설치 후보에서 같은 파일·입력을 비교한다. 제공자 결과는 있는데 클릭만 실패하면 포인터 제스처를, 제공자도 비어 있으면 JDT/프로젝트 모델을 조사한다.
