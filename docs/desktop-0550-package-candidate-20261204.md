# Desktop 0.55.0 설치 후보

2026-12-04. `codex/desktop-055-integration`의 통합 소스 `ae3c42bf289f4a1dc38b92c30e471cedeeb3c145`에서 Desktop `0.55.0`과 내장 확장 `0.206.0`을 패키징했다. 고정 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이며, 입력 VSCodium ZIP의 SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 격리 설치는 성공했고, GUI 실행·GitHub Release 게시는 하지 않았다.

- Windows 설치 파일 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0550-source-candidate-20261204\RocketbrainDesktop-0.55.0-win32-x64-setup.exe`: 218,595,577바이트, SHA-256 `ba37a4abc66c7b3161916255a049d128824c7b8236436ca54bcba0e5d52878ec`. 개발 채널의 서명되지 않은 후보이다.
- VSIX `D:\Workspace\Rocketbrain-desktop-055-integration\rocketbrain-0.206.0.vsix`: 5,264,827바이트, SHA-256 `017648da1623297b839ee2f8669d31c1ebba3ebdb33886a811d636298ba0065e`. 선언한 41개 파일의 빌드 내용·ZIP CRC가 일치했다.
- 패치 Workbench SHA-256 `65c4a2e6a697bf120f9956d164feb7dd15e72657b475dae88edb000c770a62d7`, 내장 확장 manifest SHA-256 `2c5d24c5b53b06d6a961f3e53c5ab75c91cd4472e83c042e9243f981d9eadac2`. 실제 staging 파일, 패키지 영수증, 제품 버전·체크섬을 대조했고 두 번들의 `node --check`가 통과했다.

외부 Maven·Gradle·Eclipse 모델 선택, Clone 후 Java 가져오기 상태, 두 제품 첫 실행 구분, Alt+Backtick VCS 팝업과 DataGrip Git 활성화, 첫 실행 저장 실패와 중첩 가져오기 시간 초과의 복구 경로를 포함한다. 통합 집중 시험 **291/291**, 확장 빌드, 요구사항 원장·P0 감사, 공개 파일 감사 **3,969개/실패 0건**을 통과했다. 이 검사는 원본 또는 설치본에서 같은 키·클릭·결과를 관찰한 증거가 아니다.

격리 설치 위치는 `D:\Rocketbrain-CodeOSS\qa-install-0550-candidate`다. 조용한 설치 로그 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0550-source-candidate-20261204\isolated-install.log`의 마지막에 `Installation process succeeded`가 기록됐다. 설치된 Workbench와 확장 manifest의 SHA-256은 위 영수증과 같고, 설치된 `dist/extension.js`의 SHA-256 `a05e8c8398e1c83a8114a20266ec1760174da6dbadf36b3955beb78c4201e2cb`는 통합 소스 빌드와 같다. 내장 확장 버전은 `0.206.0`이다.

공개 저장소 밖의 권한 있는 대형 Enterprise 시험 사본은 `test/java-enterprise-navigation-installed.cjs`의 헤드리스 사전 검사를 통과했다. 추적 파일 5,771개, Java 파일 4,997개, 모듈 그룹 16개에서 메서드 호출 후보 169개를 추출했고 시험 사본이 깨끗한 상태임을 확인했다. 이 사전 검사는 복제·프로젝트 가져오기·JDT 동기화·Ctrl+클릭을 실행하지 않는다. 시험 사본 경로와 원시 결과는 Git 제외 경로에만 둔다.

현재 Windows에 등록된 사용자 설치본은 Desktop `0.38.0`/확장 `0.192.0`이다. 0.55 후보의 GUI 실행과 사용자 프로필 Ctrl+클릭, Enterprise Clone→모델→JDT, DataGrip 첫 실행, VCS 팝업의 동일 조건 대조는 Windows 잠금 해제 알림 뒤 수행한다. 원장의 화면 수락 **0/315**, 공급자 연결 **0/357**을 유지한다. 가상 DataGrip `default`에서 Alt+Backtick이 무반응인 공백도 별도 기록했다.
