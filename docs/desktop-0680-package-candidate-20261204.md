# Desktop 0.68.0 설치 후보

2026-12-04. 0.70 소스 작업을 내장 확장 0.219.0, Desktop 0.68.0의 별도 후보로 패키징했다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.219.0.vsix`, SHA-256 `cb3c6bc072d7878699b0c99f6ad4ed1fe20ab0e7ab802241e2e0b0bbf75a243a`. 선언된 41개 파일과 ZIP CRC를 확인했다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0680-source-candidate3-20261204\RocketbrainDesktop-0.68.0-win32-x64-setup.exe`, 218,657,464바이트, SHA-256 `87f71a8b69f6634657b49f73818263c8b33defcffdacf536a92a2221a02aa5e8`. 패키지 영수증 및 업데이트 JSON의 크기·해시와 일치한다. 고정 Code OSS 기반 ZIP SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0680-candidate3`. `.rocketbrain-isolated` 표식과 실행 파일이 있다. 내장 확장 manifest 버전 0.219.0과 SHA-256 `a511b9990efacef4cb586a4012f180e95715a711a4e4243051ae8a2d92642485`, Workbench SHA-256 `f7458a997ed442b843b47f102c93e735d53c4c5a2ba466db6745fa253d8b06aa`가 패키지 영수증과 일치한다. 설치된 확장 번들 SHA-256은 `0d46ca19aa3b51c13cbf292eca20279da3ef1dd7883bfc92c9c15dfdbdf093da`다.

이번 소스 후보는 NetBeans Ant 열기, Eclipse Workspace 선택 프로젝트 가져오기, Java 프로젝트 분석 상태바→Processes, Java 조건부 Ctrl+클릭 제스처, 사용자 JDBC Drivers 및 별도 Data Sources의 Test·Apply·조회 경로를 포함한다. 감사 중 발견한 Eclipse 테스트 루트·프로젝트 개수 경계, Java 관리형 JDK의 JDBC 연결, URL 자격 정보 검증, 드라이버 재지정 후 Test 필수 조건도 수정했다. 집중 소스 시험은 Workbench 181건, Eclipse 가져오기 86건, NetBeans 66건, 제스처 3건, JDBC 재지정 36건, 관리형 JDK 18건, URL 검증 16건이 통과했다. H2 JAR 실연결 2건, 재지정 실연결 1건, 설치된 JDT LS의 Eclipse 비표준 테스트 루트 시험 1건도 통과했다. 설치본 화면 입력과 원본 IntelliJ·DataGrip의 같은 조건 비교는 Windows 잠금 해제 뒤 진행할 예정이다. 따라서 화면 수락 **0/315**, 공급자 연결 **0/357**이며 사용자 환경의 전면 Ctrl+클릭 실패 원인은 아직 확정되지 않았다.
