# Enterprise Clone 뒤 부분 Gradle 가져오기 표시

2026-12-05. 이미 있는 권한 있는 Enterprise 작업 사본을 사용한 헤드리스 시험에서 Gradle 모델의 정적 검토가 불완전하고 Java 가져오기 재개가 필요할 수 있음을 다시 확인했다. 시험은 작업 사본을 변경하지 않았고 서버에 요청하거나 원본 앱과 Rocketbrain 설치본에 입력하지 않았다. 저장소 주소·이름·자격 정보는 기록하지 않았다.

Java 가져오기 결과가 `imported`이더라도 정적 Gradle 선언이 미확인이라면 결과에 `completeness: partial`이 남는다. 기존 Clone 인계는 이 값을 버려 중앙 창에서 가져오기 완료 문구만 보여 줬다. 이제 인계가 이 제한 표시만 전달하고, Clone 창은 구성 요소가 표시되지만 전체 Gradle 모델은 미확인이라고 안내한다. 모듈 경로·원시 진단·비밀값은 Clone 결과에 추가하지 않는다.

`test/java-project-import-vscode.test.js`는 모든 검토 모듈이 JDT 모의 응답에 나타나더라도 누락된 정적 Gradle 선언 때문에 `partial`이 유지되는 분기를 확인한다. `test/git-clone-vscode.test.js`는 제한 표시 전달과 비공개 응답 필드 차단을, `test/desktop-workbench.test.js`는 안내 문구를 확인한다. 별도의 기존 Enterprise 작업 사본 연결 시험도 통과했다. 이는 사용자에게 발생한 인증·복제·설치본 가져오기 실패의 원인 규명이나 원본 대비 화면 수락이 아니다.
