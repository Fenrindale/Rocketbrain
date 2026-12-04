# GitHub Enterprise 가져오기 소스 감사

2026-12-05, Desktop 0.90.0 소스 후보. 이 검사는 화면 입력이나 Enterprise 서버 요청 없이 복제·열기 경로와 공개 가능한 로컬 합성 저장소의 결과를 확인했다. 사용자에게 발생한 가져오기 실패 원인은 아직 특정되지 않았다. Windows 등록 설치 0.59.0과 0.90.0 격리 후보의 동작도 서로 대체해서 판정하지 않는다.

| 단계 | 현재 소스 경로 | 남은 확인 |
| --- | --- | --- |
| 진입·인증 | Home·File·Git·VCS의 Clone이 중앙 창으로 이어진다. Enterprise 계정은 서버와 토큰 또는 GitHub CLI로 API 신원을 확인하고, 별도 Git 자격 증명·SSH 방식은 저장소 URL을 받는다. | 원본·설치본의 같은 화면, 계정·URL 입력, 실패·취소 결과 |
| 복제 | 계정 방식은 선택한 서버의 HTTPS 토큰을 Git 환경에 한정하고, Git 방식은 설치된 자격 증명 도우미 또는 SSH를 사용한다. 임시 폴더에 복제한 뒤 결과 폴더로 옮긴다. | 실제 Enterprise 저장소와 하위 모듈 권한, 대상 충돌·재시도 |
| 프로젝트 열기 | 신뢰·창 선택 뒤 Java `openProject`로 전달한다. 루트 모델을 검토하거나 중첩 빌드 파일 하나를 선택한다. 중첩 검색은 깊이 8·항목 20,000·후보 512로 제한되며, 범위를 넘으면 폴더만 열고 빌드 파일을 나중에 가져오도록 안내한다. | 실제 대형 프로젝트의 모든 모듈·소스 루트, 첫 분석과 탐색 |

근거: [Clone 창](../desktop/workbench/rocketbrainTitlebar.ts), [계정·목록·열기 명령](../src/git/clone-vscode.js), [Git 복제](../src/git/clone-core.js), [Java 프로젝트 열기](../src/java/project-import-vscode.js), [중첩 모델 검색](../src/java/project-import.js).

## 별도 재현한 하위 모듈 실패

Clone 창의 요청에는 `recurseSubmodules` 선택이 없다. 복제 코어는 값이 없을 때 `true`로 해석해 `git clone --recurse-submodules`를 실행한다. 로컬 합성 부모 저장소에 접근할 수 없게 만든 합성 하위 모듈을 두고 같은 코어를 실행했다.

| 요청 | 결과 |
| --- | --- |
| 화면과 동일하게 하위 모듈 값을 생략 | `submodule-failed`; 결과 폴더 없음; 임시 복제 폴더 정리됨 |
| `recurseSubmodules: false` 명시 | 부모 저장소 복제 성공; 부모 파일 확인 |

이는 **독립적으로 재현된 소스 결함**이다. 사용자의 Enterprise 저장소에 접근 불가 하위 모듈이 있는지, 이 결함이 그 실패의 원인인지는 확인하지 않았다. 과거 0.40 설치본은 별도 Enterprise 표본에서 복제와 JDT 모델 보고에 성공했지만 현재 설치본·원본의 같은 조건 수락은 아니다. [과거 설치 기록](desktop-0400-package-verification-20261203.md).

다음에는 Clone 창에서 재귀 복제를 선택할 수 있게 하고, 선택 해제를 실제 Git 요청까지 전달한다. 그 뒤 원본 IntelliJ와 현재 설치본에서 같은 저장소·인증·대상·신뢰·모델 조건을 Craft Anything CLI로 비교한다.
