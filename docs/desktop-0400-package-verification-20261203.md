# Desktop 0.40.0 격리 설치 검증 (2026-12-03)

확장 0.194.0의 VSIX `rocketbrain-0.194.0.vsix`는 선언된 41개 파일과 ZIP CRC를 검사했다. SHA-256은 `37a35d04c87809a07c68164e54487e39c0df4afdb70c5b9fab315414e5cca966`이다. 설치 파일은 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0400-final-20261203\RocketbrainDesktop-0.40.0-win32-x64-setup.exe`이고 SHA-256은 `948af1861bb206640fa35a93a7a01f4340910f4426be9cf34df73cd8d8cb9985`이다. `/RB_ISOLATED=1`로 `D:\Rocketbrain-CodeOSS\qa-install-0400-final`에 설치했다. 설치된 workbench의 SHA-256 `44b2d7762323525121e8a04943562c4f5f98f9b3feeabe22c18e15605fb0959a`는 패키지 영수증과 일치한다. 설치된 확장 0.194.0의 VSIX 해시도 영수증과 일치한다.

최종 설치본에서 원본 DataGrip의 Craft Anything CLI 관찰과 대조한 `All Data Sources`의 Complete 31행, `Other` 23행의 순서·라벨 및 키보드 열기·닫기를 확인했다. PostgreSQL 중앙 창의 다섯 탭, `URL only`의 입력·파생값과 Cancel을 눌렀다. MySQL·MariaDB 기본 General 창의 드라이버, 연결 유형, 인증, 저장 방식, URL과 Cancel을 확인했다. 소유한 실제 MySQL·MariaDB 서버에서 각 창의 Test → Apply → 다시 열어 Test를 모두 통과했다. 원본 제품의 MySQL·MariaDB Test/Apply 결과는 아직 관찰하지 않았으므로 공급자별 전체 동등성 판정은 아니다. 설치본 화면 증거는 무시된 `research/captures/postgresql-dialog-installed-0400-final/postgresql-dialog-zCM43S/assertions.json`에 보관한다.

권한 있는 비공개 GitHub Enterprise 저장소를 최종 설치본의 Repository URL 경로에서 얕게 복제했다. 기존 시험 사본과 HEAD가 일치했고 추적 파일 5,771개 중 Java 5,015개였다. Clone → Open/Trust → Java 가져오기 검토 Continue를 거쳐 JDT가 프로젝트 16개와 소스 루트 44개를 보고했다. 이 결과는 해당 저장소의 가져오기와 모델 인식 범위이며 원본 IntelliJ의 같은 입력·결과를 대조한 것은 아니다. 불확실한 가져오기 상태를 확인하는 버튼은 이번 성공 흐름에 나타나지 않아 설치본 클릭을 확인하지 못했다. 비공개 저장소·자격 증명·원시 로그는 gitignored `research/captures`에만 두었다.

별도 로컬 합성 Maven 프로젝트를 같은 최종 설치본에 열어 프로젝트 1개·소스 루트 6개를 확인했다. 실제 Ctrl+클릭으로 `Greeter.java`의 선언 4행으로 이동했고 Ctrl+Alt+Left로 `App.java`의 호출 6행에 돌아왔다. 이 검증은 해당 표본의 탐색 성공이며 모든 Java 참조나 사용자 환경의 문제 해결을 증명하지 않는다. 처음 시도에서 시험 명령에 JDK의 상위 폴더를 지정해 가져오기가 실패했다. 실제 `bin\java.exe`가 있는 JDK 폴더를 지정한 재시험은 통과했다. 증거는 무시된 `research/captures/clone-installed-0400-final-local-retry`에 보관한다.

최종 소스의 전체 오프라인 회귀는 **3,106건 중 2,798건 통과, 308건 환경 조건 건너뜀, 실패 0건**이었다. 중앙 데이터 소스 세션의 소유 MySQL·MariaDB 실서버 검사는 **3/3 통과**했다. 확장 호스트의 별도 검사는 **6/6 통과**했다. 원본과 Rocketbrain이 동일 조건으로 성공·취소·오류·재시작까지 완주한 P0 화면 관문은 여전히 0/210이고 공급자 연결 관문은 0/357이다. 전수조사 원장·공급자별 계약·키맵 전 범위 검증을 계속한다.
