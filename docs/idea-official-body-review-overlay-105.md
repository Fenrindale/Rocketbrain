# IntelliJ 공식 본문 추가 검토

2026-12-05. [2026.3 공식 주제 색인](idea-official-topic-census-20261205.md)의 HTML 주제 1,275개에서 기존 본문 검토 308개와 겹치지 않는 **17개**를 검토했다. [항목별 원장](idea-official-body-review-addendum-105.json)은 각 공식 Markdown 본문의 바이트 수·SHA-256, 기존 요구사항 ID, 문서에 적힌 진입·흐름·결과, 다음 동일 입력 관찰 항목을 기록한다. 고유 본문 검토는 **325/1,275**, 아직 기록되지 않은 본문은 **950개**다.

| 범위 | 이번에 문서에서 확인한 흐름 | 연결한 기존 요구사항 |
| --- | --- | --- |
| [GitHub 프로젝트](https://www.jetbrains.com/help/idea/2026.3/manage-projects-hosted-on-github.html) | GitHub 계정·조직 저장소 선택, 목적지·얕은 복제, 복제 후 프로젝트 열기 | IMP-018, IDEA-WF-VCS-CLONE-001 |
| [GitLab 프로젝트](https://www.jetbrains.com/help/idea/2026.3/clone-gitlab-project.html)·[계정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-gitlab-account.html) | Home·File·Git의 복제 진입, GitLab 목록과 토큰·복수 계정·기본 계정 | IDEA-WF-VCS-CLONE-001, IDEA-095 |
| [프로젝트 없는 파일](https://www.jetbrains.com/help/idea/2026.3/files-without-project.html)·[외부 파일 보호](https://www.jetbrains.com/help/idea/2026.3/non-project-files-access-dialog.html) | Home에서 파일 열기·생성·신뢰·저장, 외부 파일 쓰기 허용 범위와 재시작 시 초기화 | BOTH-WF-FIRST-RUN-001, IDEA-118, IDEA-049, IDEA-071 |
| [항목 추가](https://www.jetbrains.com/help/idea/2026.3/add-items-to-project.html)·[프로젝트 설정](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html)·[라이브러리](https://www.jetbrains.com/help/idea/2026.3/library.html) | Project의 노드별 New, 모듈 첨부, 프로젝트/전역 설정 구분, 전역·프로젝트·모듈 라이브러리 | IDEA-002, IDEA-014, IDEA-071, IDEA-112 |
| [일반 Java 프로젝트에 Maven 추가](https://www.jetbrains.com/help/idea/2026.3/convert-a-regular-project-into-a-maven-project.html)·[Spring 구성](https://www.jetbrains.com/help/idea/2026.3/spring-projects.html) | pom.xml 생성 뒤 로드 알림·재동기화, Spring facet·복수 컨텍스트·분석용 프로필 | IDEA-070, IDEA-071, IDEA-055 |
| [원격 개발](https://www.jetbrains.com/help/idea/2026.3/remote-development-overview.html)·[원격 프로젝트](https://www.jetbrains.com/help/idea/2026.3/work-inside-remote-project.html)·[네이티브 Dev Container](https://www.jetbrains.com/help/idea/2026.3/open-project-with-dev-container-natively.html) | 연결 유형, 백엔드 제어·SDK·파일 전송·재연결, 로컬 Docker 컨테이너 조건 | IDEA-096, IDEA-097, IDEA-098, IDEA-111 |
| [Git 동기화](https://www.jetbrains.com/help/idea/2026.3/sync-with-a-remote-repository.html) | Fetch·Pull·Update의 다른 결과와 Home의 최근 프로젝트 Update | IDEA-090, IDEA-093, IDEA-WF-LOCAL-OPEN-001 |
| [사용처 검색](https://www.jetbrains.com/help/idea/2026.3/find-highlight-usages.html)·[코드 정보](https://www.jetbrains.com/help/idea/2026.3/viewing-reference-information.html) | Find 도구창·범위 팝업·빈 결과, 파라미터 정보와 Documentation의 팝업·도구창 전환 | IDEA-016, IDEA-017, IDEA-008 |
| [정의 표시](https://www.jetbrains.com/help/idea/2026.3/viewing-definition.html) | Ctrl을 누른 채 심볼에 마우스를 올리면 링크·정의 툴팁이 나타나고, 클릭하면 정의로 이동한다. Ctrl+Shift+I는 별도의 Quick Definition 팝업이다. | IDEA-015 |

Ctrl+클릭 문제는 **Ctrl 유지·hover → 링크와 정의 툴팁 → 클릭 → 이동 대상**을 각각 기록해야 한다. 공식 문서는 기대 동작의 근거지만, 이 검토에서 원본 IntelliJ 설치본 화면을 새로 관찰하거나 Rocketbrain 소스를 재판정하지 않았다. 원본·Rocketbrain 설치본 동일 입력 수락은 이번 17개 모두 **0**이다. GitLab 계정, 프로젝트 없는 파일, 외부 파일 보호, 기존 Java 프로젝트의 Maven 전환은 기존 상위 요구사항과 연결했지만 독립 화면·취소·오류·재시작 관문이 필요한 후보로 남겨 두었다.
