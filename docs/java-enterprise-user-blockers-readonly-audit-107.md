# Java Ctrl+클릭·Enterprise 가져오기 읽기 전용 재조사

2026-12-05. 원본 IntelliJ IDEA와 Rocketbrain에 입력을 보내지 않았다. 아래는 설치 파일·사용자 설정의 존재 여부·기존 로그·현재 소스만으로 확인한 사실이다. 사용자가 보고한 실패의 원인은 아직 확정하지 않았다.

## Java Ctrl+클릭

| 확인 | 근거와 결과 | 판단 범위 |
| --- | --- | --- |
| 등록 앱 | Windows HKCU 제거 등록은 Desktop **0.59.0**의 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`를 가리킨다. 내장 확장은 **0.210.0**이다. | 사용자가 실패를 경험한 창의 실행 파일은 기록되지 않았다. |
| 최신 격리 후보 | Desktop **0.106.0**의 `D:\Rocketbrain-CodeOSS\qa-install-01060r2-source`에 내장 확장 **0.257.0**이 있다. | 격리 설치의 입력 수락은 아직 없다. |
| 제스처 바이트 | 등록본의 Workbench에는 Java 전용 Windows Ctrl+클릭 조건식이 없다. 최신 격리본에는 `getLanguageId()==="java"&&!vt?"altKey"` 조건식이 있다. [패치 소스](../desktop/patch-workbench.cjs)는 Java에서 `editor.multiCursorModifier`에 따른 Ctrl/Alt 교환을 피한다. | **확인된 배포 차이**다. 등록본에서 특정 유효 설정이면 클릭이 다른 제스처로 바뀔 가능성이 있지만 사용자 실패의 원인이라는 증거는 아니다. |
| 사용자 전역 설정 | `%APPDATA%\Rocketbrain\User\settings.json`에 JDK와 JDT 경로가 설정돼 있고 두 경로가 존재한다. 전역 `editor.multiCursorModifier` 재정의는 없다. | 실패 창의 작업공간 설정·유효값·신뢰·활성 파일 언어는 알 수 없다. 경로가 존재해도 엔진 준비를 뜻하지 않는다. |
| 최근 로그 | `%APPDATA%\Rocketbrain\logs`의 마지막 세션은 **12월 2일 23:55**다. Java 출력 로그 11개 중 10개는 `stopped`만, 1개는 `running`과 `ServiceReady`를 포함한다. 11개 모두 정의 요청·JDT 정의 요청·결과 표식은 **0**이다. 최근 extension host 로그에는 Rocketbrain 활성화 시도가 있으나 실패 표식은 없다. | 해당 세션에 사용자의 클릭이 있었는지 알 수 없어 입력 경로와 언어 엔진 경로를 구별할 수 없다. |

현재 소스는 [`onLanguage:java`](../package.json)로 확장을 활성화하고 [`registerJavaDefinitionStartup`](../src/java/startup.js)을 [`src/java/index.js`](../src/java/index.js)에서 등록한다. 정의 요청은 엔진 시작·`ServiceReady` 대기·JDT 제공자 전달을 거친다. 이 연결은 소스 경로이며 등록 설치본의 마우스 입력 성공을 뜻하지 않는다. 12월 1일의 별도 구형 `qa-install`(확장 0.180.25) 로그에는 Oracle probe 등록에 따른 활성화 실패가 1건 있지만, 등록 0.59.0이나 최신 후보의 실패로 옮겨 적지 않는다.

로그 귀속 주의: 위 12월 1~2일 원시 로그만으로 당시 실행 파일·내장 확장 버전을 확인할 수 없다. 과거 조사에서는 0.33.0/0.187.0 세션으로 분류했지만 이번 원시 로그 읽기에서 이를 독립 재증명하지 못했다. 사용자 클릭 시도도 기록되지 않았다. 따라서 정의 요청 표식 0건을 현재 등록 0.59.0의 Ctrl+클릭 결과로 해석하지 않는다.

## GitHub Enterprise 가져오기

현재 소스의 Clone 창은 GitHub Enterprise 계정의 Server·Token·Log In·저장소 선택 경로와 별도 Repository URL 경로를 제공한다. [`clone-vscode.js`](../src/git/clone-vscode.js)는 계정 인증·저장소 조회·Git 복제와 Java 프로젝트 열기를 구분하고, [`clone-core.js`](../src/git/clone-core.js)는 최종 폴더 게시 실패를 별도 분류한다. 내부 GitHub CLI 인증 함수도 있지만, 원본 관찰을 반영한 Enterprise 계정 창은 그 버튼을 제공하지 않는다. 따라서 미관찰 버튼을 추가하지 않았다.

권한 있는 Enterprise 작업 사본으로 수행한 [기존 백엔드 실연결](enterprise-ghe-live-backend-102.md)은 얕은 복제와 JDT의 메서드 선언 1건을 확인했고, 일부 Gradle 모델은 검토 필요로 남겼다. 이번 읽기 전용 검사에서는 사용자 앱 로그에 Enterprise Clone·SSO·import 실패를 특정하는 기록이 없었다. 사용자 Clone 창의 실패 단계, 원본 IDEA와의 차이, 가져온 프로젝트의 전체 모델은 **미확정**이다. 비밀값과 비공개 원격·프로젝트 이름은 이 원장에 기록하지 않는다.

## 잠금 해제 후 같은 입력 검사

1. 원본 IDEA, 등록 0.59.0, 최신 격리 0.106.0의 실행 파일·확장 버전을 각 창에서 확인한다. 동일한 로컬 Java 파일의 같은 메서드 호출을 열고 활성 언어·URI·작업공간 신뢰·유효 `editor.multiCursorModifier`·JDK/JDT 상태·프로젝트 모델을 기록한다. 격리 후보의 JDK/JDT·신뢰 조건을 등록본과 맞춘다.
2. 세 창에서 같은 호출에 Ctrl을 누른 호버와 Ctrl+클릭을 **별개로** 입력하고 링크 표시·대상 선언·탭·뒤로 이동을 기록한다. Rocketbrain에서는 F12/Ctrl+B와 정의 공급자 결과, Java 출력의 `request → provider-ready → jdt-request → jdt-result`도 대조한다. 요청이 없으면 제스처·편집기 입력을, 요청 뒤 결과가 없으면 엔진·모델을 조사한다.
3. Enterprise에서는 같은 권한의 계정/URL·복제 옵션으로 원본과 Rocketbrain의 Clone 화면, 계정 연결, 저장소 조회, 복제·폴더 게시, Trust, Java 가져오기와 첫 정의 이동을 순서대로 대조한다. 자격 증명과 원시 서버 응답은 수락 기록에 넣지 않는다.
4. 각 단계의 원본·등록본·격리본 입력과 결과가 확보될 때까지 Ctrl+클릭과 Enterprise 가져오기를 설치본 수락으로 올리지 않는다.
