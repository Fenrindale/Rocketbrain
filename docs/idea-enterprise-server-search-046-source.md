# Enterprise 계정 저장소 서버 검색: 소스 범위

2026-12-03. 요구사항 `IDEA-WF-VCS-CLONE-001`과 `P0-SCREEN-029`의 현재 판정은 **부분 소스 연결, 원본·설치본 동일 조건 미검증**이다.

Enterprise 계정의 저장소 목록은 기존처럼 최대 20페이지를 읽는다. 검색창에 두 글자 이상 입력하면 계정 서버에도 검색을 요청한다. GitHub Enterprise Server/Cloud는 저장소 검색 API를 쓰고 `owner/name` 형태는 개별 저장소 API에서 확인한다. GitLab은 프로젝트 검색 API를 쓴다. 결과의 HTTPS 복제 URL이 선택한 서버와 일치하는지 확인하고, 일치하지 않는 항목은 표시하지 않는다. 입력이 바뀌거나 계정·공급자를 전환하면 늦게 도착한 검색 응답을 화면에 적용하지 않는다. 검색 결과를 고르면 기존 대상 경로·복제·열기 흐름으로 이어진다.

소스 검사에서는 모의 Enterprise API가 100개 항목을 20페이지 반환해 목록 상한을 채운 다음, 목록에 없던 저장소를 서버 검색으로 찾아 화면에서 선택·복제 요청까지 전달했다. `owner/name` 개별 조회와 찾을 수 없는 저장소, 토큰의 헤더 사용·응답 비노출도 검사했다. 실제 계정 인증, Enterprise 서버의 검색 정책·권한, 설치본 입력과 Java 가져오기 완료 상태는 확인하지 않았다.

Windows 잠금 해제 후 원본 IntelliJ와 Rocketbrain 설치본에서 같은 Enterprise 계정·저장소로 계정 로그인→목록 밖 저장소 검색→복제→열기→신뢰→빌드 모델→JDT 동기화→Ctrl+클릭을 순서대로 대조해야 한다. 실패·취소와 재시작 후 계정 상태도 별도로 확인한다. 계정 값과 사설 원격 주소는 공개 기록에 남기지 않는다.

API 근거: [GitHub 저장소 검색](https://docs.github.com/en/rest/search/search), [GitHub 이름 검색](https://docs.github.com/en/enterprise-cloud@latest/search-github/searching-on-github/searching-for-repositories), [GitLab 프로젝트 검색](https://docs.gitlab.com/api/projects/).
