# IDEA 2026.3 프로젝트 진입 흐름 대조

기준: Rocketbrain 소스 `f50aaaee`, 2026-12-06. V-2 배치는 2026-12-07에 현재 소스로 재검토했다. 이 문서는 **공식 도움말에 적힌 동작**과 **현재 소스에서 확인한 경로**를 구분한다. 원본 IntelliJ IDEA 및 Rocketbrain 설치본 화면에서 같은 입력을 수행한 결과는 아직 이 문서에 포함되지 않는다. 코드의 존재나 헤드리스 시험 통과를 설치본의 사용 가능 판정으로 바꾸지 않는다.

별도 [원본 원격 연결 관찰](idea-remote-entry-observation-20261207.md)에서 Home과 File 메뉴의 `원격에 연결` 진입, SSH·WSL·Dev Container·링크 탭의 첫 화면을 확인했다. 연결 결과는 미관찰이며 이 표의 Clone/Java import 항목과 별개로 추적한다.

## 공식 기준

- [프로젝트 열기와 창 선택](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html): Home의 Open, File > Open, 기존 프로젝트가 있을 때 새 창·현재 창 선택, 기본 프로젝트 디렉터리.
- [프로젝트 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html): 단순 열기에서 복수 모델 선택, File > New > Project from Existing Sources에서 외부 모델 또는 기존 소스 기반 생성, 소스·라이브러리·모듈·SDK·프레임워크 단계.
- [Git 저장소 가져오기](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html)와 [GitHub 프로젝트 관리](https://www.jetbrains.com/help/idea/2026.3/manage-projects-hosted-on-github.html): Home Clone Repository, File > New > Project from Version Control, Git > Clone 또는 VCS > Get from Version Control. URL 또는 호스팅 서비스 선택, 계정·저장소·디렉터리·얕은 복제, Clone 후 프로젝트 생성 확인, 신뢰 선택, 모델 선택.
- [GitHub 계정 설정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html): 일반 GitHub의 브라우저·토큰 로그인, Enterprise의 Server·토큰 로그인, 여러 계정과 프로젝트 기본 계정. Enterprise Cloud의 `github.com`, 데이터 레지던시의 `*.ghe.com`, 자체 서버를 Server 값으로 허용한다.
- [프로젝트 보안](https://www.jetbrains.com/help/idea/2026.3/project-security.html)과 [프로젝트 분석](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html): 처음 여는 프로젝트의 Trust Project / Preview in Safe Mode / Don't Open, Safe Mode의 빌드·VCS 제한, 분석 진행과 Processes 창.

공식 문서만으로는 모든 팝업의 정확한 순서·좌표·포커스·오류 문구를 확정할 수 없다. 특히 Open의 모델 선택과 Trust의 상대적 순서, Enterprise 계정을 Clone 창에서 고르는 실제 화면, 인증 실패 후 입력 보존 방식은 원본 설치본 관찰 항목이다.

## 단계별 대조

| ID | 공식 사용자 단계 | Rocketbrain 소스에서 확인한 경로 | 판정과 후속 요구 |
| --- | --- | --- | --- |
| O-1 | Home Open / File > Open | Home 버튼과 File 메뉴가 `rocketbrain.java.openProject`로 이어진다. 선택 창은 파일·폴더를 받는다. `desktop/workbench/rocketbrainTitlebar.ts:7915,10523`; `src/java/project-import-vscode.js:1528` | 진입 연결 있음. 원본·설치본의 버튼 위치와 키 입력은 재검증. |
| O-2 | 저장된 기본 프로젝트 디렉터리에서 File > Open 시작 | Java System Settings가 `rocketbrain.java.newProject.defaultParent`를 저장하고, 존재하는 디렉터리는 Open 선택 창의 `defaultUri`가 된다. `desktop/workbench/rocketbrainSettingsCatalog.ts:120`; `src/java/project-directory-default.js`; `src/java/project-import-vscode.js:1528` | 소스 연결 있음. 새 창과 재시작 뒤 실제 Windows 파일 선택 창의 시작 위치를 확인. |
| O-3 | 선택한 폴더의 프로젝트 모델 확인 | Maven·Gradle·Eclipse·기존 Java 소스를 검사한다. 모델이 여러 개면 별도 선택 창, 빌드가 하위 폴더에만 있으면 별도 목록이 나온다. `src/java/project-import-vscode.js:705,774,1557` | 소스 있음. 대형 모노레포의 제한된 탐색이 실제 원하는 모듈을 보여 주는지 검증. |
| O-4 | 첫 열기의 신뢰 선택과 Safe Mode | 프로젝트 신뢰 창과 실제 신뢰 상태 확인, Safe Mode의 Java import 차단이 있다. `desktop/workbench/rocketbrainTitlebar.ts:5653`; `src/java/project-import-vscode.js:693,836` | 소스 있음. 원본과 팝업 순서·문구·결과를 동일 입력으로 대조. |
| O-5 | Maven·Gradle 선택 뒤 구성과 분석 | Gradle 설정 창, 선택적 Maven 설정 창, 추가 `Review Java project import` 확인 창, Java Setup·JDT 진행 기록이 있다. `desktop/workbench/rocketbrainTitlebar.ts:4817`; `src/java/project-import-vscode.js:883,936,961,990` | **흐름 차이 후보**: 공식 단순 열기는 모델 선택 뒤 자동 구성을 설명하지만 Rocketbrain은 추가 확인과 별도 Java Setup을 거칠 수 있다. 원본 관찰 후 필요한 단계만 남기고 JDK 미설정·빌드 실패의 복구 흐름을 수락 시험으로 고정. |
| O-6 | 기존 프로젝트가 있으면 새 창/현재 창 선택 | Java 설정의 Ask / New window / Current window와 선택 팝업이 있다. `src/java/project-import-vscode.js:756`; `desktop/workbench/rocketbrainSettingsCatalog.ts:123` | 소스 있음. 창 선택 뒤 프로젝트와 최근 항목, 실패 복구를 설치본에서 확인. |
| O-7 | 분석 결과와 진행 확인 | Java 분석 상태와 Processes 대화상자가 있다. `src/java/index.js:181`; `desktop/workbench/rocketbrainTitlebar.ts:14374` | 소스 있음. 빌드·JDK·소스 루트 실패를 사용자가 그 화면에서 이해하고 재시도할 수 있는지는 설치본 검증 필요. |
| I-1 | File > New > Project from Existing Sources | 메뉴와 외부 모델/기존 소스 라디오 분기가 있다. `desktop/workbench/rocketbrainTitlebar.ts:10530,5010`; `src/java/project-import-vscode.js:1657` | 소스 있음. Home에서 Search Actions를 거치는 공식 진입도 실제 키 입력으로 검증. |
| I-2 | 외부 모델: Eclipse Next, Maven·Gradle Create | 모델 분기와 Eclipse 메타데이터 위치 선택, Maven·Gradle import가 있다. `desktop/workbench/rocketbrainTitlebar.ts:5010`; `src/java/project-import-vscode.js:1690` | 소스 있음. 각 모델의 버튼명·다음 화면·취소 위치를 원본과 비교. |
| I-3 | 기존 소스: 이름·위치·형식, 소스·라이브러리·모듈·SDK·프레임워크 | 단계식 화면과 기존 `.idea` 교체 확인, JDK 선택이 있다. `desktop/workbench/rocketbrainTitlebar.ts:5110,5200,5320,5580`; `src/java/project-import-vscode.js:1750` | 소스 있음. 탐색·선택 목록에 상한이 있으므로 대형 프로젝트에서 누락을 표시하고 원본의 탐색/병합/분리 흐름과 비교. |
| V-1 | Home, File, Git, VCS에서 같은 Clone 흐름 진입 | 각 메뉴가 `rocketbrain.desktop.cloneRepositoryDialog`로 연결된다. `desktop/workbench/rocketbrainTitlebar.ts:1078,1129,1142,2198,7917` | 진입 연결 있음. 메뉴 조건과 화면의 실제 좌표는 설치본 확인. |
| V-2 | URL 또는 GitHub 서비스 선택 | URL·GitHub·Enterprise·GitLab은 현재 **왼쪽 서비스 목록**으로 그린다. `desktop/workbench/rocketbrainTitlebar.ts`의 Clone 탐색 생성과 `desktop/workbench/rocketbrainWorkbench.css`의 왼쪽 열 배치를 확인했다. | 상단 탭이라는 과거 소스 판정은 폐기. 원본 2026.3과 Rocketbrain 설치본에서 목록 위치·구성·선택 후 본문 전환을 같은 입력으로 대조하기 전에는 수락하지 않는다. |
| V-3 | 계정 로그인과 저장소 선택 | 일반 GitHub OAuth/토큰, Enterprise Server/토큰, 저장된 계정·서버별 목록·검색·페이지·기본 계정 선택이 있다. `desktop/workbench/rocketbrainTitlebar.ts:6630,6980,7060,16530`; `src/git/clone-vscode.js:453,586` | 소스 있음. Cloud/Server 실계정으로 계정 선택·목록·조직 저장소·권한 오류를 설치본 검증 전에는 완료로 세지 않음. |
| V-4 | URL·디렉터리·얕은 복제, Clone | 직접 HTTPS/SSH URL, 깊이, 서브모듈, 진행·취소·임시 디렉터리 정리가 있다. Java Clone의 기본 부모는 O-2 설정을 읽고 DataGrip은 기존 `IdeaProjects` 기본값을 유지한다. `desktop/workbench/rocketbrainTitlebar.ts:6420,6480,7293`; `src/git/clone-core.js:46,178`; `src/git/clone-vscode.js:851` | 소스 연결 완료. 명시적 위치·재시도 입력 보존을 헤드리스로 확인하고, 원본의 설정 적용 범위와 설치본 파일 선택 창은 계속 관찰해야 함. |
| V-5 | Clone 뒤 프로젝트 생성 Yes/No, Trust, 모델 선택 | 확인, Trust/Safe Mode, 창 선택 뒤 `openClonedProject`가 Java Open/Import로 전달한다. 기본 Git 매핑은 신뢰 상태와 활성 Git 확장이 있을 때 열린 폴더를 감지해 만든다. `desktop/workbench/rocketbrainTitlebar.ts:6723,6825`; `src/git/clone-vscode.js:727`; `src/vcs/idea-directory-mappings-vscode.js:60` | 소스 있음. 원본과 팝업 순서·취소·다시 열기, Git 확장 부재 시 루트가 `None`으로 남는 조건, 서브모듈 매핑의 실제 결과를 끝까지 대조. |
| V-6 | 실패 후 원인과 재시도 | 계정 API의 인증·SSO·권한·연결 실패와 Git의 인증·인증서·네트워크·저장소·서브모듈 실패를 구분한다. 목록 Retry, 같은 양식의 Login/Clone 재시도가 있다. `src/git/clone-vscode.js:97,146`; `src/git/clone-core.js:103`; `desktop/workbench/rocketbrainTitlebar.ts:6500,7110` | **부분**: 오류 문구·다시 시도는 소스에 있지만, 만료 토큰을 선택 계정에서 바로 교체하는 흐름과 Git 미설치 때 공식 문서의 설치 제안은 이 Clone 경로에서 확인되지 않는다. 해결 버튼·복귀 위치는 원본 관찰 후 구현 범위 확정. |

## GitHub Enterprise 경로별 요구사항

| 입력 경로 | 현재 소스 | 반드시 확인할 결과 |
| --- | --- | --- |
| Enterprise Cloud, Server=`github.com`, PAT | `apiBase()`가 `api.github.com`으로 보낸다. `src/git/clone-vscode.js:37` | Settings와 Clone 양쪽에서 계정 선택, 조직 저장소 열람, Clone 뒤 Java import 완료까지. 일반 GitHub 계정과 Enterprise 분류가 뒤섞이지 않아야 함. |
| Enterprise Cloud 데이터 레지던시, Server=`*.ghe.com` | `api.<tenant>.ghe.com`과 tenant SSH 사용자를 처리한다. `src/git/clone-vscode.js:37,56`; `src/git/clone-core.js:41` | 목록 API, HTTPS/SSH 선택, 저장소 URL, 조직 SSO와 권한 부족 응답. |
| Enterprise Server 자체 호스트, PAT | 서버 origin 및 `/api/v3` 경로가 있다. `src/git/clone-vscode.js:20,37` | 사내 DNS·TLS·프록시, 401/403/404, 재시도 시 서버와 목적지 유지, 토큰 재입력. |
| Enterprise 직접 URL + 기존 Git 인증 또는 SSH | 별도 입력 경로가 있다. 저장 계정의 PAT를 요구하지 않는다. `desktop/workbench/rocketbrainTitlebar.ts:6920`; `src/git/clone-vscode.js:660` | HTTPS Git Credential Manager/SSH 키로 Clone, 실패 시 인증 방식 안내, 계정 목록 경로와 상태 섞임 방지. |
| 같은 서버의 복수 계정, 프로젝트 기본 계정 | 계정 ID별 선택·기본값·늦은 응답 무시 로직과 헤드리스 시험이 있다. `src/git/clone-vscode.js:270,310,425`; `test/desktop-workbench.test.js:9544` | 실제 설치본에서 A 계정 저장소를 B 계정 토큰으로 복제하지 않음. 재시작 후 선택 유지. |
| 조직 SSO/만료 또는 부족한 PAT | API 헤더와 Git 오류를 구분해 안전한 메시지를 만든다. `src/git/clone-vscode.js:97`; `src/git/clone-core.js:103` | 승인 링크·토큰 교체·재시도 흐름을 원본과 대조. 비밀 또는 원격 URL이 팝업·로그에 노출되지 않아야 함. |

## 다음 관찰과 수락 관문

1. 잠금 해제 통보 뒤 원본 IDEA 2026.3에서 O-1~O-7, I-1~I-3, V-1~V-6을 같은 입력으로 기록한다. 메뉴·버튼 위치, 팝업 제목과 순서, 포커스, Back/Cancel, 오류와 Retry를 화면별로 남긴다. 공식 문서에 없는 세부 동작은 이 단계에서만 확정한다.
2. 같은 프로젝트와 계정 유형을 Rocketbrain **설치본**에서 반복한다. 단순히 명령이 등록된 상태는 합격이 아니다. 각 단계에서 사용자가 다음 버튼을 누르고 최종 편집기, Git 매핑, Maven/Gradle/JDK 분석 결과에 도달해야 한다.
3. 검증 프로젝트는 사용자가 지정한 GitHub Enterprise 대형 프로젝트를 사용한다. 자격 증명은 별도 비밀 파일에서 실행 시에만 읽고 시험 문서·스크린샷·로그·커밋에는 넣지 않는다. 잠금 상태에서는 계정·원본 GUI 조작을 하지 않는다.
4. 우선 수정 후보는 O-5의 추가 확인·Java Setup 흐름과 V-6의 토큰 교체·Git 미설치 복구 경로다. V-2는 양쪽 설치본의 같은 입력 비교, V-4는 소스 수정 후 설치본 확인을 기다린다. 나머지는 설치본 결과가 확인된 뒤 구현/미구현으로 재분류한다.
