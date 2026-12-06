# 대형 GitHub Enterprise 프로젝트 헤드리스 검사 (0.134)

2026-12-06. 기존 비공개 fixture 두 개는 추적 상태가 깨끗한 Java·Gradle Git 사본이었다. 원격은 GitHub Enterprise Cloud 유형이고 URL에 자격 값이 포함되지 않았다. 기존 GitHub CLI 로그인과 비대화형 Git 원격 읽기가 성공했다. `D:\Workspace\SAST\env.txt`는 존재 여부만 확인했고 내용은 읽지 않았다. 원격 호스트·저장소명·URL·토큰·비공개 소스와 원시 시험 출력은 기록하지 않았다.

`test/enterprise-live-clone-headless.manual.integration.test.js`를 기존 사본의 경로와 비공개 fixture 루트를 환경 변수로 전달해 명시 실행했다. 일반 시험 실행에서는 건너뛴다. Rocketbrain의 `runGitClone`이 현재 원격 HEAD를 깊이 1, 하위 모듈 없이 임시 폴더로 복제했다. 기본 Git 자격 증명 경로를 비대화형으로 사용했고, Clone 결과의 HEAD는 원격 HEAD와 일치했다. 새 복제본의 추적 Java 파일은 **5,015개**, 정적 검토된 Gradle 모듈은 **15개**였다.

같은 새 복제본에서 세 검사를 이어 수행했다.

| 검사 | 결과 | 판정 범위 |
| --- | --- | --- |
| Clone → Java 가져오기 재개 | 1/1 통과 | 실제 Git 복제와 Java continuation 소스 경로. JDT 프로젝트 응답은 모의 값. |
| 실제 JDT 소스 색인·정의 | 1/1 통과 | 검토한 소스 루트를 별도 그림자 작업공간에 색인하고 Java 메서드 선언 응답을 확인. Gradle 빌드 가져오기는 이 단계에서 꺼짐. |
| 실제 JDT Gradle 모델 | 1/1 통과 | 복제본을 별도 임시 작업공간에 복사해 JDT Gradle 프로젝트 **15개**, 소스 루트 **44개**, 메서드 선언 응답 **1개**를 관찰. |

초기 중첩 시험 드라이버는 Node 시험 컨텍스트를 자식 프로세스에 상속해 종료 코드만으로 실행과 건너뜀을 구분하지 못했다. 그 판정은 폐기했다. 최종 검사는 `NODE_TEST_*` 컨텍스트를 제거하고 각 자식 시험의 **pass 1·skipped 0**을 요구했다. Clone은 90초, 실제 Gradle 자식 시험은 5분, 전체 수동 시험은 7분으로 제한했다.

기존 사본의 Git 상태는 검사 전후 깨끗했고 일회용 Clone, JDT 설정 파일, 사본 경로 포인터의 잔여물은 각각 0개였다. 이 결과는 현재 원격 HEAD의 **복제·헤드리스 JDT 모델 인식 근거**다. 원본 IntelliJ와 Rocketbrain 설치본의 화면·인증 팝업·Ctrl+클릭을 같은 입력으로 검증하지 않았으므로 [Enterprise 수락 계약](enterprise-clone-import-acceptance-132.json)의 설치본 완료 판정은 바꾸지 않는다. Windows 잠금 해제 완료 통지 전 GUI 입력은 하지 않았다.
