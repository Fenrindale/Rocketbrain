# Enterprise 저장소 접근 오류 구분: 소스 점검

GitHub Enterprise 계정 연결 뒤 저장소 목록이 비어 있거나 복제에 실패하는 경우를 계정 인증 실패와 별도로 분류했다. GitHub REST API가 `X-GitHub-SSO`의 `required` 또는 `partial-results`를 반환하면, Rocketbrain은 목록을 완전한 결과로 표시하지 않고 조직에서 토큰의 SSO 접근을 승인한 뒤 재시도하도록 안내한다. Git 복제의 오류 출력에 SAML SSO 요구가 있으면 복제 오류도 같은 원인으로 분류한다. 응답 헤더의 승인 URL과 Git 출력 원문은 화면·명령 결과에 반환하지 않는다.

근거: [GitHub Enterprise Cloud REST API 인증 안내](https://docs.github.com/en/enterprise-cloud%40latest/rest/authentication/authenticating-to-the-rest-api), [GitHub Enterprise Cloud 복제 오류 안내](https://docs.github.com/en/enterprise-cloud%40latest/repositories/creating-and-managing-repositories/troubleshooting-cloning-errors).

`test/git-clone-vscode.test.js`, `test/git-clone.test.js`, `test/desktop-workbench.test.js`에서 합성 서버 응답·Git stderr·중앙 창 안내를 검사한다. 실제 Enterprise 서버와 원본·Rocketbrain 설치본의 같은 조건 화면 및 복제 결과는 아직 확인하지 않았다. 이 변경만으로 사용자가 보고한 실패 원인을 확정하지 않는다.
