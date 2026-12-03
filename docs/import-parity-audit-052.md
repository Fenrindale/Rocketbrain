# IntelliJ·DataGrip 가져오기 흐름 재감사

2026-12-04. Rocketbrain [0.51 소스 후보](https://github.com/Fenrindale/Rocketbrain/pull/22)를 기준으로 원본의 **직접 관찰**, 공식 2026.3 설명, Rocketbrain 소스와 과거 설치본 기록을 분리했다. 표의 소스 경로는 설치본 동등성을 뜻하지 않는다. 이 라운드의 원본·Rocketbrain 동일 조건 완료는 선택 화면 **0/315**다. 원본 추가 입력은 Windows 잠금 해제 알림 뒤 Craft Anything CLI `--clean-room`으로 수행한다.

| 흐름 | 원본 직접 관찰 | Rocketbrain의 현재 근거 | 다음에 같은 조건으로 확인할 결과 |
| --- | --- | --- | --- |
| IntelliJ 첫 실행 설정 가져오기 | Import Settings 첫 화면 촬영 | 공통 첫 실행 창은 VS Code 편집기 설정 일부만 적용한다. JetBrains 설정 가져오기는 불가 안내다. | 이전 IDE·항목 선택, Apply/Skip 결과, 재시작 보존. [공식 흐름](https://www.jetbrains.com/help/idea/run-for-the-first-time.html) |
| DataGrip 첫 실행과 기본 프로젝트 | 빈 `default` 프로젝트 Home 정적 화면 | Java·DB 모드가 첫 실행 완료 키를 공유한다. DataGrip 기본 프로젝트 생성 경로는 없다. | DataGrip 설정 선택에서 기본 프로젝트·Welcome까지의 연속 결과. [공식 흐름](https://www.jetbrains.com/help/datagrip/run-for-the-first-time.html) |
| IntelliJ Home Open | [Home 버튼과 OS 선택창](idea-import-home-open-direct-observation-20261203.md)까지 입력. 폴더 선택 확정은 미실행 | 파일·폴더를 구분해 가져오기 검토로 전달한다. 과거 설치본의 Maven·Gradle 개별 성공은 있다. | 같은 폴더, POM, Gradle 파일의 Open→모델→신뢰→프로젝트 결과 |
| 모델 선택과 신뢰 | [복수 모델 창](idea-import-model-choice-observation-20261203.md) 한 장과 [단일 POM 신뢰 창](idea-trust-cli-input-observation-20261203.md)의 Escape·Enter·Safe Mode | 모델 창과 workspace trust 경로가 있다. | 한 진입에서 모델 변경·취소→신뢰→창 선택→동기화 연속 실행 |
| Project from Existing Sources | 후속 마법사 입력 없음 | 외부 Maven·Gradle·Eclipse 모델 선택은 `awaiting-configuration`과 불가 안내로 끝난다. 일반 소스 분기만 한 Java 모듈·SDK를 제한적으로 만든다. | 외부 모델 가져오기, 라이브러리·모듈 병합/분리, 프레임워크 선택. [공식 마법사](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html) |
| Maven·Gradle 다중 모듈 | 원본 연속 결과 없음 | 과거 설치본에서 개별 JDT 컴포넌트 인식은 있었지만 현재 소스의 중첩 모델 탐색도 제한적이다. | 빌드 JVM·SDK, 리소스/테스트 루트, 의존성, 재동기화, Ctrl+클릭. [공식 가져오기 결과](https://www.jetbrains.com/help/idea/importing-process.html) |
| IntelliJ Enterprise Clone | Home의 URL·Enterprise 탭, 합성 URL·서버 입력·취소까지만 관찰 | 과거 0.39 설치본의 직접 URL 복제는 성공했지만 Open은 선택하지 않았다. 0.51 소스에는 계정 검색·취소·창 전환이 있다. | 계정과 직접 URL 각각 Clone→Open→Trust→모델→Java 탐색. [공식 Git 흐름](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html) |
| DataGrip 프로젝트 New/Open/Recent | 빈 Home 배치만 관찰 | OS 선택창·Quick Pick·폴더 열기 경로가 있다. | 원본 프로젝트 창의 New/Attach/This 선택, Ask/New/Current 정책, 재시작. [공식 프로젝트 흐름](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html) |
| DataGrip Clone→새 프로젝트 | Clone 이후 원본 입력 없음. [빈 Home](datagrip-home-entry-043-source.md)에는 중앙 Clone 버튼이 없다. | Git/VCS·File 메뉴의 Clone에서 Trust/Safe Mode와 창 선택으로 전달한다. 0.51 설치본은 아직 미실행이다. | Files 트리, Git 루트, 데이터 소스 문맥, 재시작. [공식 Git 흐름](https://www.jetbrains.com/help/datagrip/set-up-a-git-repository.html) |
| DataGrip Clone→기존 프로젝트 | 원본 입력 없음 | No/Don't Open은 현재 프로젝트를 유지한다. Files Attach와 명시적 Git Add를 분리했다. | Don't Open→Files Attach→Directory Mappings, Edit/Remove/Ignore·Apply/Cancel. 공식 [Git 흐름](https://www.jetbrains.com/help/datagrip/set-up-a-git-repository.html)과 [프로젝트 흐름](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html)의 Attach 문맥을 각각 관찰 |
| DataGrip Safe Mode | 원본 직접 입력 없음 | Clone 창이 대상 폴더 신뢰 해제를 확인한다. DB 연결과 VCS 매핑은 `workspace.isTrusted`를 검사한다. | 설치본에서 DB·VCS 제한과 이후 Trust 전환. [공식 보안 흐름](https://www.jetbrains.com/help/datagrip/project-security.html) |
| DataGrip Enterprise 계정 | 원본 직접 입력 없음 | 공통 Clone 계정 탭이 있다. | 원본 GitHub 플러그인 설치·활성 조건과 계정 탭, 인증·취소·오류. [공식 계정 설정](https://www.jetbrains.com/help/datagrip/set-up-a-github-account.html) |

우선순위는 **외부 모델 가져오기 공백**, Enterprise Clone의 열기·신뢰·모델·탐색 연속 결과, DataGrip의 두 Clone 문맥과 Directory Mappings, 두 제품의 첫 실행 설정 선택이다. 비공개 Enterprise 원격 주소·자격 증명·소스와 원시 화면은 공개 저장소에 넣지 않는다.
