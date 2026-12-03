# Enterprise 가져오기 경로의 실제 서비스 검사

2026-12-03. 0.46 소스 후보에서 기존의 비공개 대형 Java 시험 체크아웃을 재사용했다. 새 복제나 원본 IDE·Rocketbrain 설치본의 화면 입력은 하지 않았다. 자격 증명, 서버 주소, 계정, 저장소 이름, 원격 응답, 원시 로그와 소스 내용은 공개 기록에 포함하지 않았다.

- Windows Git Credential Manager를 비대화형으로 사용해 기존 원격의 `HEAD`를 읽었다. `GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`와 비대화형 askpass를 적용했고, Git 명령은 종료 코드 0과 `HEAD` 존재만 기록했다.
- 같은 자격을 메모리에서만 Rocketbrain의 `cloneAuthenticate`에 전달했다. `rememberToken=false`인 계정 연결이 성공했고, 저장소 전체 이름의 정확 검색과 이름 검색이 모두 실제 기업용 GitHub API에서 기존 체크아웃과 일치하는 저장소를 반환했다. 자격은 SecretStorage나 공개 파일에 저장하지 않았다.
- 기존 체크아웃의 `reviewProjectSelection`은 Gradle을 포함한 모델 후보 2개를 확인했다. 이는 프로젝트 선택 단계의 결과다. 별도의 과거 [JDT 엔진 검사](enterprise-large-jdt-validation-20261203.md)는 현재 실행의 UI 입력 증거로 세지 않는다.

승인된 `env.txt`에는 이 호스트에 대응하는 계정 토큰이 없어 실제 검사는 기존 Git 자격을 사용했다. 이번 결과는 직접 URL의 비대화형 Git 인증, 계정 API 인증·검색, 기존 프로젝트의 모델 감지가 각자 작동함을 보여 준다. 실제 Clone 진행, Open·Trust·모델 선택, 처음부터 끝까지의 Java 분석, Ctrl+클릭과 원본 IntelliJ의 같은 조건 화면 비교는 아직 수행하지 않았다. 사용자 환경에서 보고한 가져오기 실패 원인도 확정되지 않았다. 실제 검색 결과가 목록의 2,000개 상한 밖에 있었는지는 확인하지 않았다.
