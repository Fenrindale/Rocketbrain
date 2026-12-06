# Clone Safe Mode 이후 Java 가져오기 연결 (0.116 소스 검토)

## 근거와 범위

- 원본 UI의 신뢰 대화창과 버튼 순서는 `idea-import-trust-dialog-observation-20261203.md`에 기록됐다. 당시 버튼을 누르지 않았으므로 안전 모드 이후의 실제 원본 화면은 관찰 범위 밖이다.
- [IntelliJ IDEA 프로젝트 보안](https://www.jetbrains.com/help/idea/2026.3/project-security.html)은 신뢰 전 안전 모드에서 빌드 스크립트 실행과 프로젝트 가져오기를 제한하고, 이후 프로젝트를 신뢰할 수 있는 흐름을 설명한다.
- [IntelliJ IDEA Git 저장소 설정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html)은 Clone 후 프로젝트 열기와 신뢰 결정을 구분한다.
- 비공개 저장소 자격증명이나 사내 프로젝트 원문은 읽거나 출력하지 않았다. 설치본 입력과 새로운 원격 Clone은 하지 않았다.

## 발견한 연결 결함

Clone 화면에서 `Preview in Safe Mode`를 선택하면 `rocketbrain.openClonedProject`가 `vscode.openFolder`를 직접 호출했다. Java 가져오기 경로가 실행되지 않아 선택한 Maven/Gradle 모델과 검토 지문이 저장되지 않았다. 일반 Java Open의 안전 모드 경로도 폴더만 열었다. 나중에 작업 영역을 신뢰해도 `onDidGrantWorkspaceTrust`가 재개할 가져오기 기록을 찾지 못했다.

## 변경한 동작

Clone 안전 모드도 Java Open을 통해 검토한 모델을 작업 영역별 대기 기록에 저장한다. 폴더 미리보기는 Java 엔진과 빌드 동기화를 시작하지 않는다. 열기 취소 또는 실패 시 새 대기 기록을 되돌린다. 이후 신뢰 이벤트가 발생하면 선택한 빌드 파일과 검토 지문을 다시 확인하고 Maven/Gradle 설정 및 가져오기 검토를 표시한 뒤 Java 동기화를 요청한다. 모델이 바뀌면 기존 기록을 그대로 실행하지 않고 재검토 상태로 둔다.

## 검증

- 수정 전에 Maven/Gradle 안전 모드 회귀 시험은 대기 기록 0건으로 실패했고 Clone 안전 모드 전달 시험은 Java Open 호출 부재로 실패했다.
- 수정 뒤 가져오기·Clone 관련 시험 157건과 확장 빌드가 통과했다. 새 시험은 폴더 열기 취소 시 기록 복원, 신뢰 전 Java 동기화 0건, 신뢰 이벤트 후 1건, 기록 제거, Clone 명령 전달을 확인한다.
- 기존 Enterprise 작업 사본을 재사용한 통합 시험은 검토 모듈 15개와 Java 소스 루트 15/16개만 관측된 상태가 계속 대기함을 확인했다. 이 시험의 JDT 응답은 모의 값이며 실제 언어 서버를 실행한 검증은 아니다. 작업 사본에는 변경을 남기지 않았다.
- `IMP-009`와 `IMP-022`는 소스에서 이 연결만 개선됐으므로 여전히 `source-partial`이다. 원본 버튼 클릭 이후와 Rocketbrain 설치본의 동일 입력 비교는 아직 관찰되지 않았다.
