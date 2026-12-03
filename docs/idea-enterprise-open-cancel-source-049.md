# Enterprise Clone 뒤 프로젝트 열기: 소스 검수

2026-12-03. `IDEA-WF-VCS-CLONE-001`과 `P0-SCREEN-029`의 인증부터 Java 프로젝트 인식까지 이어지는 경로를 점검했다. 기존 [원본 화면 관찰](ghe-clone-installed-repro-20261202.md)은 Enterprise 계정 입력 화면까지이고, 기존 [설치본 기록](desktop-0400-package-verification-20261203.md)은 별도 버전의 한 Enterprise 저장소 Clone·Java 가져오기 표본이다. 이 문서는 새 설치본 대조가 아니라 0.49 소스 검사다.

| 단계 | 현재 소스 경로 | 이번 판정 |
| --- | --- | --- |
| Home·메뉴 진입 | `rocketbrain.desktop.cloneRepositoryDialog` → 중앙 Clone 창 | 네 진입점의 연결은 합성 화면 시험이 있다. 새 설치본의 클릭 위치는 미검증. |
| Enterprise 서버·인증 | 서버/토큰 입력 → `cloneAuthenticate` → `/user` → SecretStorage 또는 일회성 토큰 | 서버 전환 중 늦은 응답 격리는 0.48 소스에서 추가됐다. 실제 새 설치본의 로그인·취소 결과는 미검증. |
| 목록·검색 | 저장된 계정 → `cloneListRepositories` → 계정 목록/서버 검색 → 선택 URL | 모의 서버 시험과 과거 비대화형 계정 API 검사는 있다. 원본과 같은 계정 목록·검색 화면은 미검증. |
| 복제 | 선택한 URL·대상 → Git 임시 경로 복제 → 최종 경로 발행 | 과거 다른 버전의 실제 저장소 복제 표본은 있다. 0.49 설치본 복제는 미검증. |
| Open·Trust | Yes → Trust Project/Safe Mode → 현재/새 창 → `openClonedProject` | Safe Mode나 Java 모델이 없는 폴더의 `vscode.openFolder`가 `false`를 돌려줘도 성공으로 표시하던 소스 결함을 수정했다. 두 취소 경로를 모의 명령 시험으로 확인했다. |
| Java 모델·탐색 | `rocketbrain.java.openProject` → 모델 검토·창 전환 뒤 JDT 연속 가져오기 | 폴더 열기와 Java 가져오기 완료를 구분한다. 0.49 설치본에서 JDT 모델·Ctrl+클릭까지 한 흐름으로 검증하지 않았다. |

수정 범위는 `src/git/clone-vscode.js`의 Safe Mode와 Java 미지원 폴더 경로다. `vscode.openFolder`가 `false`면 `{ status: 'cancelled', step: 'open-folder' }`를 돌려 중앙 Clone 창에 취소 상태가 남도록 한다. 기존 성공 경로와 신뢰·Java 모델 선택은 유지한다. `node --test test/git-clone-vscode.test.js`에서 두 취소 사례와 기존 경로를 검사했다.

Windows 잠금 해제 알림 뒤 동일한 Enterprise 시험 저장소에서 원본 IntelliJ와 Rocketbrain 설치본의 진입→인증→검색→복제→Open 취소/성공→Trust→모델·JDK→Project 트리·Ctrl+클릭→재시작을 각각 기록해야 한다. 이 중 원본과 0.49 설치본의 같은 조건 완료 관문은 아직 0이다. 시험 자격 증명·사설 원격 주소·저장소명·원시 로그는 공개 자료에 넣지 않는다.
