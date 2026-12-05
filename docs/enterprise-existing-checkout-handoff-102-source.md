# Enterprise 기존 작업 사본의 Clone 후 열기 경계

2026-12-05. 비공개 GitHub Enterprise 프로젝트의 **이미 있는 작업 사본**을 사용했다. 복제나 서버 요청을 다시 실행하지 않았고, 작업 사본의 원격 주소·이름·소스·자격 정보는 기록하지 않았다. Craft Anything CLI 0.6.1 설치만 확인했다. Windows 잠금 해제 통보 전이므로 원본 IntelliJ와 Rocketbrain 화면에는 입력하지 않았다.

`test/enterprise-clone-import-existing-fixture.integration.test.js`는 기존 `.git` 작업 사본을 `openClonedProject`에 전달하고 Java `openProject`의 새 창 인계 기록을 확인한다. 다음 창에서는 실제 작업 사본에서 정적으로 검토한 Gradle 모델과 모듈을 사용하며, **JDT 응답은 모의 값**으로 넣는다. 한 모듈만 보고되면 `review-required`와 대기 기록을 유지하고, 정적으로 검토된 모듈이 모두 보고되면 읽기 재확인으로 기록을 해제한다. 이 동안 Gradle 설정 요청은 한 번이고 작업 사본의 Git 상태는 전후 동일했다.

| 확인 | 결과 |
| --- | --- |
| 기존 Enterprise 작업 사본의 Gradle 루트 모델 | 1개, 정적 검토 모듈 15개, 전체 선언 검토는 불완전 |
| Clone 후 Java Open과 새 창 인계 | `opening`, `requiresContinuation`, Clone 출처 기록 확인 |
| 일부 모듈만 나타난 JDT 모의 응답 | `review-required`, 대기 기록 유지 |
| 정적 검토 모듈 전체가 나타난 JDT 모의 응답 | `observed-after-timeout`, 부분 정적 검토 표기 유지, 설정 요청 반복 없음 |
| 실제 작업 사본 Git 상태 | 시험 전후 동일 |

관련 Clone·Java 가져오기 소스 시험 150개와 이번 선택 시험 1개가 통과했다. 이 결과는 실제 Enterprise 서버 인증·복제, Gradle 의존성·전체 모델 가져오기, 원본/설치본 화면 입력, 사용자에게 발생한 실패의 원인을 확인하지 않는다. 사용자의 실패는 여전히 재현되지 않았고 해결 여부도 판정할 수 없다.
