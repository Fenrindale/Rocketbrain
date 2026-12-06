# GHE.com SSH Clone 사용자명

2026-12-06. [GitHub Enterprise Cloud with data residency의 공식 SSH 안내](https://docs.github.com/en/enterprise-cloud@latest/admin/data-residency/network-details-for-ghecom)는 `SUBDOMAIN.ghe.com` 저장소 복제에 `git` 대신 해당 `SUBDOMAIN`을 SSH 사용자명으로 사용하도록 안내한다. GitHub Enterprise Server의 일반 `git@HOST` 경로와 구별해야 한다.

0.147 소스는 저장소 목록의 SSH URL 검증과 직접 Clone 화면에서 `git@`만 수용했다. 백엔드의 `ssh://` URL 검증도 같은 제한이 있었다. 0.148 소스 후보는 서버가 정확히 `SUBDOMAIN.ghe.com`일 때 그 이름을 SSH 사용자명으로 수용하고, 다른 명시 사용자명과 다른 서버는 거절한다. 이름별 GitHub Enterprise에서는 사용자명 없는 GHE.com `ssh://` URL도 거절한다. 일반 Repository URL의 무사용자명 `ssh://`는 SSH config가 사용자명을 지정할 수 있으므로 계속 허용한다. Enterprise Server의 기존 무사용자명 `ssh://` 및 `git@HOST` 경로도 유지한다.

모의 GHE.com 응답과 Clone 화면·백엔드 URL 시험으로 두 SSH 표기(`SUBDOMAIN@SUBDOMAIN.ghe.com:OWNER/REPO.git`, `ssh://SUBDOMAIN@SUBDOMAIN.ghe.com/OWNER/REPO.git`)를 확인했다. Clone 시험 **60/60**이 통과했다. 실제 GHE.com 계정 로그인·SSH 복제, 원본 IntelliJ 화면, Rocketbrain 설치본의 동일 입력 시험은 아직 없다. SAST 자격 증명 파일은 열지 않았다.
