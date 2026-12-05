# Java Ctrl+클릭 전체 실패: 소스·설치본 대조 (2026-12-05)

## 현재 확인한 사실

- Windows HKCU 제거 등록은 Rocketbrain Desktop `0.59.0`을 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`로 가리킨다. 내장 확장은 `0.210.0`이다. 사용자가 어느 창에서 실패를 경험했는지는 이 등록만으로 알 수 없다.
- 그 설치본의 Code OSS 링크 제스처는 편집기의 `editor.multiCursorModifier` 값을 그대로 사용한다. Java 언어에서 Ctrl+클릭을 고정하는 패치는 없다. `0.103.0` 격리 설치본의 Workbench에는 Java 언어일 때 Windows의 Ctrl+클릭을 선택하는 조건식이 실제로 들어 있다.
- 현재 소스는 `onLanguage:java`와 `onStartupFinished`로 확장을 활성화하고 `src/java/index.js`에서 Java 정의 제공자를 등록한다. JDT LS `ServiceReady`까지 기다리는 경로와 실패 상태 출력도 있다. Code OSS 링크 제스처, 등록 순서, JDT 제공자 전달을 다루는 소스 테스트 26건이 통과했다.
- 등록본의 2026-12-01~02 Java 출력 로그 11개 중 10개는 `stopped` 한 줄만 있으며, 하나는 `running`과 `ServiceReady`를 기록했다. 이 로그 묶음에는 정의 요청 단계가 없다. 클릭이 실제로 시도된 창·시간과 일치하는지는 아직 확인되지 않았다.
- 원본 IDEA에서 별도의 Maven 표본 메서드의 Ctrl+hover, Ctrl+클릭 이동, Ctrl+Alt+Left 복귀를 관찰한 기록은 `docs/idea-ctrl-click-observation-20261202.md`에 있다. 이 표본은 Rocketbrain 설치본과 같은 입력을 맞춘 검사가 아니다.

## 판단

등록 설치본과 최신 격리 후보의 입력 코드가 다르다. 이것은 오래된 등록 설치본에서 Java 전용 제스처가 빠졌다는 **확인된 배포 차이**다. 사용자에게 보고된 모든 Java 클릭 실패의 원인으로 단정할 근거는 없다. 현재 소스에서 재현된 추가 결함도 확인되지 않았다. 따라서 재현 없이 정의 제공자나 JDT 대기 조건을 바꾸지 않는다.

## 잠금 해제 후 필요한 설치본 검사

1. 등록 `0.59.0`과 격리 최신 후보의 실제 실행 파일·내장 확장 버전을 각 창에서 확인한다.
2. 같은 로컬 Java 메서드 호출을 열고 Java 엔진 상태·JDT `ServiceReady`·프로젝트 신뢰·편집기 언어를 확인한다.
3. 두 창에서 같은 좌표에 Ctrl+hover, Ctrl+클릭, Ctrl+B, Ctrl+Alt+Left를 입력하고 미리보기·탭·선언 위치·복귀를 각각 기록한다.
4. 입력 후 `definition request`가 없으면 호스트 제스처와 오버레이를, 요청은 있으나 `unavailable`이면 모드·신뢰·설정을, JDT 요청 후 `jdt-empty`면 프로젝트 모델과 소스 루트를 조사한다.
5. 동일 표본이 통과하기 전까지 설치본 Ctrl+클릭을 완료로 표시하지 않는다.
