# 대형 GitHub Enterprise 프로젝트 0.145 헤드리스 재검증

2026-12-06. 공개 저장소 밖의 깨끗한 GitHub Enterprise Cloud 사본과 저장된 비대화형 Git 인증을 사용했다. `D:\Workspace\SAST\env.txt`의 내용은 읽거나 출력하지 않았다. 서버·저장소 주소, 비공개 소스, 자격 값과 원시 로그는 이 기록에 포함하지 않는다.

`test/enterprise-live-clone-headless.manual.integration.test.js`를 0.145.0 소스에서 JDT 소스 색인과 전체 Gradle 모델 옵션을 켜고 실행했다. Rocketbrain `runGitClone`이 새 임시 폴더로 깊이 1·하위 모듈 없이 복제했고 원격 HEAD와 복제본 HEAD가 일치했다. 추적 Java 파일 **5,015개**, 검토된 Gradle 멤버 **15개**였다.

| 검사 | 결과 | 판정 범위 |
| --- | --- | --- |
| Clone → Java 가져오기 재개 | 통과 | 실제 원격 복제 후 continuation 소스 경로. 이 단계의 JDT 응답은 모의 값. |
| 실제 JDT 소스 색인·정의 | 통과 | 별도 모델에서 Java 선언 응답. 전체 Gradle 빌드와 구분. |
| 실제 JDT Gradle 모델 | 통과 | 프로젝트 **15개**, 소스 루트 **44개**, 메서드 정의 응답 **1건**. |

수동 시험은 **1/1 통과·건너뜀 0**, 289초 안에 끝났다. 시험 뒤 임시 복제 폴더 잔여물 **0개**, 관련 임시 설정·포인터 파일 **0개**를 확인했고 기존 두 Enterprise 사본의 Git 작업 상태는 모두 깨끗했다. 이 결과는 **0.145 소스의 실원격 복제·헤드리스 모델 인식** 범위다. 원본 IntelliJ와 Rocketbrain 설치본의 Enterprise 계정·Clone·Open·Trust·Ctrl+클릭을 같은 화면 입력으로 비교한 결과는 0건이다.
