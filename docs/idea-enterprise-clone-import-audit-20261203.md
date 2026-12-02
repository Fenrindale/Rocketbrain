# Enterprise 저장소 복제 후 프로젝트 열기 대조

2026-12-03. 원본 화면 기록, IntelliJ IDEA 2026.3 공식 문서, Rocketbrain 소스, 실제 입력 검증을 구분한다. 공개 자료에는 사설 서버 주소·토큰·시험 저장소 경로를 넣지 않는다.

| 단계 | IntelliJ 기준 | Rocketbrain 소스 판정 | 설치본 대조 |
| --- | --- | --- | --- |
| 진입 | Home `Clone Repository`, Git `Clone`, VCS `Get from Version Control`, File > New > Project from Version Control | 네 진입점이 중앙 Clone 창으로 연결된다. | 이 소스 버전은 미검증 |
| 서버·인증 | Repository URL 또는 호스팅 서비스 선택, 계정이 있으면 저장소 제안 | Enterprise 서버·토큰 목록 경로와 Git 자격 증명 관리자·SSH를 쓰는 직접 URL 경로가 있다. | 원본의 창까지만 관찰; Enterprise 인증 결과 미검증 |
| 복제 | 대상, 얕은 복제 깊이, Clone·취소 | 대상 충돌 확인, 임시 경로 복제, 취소·오류 정리, 기본 서브모듈 복제를 구현했다. | 실제 Enterprise 복제 미검증 |
| 열기 확인 | 복제 뒤 프로젝트 생성 여부 확인 | `Yes`에서 신뢰 선택으로 이동한다. | 미검증 |
| 신뢰·창 | Trust Project / Safe Mode, 현재 창 / 새 창 | 네이티브 신뢰 정보 확인 후 폴더 열기를 요청한다. | 미검증 |
| 모델·동기화 | 복수 구성이면 모델 선택 후 빌드 가져오기 | Java `Open Project`로 연결한다. 루트 모델이 있으면 검토·JDT 동기화, 일반 또는 사전 검색 한도를 넘은 루트는 폴더를 연다. | 미검증 |
| 결과 | Project·빌드 도구창과 소스 탐색, 재시작 후 유지 | JDT 관찰 경로와 창 전환 뒤 가져오기 재개가 소스에 있다. 설치본의 프로젝트 트리·Ctrl+클릭은 미검증이다. | 미검증 |

## 이번에 수정한 끊김

Clone 후 열기가 `Import Project`를 바로 실행하던 경로는 루트에 Maven·Gradle 파일이 없는 큰 모노레포에서 사전 검색 한도 오류로 중단됐다. 같은 경로를 일반 `Open Project`에 연결해, Java 모델을 검토할 수 있으면 가져오고 한도를 넘으면 저장소 루트를 먼저 연다. 중첩 빌드 파일만 발견된 경우에도 해당 빌드 파일을 선택해 가져오도록 화면에 알린다. 폴더만 연 결과는 Java 가져오기 완료로 계산하지 않는다.

`node --test --test-reporter=dot test/git-clone-vscode.test.js src/java/project-import.test.js` 통과. 34단계 폴더를 만든 합성 저장소에서 사전 검색 한도 오류와 폴더 열기 결과를 확인했다. 이 검사는 Enterprise 네트워크·인증, 원본/설치본 버튼, 실제 대형 프로젝트의 JDT 결과를 검증하지 않는다.

## 남은 실제 대조

Windows가 잠금 해제되면 원본과 Rocketbrain 설치본에서 같은 입력으로 Home·메뉴 진입, Enterprise 서버·직접 URL, 로그인 취소·실패·성공, 대상 충돌·복제 취소, 신뢰·창·빌드 모델, 동기화 결과와 Ctrl+클릭을 순서대로 확인한다. 실제 사용자의 Enterprise 가져오기 실패 원인은 아직 특정되지 않았다.

공식 근거: [저장소 복제와 신뢰·모델 선택](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html), [프로젝트 가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html), [빌드 도구 가져오기](https://www.jetbrains.com/help/idea/importing-process.html), [Git 고급 설정](https://www.jetbrains.com/help/idea/advanced-settings.html).
