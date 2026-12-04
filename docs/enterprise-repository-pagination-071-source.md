# Enterprise 저장소 목록과 가져오기 경로: 0.71 소스 점검

Clone Repository의 계정 탭은 연결 후 저장소 목록을 기다린다. 이전 구현은 한 번에 최대 20페이지, 2,000개를 순차 요청했다. 각 요청은 최대 15초를 기다릴 수 있고, 목록이 끝날 때까지 화면의 서버 검색도 사용하기 어려웠다. 저장소가 많은 Enterprise 계정에서 가져오기가 멈춘 것처럼 보일 수 있는 코드 경로다. 사용자가 보고한 실제 실패 원인으로 확정한 것은 아니다.

`rocketbrain.cloneListRepositories`는 이제 기본적으로 첫 페이지의 최대 100개 저장소만 반환한다. 응답의 `page`와 `nextPage`로 다음 페이지를 별도 요청할 수 있다. 검색은 기존대로 서버 API에 별도 요청한다. Clone 창의 **Load more** 버튼은 `nextPage`를 요청하고 URL 중복을 제거하며, 목록이 더 있으면 서버 검색 또는 URL 입력 안내도 보여 준다.

`test/git-clone-vscode.test.js`에서 GitHub Enterprise와 GitLab의 페이지 요청, 후속 검색, 계정 연결→검색→복제→Java 열기 전달을 모의 API로 검사했다. Clone 창의 추가 페이지·중복·서버 전환 UI도 `test/desktop-workbench.test.js`에서 검사했다. 이는 소스 경로 검사이며 설치본의 실제 GitHub Enterprise 인증, 대형 저장소 복제, Java 모델 가져오기 완료를 증명하지 않는다. 같은 서버의 복수 계정 선택과 검색 결과가 서버의 권한 범위를 어떻게 반영하는지도 후속 확인 대상이다.
