# DataGrip 데이터 소스 Comment·Template 범위 (2026-12-04)

DataGrip 2026.3의 MySQL·MariaDB 기본 연결창을 Craft Anything CLI로 촬영한 [관찰 기록](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)에는 Name·Color 옆 `Add comment`와 탭 오른쪽 `Save as Template`가 보인다. 버튼 클릭 결과는 관찰하지 않았다. [JetBrains의 2026.1 변경 설명](https://blog.jetbrains.com/datagrip/2026/03/26/datagrip-2026-1-redesigned-query-files-data-source-templates-in-your-jetbrains-account-ai-agents-in-the-ai-chat-explain-plan-flow-enhancements-and-more/)은 Comment 필드가 기본적으로 숨겨지고 `Add Comment`를 눌러 내용을 넣은 뒤 나타난다고 설명한다.

이번 소스 변경은 Rocketbrain 중앙 `Data Sources and Drivers`의 MySQL·MariaDB에서 버튼을 누르면 인라인 Comment 입력을 보여 준다. 입력은 대화창 초안으로 남으며 Cancel은 버리고 Apply는 프로젝트 데이터 소스 메타데이터에 저장한다. 잘못된 입력으로 Apply가 실패하면 Comment와 다른 필드 초안을 화면에 보존한다. 다시 열기·선택 전환·복제·삭제에서도 해당 메타데이터가 유지되거나 제거된다. Comment는 한 줄 최대 1024자로 제한하며 일반적인 자격값 대입문·URL 사용자 정보·개인 키 표식을 거부한다. 연결 실행 설정에는 Comment를 전달하지 않는다. 임의의 비밀 문자열을 형식만으로 모두 식별할 수는 없으므로 비밀번호는 Comment에 입력하지 않아야 한다.

`Save as Template`는 여전히 미구현이다. [DataGrip 2026.3 공식 문서](https://www.jetbrains.com/help/datagrip/2026.3/data-source-templates.html)는 이름 입력 대화창, 왼쪽 Data Source Templates 목록, `Create Data Source` 재사용, General·Advanced 설정 복사, User·Password 제외, JetBrains Account의 설치본 간 동기화를 계약으로 밝힌다. 현재 Rocketbrain에는 이 목록·재사용·계정 동기화가 없다. 버튼만 켜거나 로컬 파일만 저장하는 것을 동등 구현으로 세지 않는다.

검증은 `test/data-source-dialog-session.test.js`, `test/connection-profiles.test.js`, `test/desktop-workbench.test.js`의 focused tests와 소스 빌드에 한정한다. 원본 `Add comment` 클릭 후 실제 초점·팝업·취소 동작, Rocketbrain 설치본 화면, 두 제품의 동일 입력 수락 검사는 아직 수행하지 않았다.
