# Desktop 0.122.0 소스 상태

2026-12-06. 내장 확장 0.273.0. GitHub Enterprise 탭에 기존 Git 자격 증명 또는 SSH 키로 저장소 URL을 직접 복제하는 경로를 추가했다. 계정 로그인·저장소 목록 경로와 입력 상태는 분리했다. 기존 Windows 복제 백엔드는 임시 체크아웃 경로가 길어질 때 실패했다. 실제 비공개 Java·Gradle 저장소에서 기본 Git 설정으로 두 번 종료 코드 128을 재현하고, 복제 프로세스에 `core.longpaths=true`를 적용해 완료했다. 주소·토큰은 공개 기록에 넣지 않았다. [가져오기 조사](enterprise-install-log-fresh-clone-headless-audit-20261205.md) · [Enterprise 탭](enterprise-git-direct-tab-source-122.md)

같은 복제본의 Java 소스에 관리형 JDK 25와 JDT LS 1.63.0을 연결했다. 검토한 Gradle 모듈 3개·소스 루트 5개를 JDT가 색인했고, 서로 다른 소스 루트 사이의 메서드 호출에서 실제 선언을 반환했다. 이는 소스 전용 그림자 작업영역의 결과다. 사용자가 보고한 설치본의 Ctrl+클릭 전면 실패나 원본과의 같은 입력 비교는 아직 해결·검증으로 계산하지 않는다.

첫 Maven 가져오기에서 선택한 로컬 저장소와 사용자 설정 파일을 고정 외부 부모 POM·BOM 검토에도 연결했다. 별도의 일반 Maven 설정에서 프로젝트 wrapper를 **명시적 빌드 작업**에 사용할 수 있다. JDT의 Maven 가져오기 배포판 또는 importer JDK를 바꾼다고 표시하지 않는다. [외부 모델](idea-maven-external-repository-source-20261206.md) · [wrapper 빌드](idea-maven-wrapper-explicit-build-122.md)

소스 집중 시험: Enterprise 탭과 백엔드 39/39, Maven 외부 모델·Spring 프로젝트 20/20, Java 작업 35/35, Windows 긴 경로 회귀 1/1, 실제 Enterprise 소스 JDT 1/1. Windows 전체 오프라인 CI의 0.121.0 실패 3건에 맞춰 테스트 계약을 수정했고 새 브랜치 CI 결과는 별도 확인한다. 216행 기존 분류는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지한다. 원본·설치본 동일 입력 수락은 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400, 별도 팝업 0/14다.

GitHub PR #53의 코드·패키지 커밋 `4a4e4a07213d2c7648abbecb5dda281eb64a599c`에서 CI 10/10이 통과했다. Windows 오프라인·VSIX 두 작업도 모두 성공했다.
