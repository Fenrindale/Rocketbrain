# 완료 후 설정 가져오기: 소스 범위

`P0-SCREEN-031/032`와 `BOTH-WF-FIRST-RUN-001`의 수동 재진입 경로를 추가했다. Java·DataGrip 모드의 `File > Manage IDE Settings > Import Settings…`는 첫 실행을 마친 프로필에서 별도 대화창을 연다. 기존 JetBrains EditorConfig 및 Visual Studio Code 설정 미리보기·선택 적용을 재사용한다. 취소·Escape·모드 전환은 대화창을 닫고 첫 실행 완료 값을 변경하지 않는다.

`test/desktop-workbench.test.js`의 합성 DOM 시험은 두 모드의 완료 값, 메뉴 등록, 취소, 두 출처의 적용, 재시작, 다른 모드의 첫 실행 보존을 검사했다. 이전 JetBrains 설치의 자동 탐색, 설정 ZIP 전체 가져오기와 원본 제품 및 Rocketbrain 설치본의 같은 화면·입력 결과는 확인하지 않았다. 화면 동일 조건 수락 **0/315**를 유지한다.
